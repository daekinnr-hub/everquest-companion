//! `auctionHouse`: the player's own Auction House trades, read off the log (owner, 2026-12-16, the
//! Auction House tab): what sold and for how much, what was bought and from whom, what was taken
//! down, and what merchants said they would pay, to set beside those prices.
//!
//! The lines, from the owner's log since the Auction House opened (2026-12-08 to 2026-12-16):
//!   `Your Auction House listing of Spell: Aegis of Ro x18 sold for 1,350 platinum. After commission,
//!    1,282 platinum has been sent to your parcels.`  printed at once, only while logged in
//!   `Trooper Zishrin hands you the Money (1282p) that was sent from Auction House.`  one per sale
//!   `You send40 platinum to Soandso.` (the game leaves the space out), then
//!   `You successfully purchased 1 Spell: Banishment(s) from Soandso. The item has been sent to your parcels.`
//!   `Your listing has been taken down. The item is on its way to your parcels.`, then the parcel
//!    line that names it
//!   `Your item is now listed at the Auction House.`  names no item
//!
//! - A SALE MADE WHILE LOGGED OFF prints nothing until its money is picked up. So a pickup settles
//!   the oldest sale line of that amount still waiting for its money, and one that settles none is a
//!   sale made while away: money, no item.
//! - THE SAME STRETCH OF LOG READ TWICE adds nothing. A line older than the newest one already read
//!   is looked up among the rows first. By content and count, never by "seen this text before": two
//!   pickups of 95 platinum in one second are two sales.
//! - Merchant offers (`I'll give you ...`, `gaps_offers.rs`) keep the latest price per item name, and
//!   outlive a rebirth: they are the merchant's, not the character's.
//! - What merchants paid or offered for ONE, at the most (`vendor`, the Inventory tab's Vendor
//!   price): `auction_house_vendor.rs`. It outlives a rebirth too: it is the item's price.
//! - Nothing here reads chat, and no other player's listing is ever printed.

use super::auction_house_vendor::VendorPrices;
use super::bazaar::{day_of, time_of};
use super::gaps_offers::offer_of;
use crate::event::{Event, Kind};
use crate::jsfn::{item_base_name, item_tier_from_name};
use crate::message_overlay::message_text_of;
use crate::EqModule;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashSet, VecDeque};

/// How the parcel lines name the sender.
const SENDER: &str = "Auction House";
/// The payment line and the parcel line come in the same second as the line they belong to.
const SAME_DEAL_MS: i64 = 2_000;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
enum Deal {
    #[default]
    Sale,
    Buy,
    Down,
}

/// One trade of the player's own. Money in whole platinum, as the Auction House deals in it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AhRow {
    ts: i64,
    /// The log's own date and time of day, so a row never shifts with a time zone.
    day: String,
    at: String,
    kind: Deal,
    /// The base name; absent for a sale made while away.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    item: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    tier: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    count: Option<i64>,
    /// What it sold for before the commission, or what was paid.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    gross: Option<i64>,
    /// A sale's money, after the commission.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    net: Option<i64>,
    /// Who a purchase was from.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    who: Option<String>,
    /// When a sale's money was picked up; absent while it waits at the parcel merchant.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    paid: Option<i64>,
    /// The money went to another character's parcels, so this one never picks it up.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    sent_to: Option<String>,
}

/// What a merchant last said it would pay for one of an item.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct MerchantPrice {
    /// As the line spells it, ` +N` and all.
    item: String,
    copper: i64,
    ts: i64,
}

#[derive(Default, Serialize, Deserialize)]
pub struct AuctionHouseModule {
    /// In log order.
    rows: Vec<AhRow>,
    merchant: BTreeMap<String, MerchantPrice>,
    /// The highest a merchant paid or offered for one, per item.
    #[serde(default)]
    vendor: VendorPrices,
    /// Listings put up.
    listed: u32,
    /// Sale rows whose money has not been picked up, oldest first.
    owed: VecDeque<usize>,
    /// The last payment, until the purchase line after it: when, how much, to whom.
    sent: Option<(i64, i64, String)>,
    /// The row last taken down, until the parcel line that names it.
    down: Option<usize>,
    /// The newest time any line had, and the last line's.
    newest: i64,
    last: i64,
    /// Reading a stretch already read, and the rows its lines were found to be: (a pickup, row).
    again: bool,
    matched: HashSet<(bool, usize)>,
    seq: i64,
    announce: crate::announce::Announce,
}

/// `1,350 platinum` → 1350.
fn plat_of(s: &str) -> Option<i64> {
    s.trim()
        .strip_suffix(" platinum")?
        .replace(',', "")
        .parse()
        .ok()
}

/// `Spell: Aegis of Ro x18 sold for 1,350 platinum. After commission, 1,282 platinum has been sent to
/// your parcels.` → (name, count, gross, net, another character's name).
fn sale_of(rest: &str) -> Option<(&str, i64, i64, i64, Option<&str>)> {
    let (what, money) = rest.rsplit_once(" sold for ")?;
    let (item, count) = what.rsplit_once(" x")?;
    let (gross, tail) = money.split_once(". After commission, ")?;
    let (net, to) = tail.split_once(" has been sent to ")?;
    let to = to.trim_end_matches('.').trim_end_matches(" parcels");
    let other = (to != "your").then(|| to.trim_end_matches("'s"));
    Some((
        item,
        count.replace(',', "").parse().ok()?,
        plat_of(gross)?,
        plat_of(net)?,
        other,
    ))
}

/// `1 Spell: Banishment(s) from Soandso. The item has been sent to your parcels.` → (count, name, seller).
fn purchase_of(rest: &str) -> Option<(i64, &str, &str)> {
    let (count, rest) = rest.split_once(' ')?;
    let (item, rest) = rest.rsplit_once("(s) from ")?;
    let who = rest.split('.').next()?;
    Some((count.replace(',', "").parse().ok()?, item, who))
}

/// `Klok Koglin hands you the Money (950p) that was sent from Auction House.` → 950.
fn pickup_of(text: &str) -> Option<i64> {
    let rest = text.strip_suffix("p) that was sent from Auction House.")?;
    let (_, plat) = rest.rsplit_once(" hands you the Money (")?;
    plat.replace(',', "").parse().ok()
}

impl AuctionHouseModule {
    pub fn new() -> Self {
        Self::default()
    }

    /// A row stamped with this line's time.
    fn stamped(ev: &Event, kind: Deal) -> AhRow {
        AhRow {
            ts: ev.ts(),
            day: day_of(ev.raw()).unwrap_or_default(),
            at: time_of(ev.raw()).unwrap_or_default(),
            kind,
            ..AhRow::default()
        }
    }

    fn named(mut row: AhRow, item: &str, count: i64) -> AhRow {
        row.item = Some(item_base_name(item));
        row.tier = Some(item_tier_from_name(item).unwrap_or(0));
        row.count = Some(count);
        row
    }

    /// In a stretch read again, whether one of the rows is this line already.
    fn known(&mut self, pickup: bool, same: impl Fn(&AhRow) -> bool) -> bool {
        if !self.again {
            return false;
        }
        let at = (0..self.rows.len())
            .find(|&i| !self.matched.contains(&(pickup, i)) && same(&self.rows[i]));
        at.is_some_and(|i| self.matched.insert((pickup, i)))
    }

    /// Every field but the pickup's, which a later line sets.
    fn add(&mut self, row: AhRow) -> Option<usize> {
        if self.known(false, |r| {
            AhRow {
                paid: None,
                ..r.clone()
            } == row
        }) {
            return None;
        }
        self.rows.push(row);
        Some(self.rows.len() - 1)
    }

    fn sold(&mut self, ev: &Event, rest: &str) -> bool {
        let Some((item, count, gross, net, to)) = sale_of(rest) else {
            return false;
        };
        let mut row = Self::named(Self::stamped(ev, Deal::Sale), item, count);
        row.gross = Some(gross);
        row.net = Some(net);
        row.sent_to = to.map(str::to_string);
        let mine = row.sent_to.is_none();
        let Some(i) = self.add(row) else {
            return false;
        };
        if mine {
            self.owed.push_back(i);
        }
        true
    }

    /// Money handed over: the oldest sale of that amount waiting for it, else a sale made while away.
    fn picked_up(&mut self, ev: &Event, net: i64) -> bool {
        let ts = ev.ts();
        if self.known(true, |r| r.paid == Some(ts) && r.net == Some(net)) {
            return false;
        }
        let at = (self.owed.iter()).position(|&i| self.rows[i].net == Some(net));
        if let Some(i) = at.and_then(|at| self.owed.remove(at)) {
            self.rows[i].paid = Some(ts);
            return true;
        }
        let mut row = Self::stamped(ev, Deal::Sale);
        row.net = Some(net);
        row.paid = Some(ts);
        self.rows.push(row);
        true
    }

    fn bought(&mut self, ev: &Event, rest: &str) -> bool {
        let Some((count, item, who)) = purchase_of(rest) else {
            return false;
        };
        let mut row = Self::named(Self::stamped(ev, Deal::Buy), item, count);
        row.gross = (self.sent.take())
            .filter(|(at, _, to)| ev.ts() - at <= SAME_DEAL_MS && to == who)
            .map(|(_, plat, _)| plat);
        row.who = Some(who.to_string());
        self.add(row).is_some()
    }

    /// A line of the log's own text: what it did to the rows.
    fn line(&mut self, ev: &Event) -> bool {
        let text = message_text_of(ev.raw());
        if let Some(rest) = text.strip_prefix("You s") {
            if let Some(rest) = rest.strip_prefix("uccessfully purchased ") {
                return self.bought(ev, rest);
            }
            if let Some((plat, to)) = (rest.strip_prefix("end")).and_then(|r| r.split_once(" to "))
            {
                if let Some(plat) = plat_of(plat) {
                    self.sent = Some((ev.ts(), plat, to.trim_end_matches('.').to_string()));
                }
            }
            return false;
        }
        if let Some(rest) = text.strip_prefix("Your ") {
            if let Some(rest) = rest.strip_prefix("Auction House listing of ") {
                return self.sold(ev, rest);
            }
            if rest.starts_with("listing has been taken down.") {
                // Compared without its name: a row read before has it, this line does not.
                let ts = ev.ts();
                if self.known(false, |r| r.kind == Deal::Down && r.ts == ts) {
                    return false;
                }
                self.rows.push(Self::stamped(ev, Deal::Down));
                self.down = Some(self.rows.len() - 1);
                return true;
            }
            if rest.starts_with("item is now listed at the Auction House.") && !self.again {
                self.listed += 1;
                return true;
            }
            return false;
        }
        if let Some(net) = pickup_of(text) {
            return self.picked_up(ev, net);
        }
        self.offered(ev, text)
    }

    fn offered(&mut self, ev: &Event, text: &str) -> bool {
        let Some(o) = offer_of(text) else {
            return false;
        };
        let best = self.vendor.offered(&o, ev.ts());
        if o.copper <= 0 {
            return best;
        }
        let key = o.item.to_lowercase();
        if (self.merchant.get(&key)).is_some_and(|m| m.ts > ev.ts() || m.copper == o.copper) {
            return best;
        }
        let price = MerchantPrice {
            item: o.item.to_string(),
            copper: o.copper,
            ts: ev.ts(),
        };
        self.merchant.insert(key, price);
        true
    }

    /// The parcel line after a take-down names what came back. A sale's money comes in the same words
    /// (`containing 1282 platinum  from Auction House!`) and can land between the two.
    fn parcel(&mut self, ev: &Event) -> bool {
        if ev.str("npc") != Some(SENDER) || ev.str("item") == Some("platinum") {
            return false;
        }
        let Some(i) = self.down.take() else {
            return false;
        };
        let Some(item) = ev.str("item") else {
            return false;
        };
        if ev.ts() - self.rows[i].ts > SAME_DEAL_MS {
            return false;
        }
        let row = std::mem::take(&mut self.rows[i]);
        self.rows[i] = Self::named(row, item, ev.int("count").unwrap_or(1));
        true
    }

    /// Where this line stands against the newest one read: going back in time starts a stretch again.
    fn clock(&mut self, ts: i64) {
        if ts < self.last {
            self.matched.clear();
        }
        self.last = ts;
        if ts < self.newest {
            self.again = true;
        } else if ts > self.newest {
            self.newest = ts;
            self.again = false;
        }
    }

    fn clear(&mut self) {
        let merchant = std::mem::take(&mut self.merchant);
        let vendor = std::mem::take(&mut self.vendor);
        let (seq, announce) = (self.seq, self.announce);
        *self = Self {
            merchant,
            vendor,
            seq,
            announce,
            ..Self::default()
        };
    }
}

impl EqModule for AuctionHouseModule {
    crate::persist_state!(keep: [], shared: []);

    fn id(&self) -> &'static str {
        "auctionHouse"
    }

    fn reset(&mut self) {
        *self = Self::default();
    }

    fn on_event(&mut self, ev: &Event, _live: bool) {
        self.seq = ev.seq();
        if ev.ts() > 0 {
            self.clock(ev.ts());
        }
        let changed = match ev.kind_of() {
            Kind::Epoch => {
                self.clear();
                true
            }
            Kind::Unknown => self.line(ev),
            Kind::ItemReceived => self.parcel(ev),
            Kind::Coin => self.vendor.sold(ev),
            _ => false,
        };
        if changed {
            self.announce.changed(self.seq);
        }
    }

    /// Moves when a row, a merchant's price or the listed count does. See [`crate::announce`].
    fn published_seq(&self) -> Option<i64> {
        Some(self.announce.cursor())
    }

    /// `{ rows: [{ ts, day, at, kind, item?, tier?, count?, gross?, net?, who?, paid?, sentTo? }],
    ///    merchant: [{ item, copper, ts }], listed, vendor: [{ item, offered?: { copper, ts },
    ///    sold?: { copper, ts, count } }] }`, rows in log order; `vendor` in copper for one.
    fn snapshot(&self) -> Value {
        let merchant: Vec<&MerchantPrice> = self.merchant.values().collect();
        let (rows, listed, vendor) = (&self.rows, self.listed, self.vendor.rows());
        json!({ "seq": self.seq, "state": { "rows": rows, "merchant": merchant, "listed": listed, "vendor": vendor } })
    }
}
