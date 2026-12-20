//! `spellVendors`: every spell scroll the player's log shows a merchant offering or selling, with
//! the merchant, the zone, the price and when (owner, 2026-12-08, Kunark launch: players ask which
//! level 51+ spells are sold and where; "well based on what's at the vendors you can help me do
//! updates"). The Spells tab marks a spell "Sold by <merchant> (<zone>)" from it, beside the wiki's
//! own vendor rows (`shared/spellSource.ts`), and the wiki help offers the row a spell page lacks.
//!
//! - Two witnesses, read as `gaps` reads them: a price quote (`Defector Jabitzu told you, 'That'll be
//!   36 platinum 6 gold 4 silver per Spell: Alter Plane: Sky.'`, `gaps_offers.rs quote_of`) and a
//!   purchase (`You purchased 1 Spell: Alter Plane: Hate from Defector Jabitzu for 36 platinum 2 gold
//!   5 silver 8 copper.`). Never a sale TO a merchant: that is the player's coin, not its stock.
//! - Only scrolls: `Spell: X` and `Song: X` (`gaps_keys.rs scroll_spell`), and `Tome of X`, the
//!   discipline tomes. An upgraded copy (`Spell: X +1`) is a player's resell, as `gaps_stock.rs`
//!   rules for items, and is skipped. A resell of a plain scroll cannot be told from stock (WIKI.md);
//!   the app shows every row as "seen by you" for the player to judge.
//! - One row per (scroll, merchant), first sight first. A later sighting moves `lastAt`, takes the
//!   newer zone when the log stated one, and the newer price: a quote is per one; a purchase's coin is
//!   split over its count. The price depends on the player's faction and Charisma, so it is a
//!   price the PLAYER was asked, never the merchant's list price.
//! - The zone is the last `You have entered X.` line; a rebirth keeps every row (a merchant's stock
//!   is world state, not the character's).
//! - BOUNDED: the first SPELL_VENDORS_CAP rows; past it a new pair is dropped, a known one still moves.

use super::gaps_details::coin_of;
use super::gaps_keys::scroll_spell;
use super::gaps_offers::quote_of;
use crate::event::{Event, Kind};
use crate::jsfn::item_base_name;
use crate::message_overlay::message_text_of;
use crate::modules::consider::mob_key;
use crate::EqModule;
use serde::Serialize;
use serde_json::{json, Value};

/// How many (scroll, merchant) pairs are kept. `shared/spellVendors.ts SPELL_VENDORS_CAP` is the same.
pub const SPELL_VENDORS_CAP: usize = 5_000;

#[derive(Debug, Clone, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct VendorRow {
    /// The scroll as printed: `Spell: Alter Plane: Sky`.
    item: String,
    /// The merchant as printed.
    merchant: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    zone: Option<String>,
    /// The latest price per one, in copper.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    copper: Option<i64>,
    quotes: u32,
    bought: u32,
    first_at: i64,
    last_at: i64,
}

#[derive(Default, serde::Serialize, serde::Deserialize)]
pub struct SpellVendorsModule {
    rows: Vec<VendorRow>,
    zone: Option<String>,
    seq: i64,
    announce: crate::announce::Announce,
}

/// A spell scroll or a discipline tome a merchant may stock; an upgraded copy is a resell.
fn is_scroll(item: &str) -> bool {
    if item_base_name(item) != item {
        return false;
    }
    scroll_spell(item).is_some() || item.strip_prefix("Tome of ").is_some_and(|s| !s.trim().is_empty())
}

/// `You purchased 2 Spell: X from Y for 5 gold.` → (`Spell: X`, `Y`, copper per one).
fn purchase_of<'a>(ev: &'a Event<'a>) -> Option<(&'a str, &'a str, Option<i64>)> {
    let item = ev.str("item")?;
    let npc = ev.str("npc")?;
    let count = ev.int("count").filter(|n| *n > 0).unwrap_or(1);
    let text = message_text_of(ev.raw());
    let clause = text.rsplit_once(" for ").map(|(_, c)| c.trim_end_matches('.'));
    let copper = clause.and_then(coin_of).map(|(_, c)| c / count);
    Some((item, npc, copper))
}

impl SpellVendorsModule {
    pub fn new() -> Self {
        Self::default()
    }

    /// One sighting of `item` at `merchant`: true when the rows moved.
    fn seen(&mut self, item: &str, merchant: &str, copper: Option<i64>, bought: bool, ts: i64) -> bool {
        if !is_scroll(item) || mob_key(merchant).is_empty() {
            return false;
        }
        let key = mob_key(merchant);
        let at = self
            .rows
            .iter()
            .position(|r| r.item.eq_ignore_ascii_case(item) && mob_key(&r.merchant) == key);
        let row = match at {
            Some(i) => &mut self.rows[i],
            None if self.rows.len() >= SPELL_VENDORS_CAP => return false,
            None => {
                self.rows.push(VendorRow {
                    item: item.to_string(),
                    merchant: merchant.to_string(),
                    zone: None,
                    copper: None,
                    quotes: 0,
                    bought: 0,
                    first_at: ts,
                    last_at: ts,
                });
                self.rows.last_mut().expect("just pushed")
            }
        };
        if bought {
            row.bought += 1;
        } else {
            row.quotes += 1;
        }
        row.last_at = row.last_at.max(ts);
        if self.zone.is_some() {
            row.zone = self.zone.clone();
        }
        if copper.is_some() {
            row.copper = copper;
        }
        true
    }
}

impl EqModule for SpellVendorsModule {
    crate::persist_state!(keep: [], shared: []);

    fn id(&self) -> &'static str {
        "spellVendors"
    }

    fn reset(&mut self) {
        self.rows.clear();
        self.zone = None;
        self.seq = 0;
        self.announce.reset();
    }

    fn on_event(&mut self, ev: &Event, _live: bool) {
        self.seq = ev.seq();
        let changed = match ev.kind_of() {
            Kind::Zone => {
                self.zone = ev.str("zone").map(str::to_string);
                false
            }
            Kind::Unknown => match quote_of(message_text_of(ev.raw())) {
                Some((merchant, item, copper)) => self.seen(item, merchant, Some(copper), false, ev.ts()),
                None => false,
            },
            Kind::Purchase => match purchase_of(ev) {
                Some((item, npc, copper)) => {
                    let (item, npc) = (item.to_string(), npc.to_string());
                    self.seen(&item, &npc, copper, true, ev.ts())
                }
                None => false,
            },
            _ => false,
        };
        if changed {
            self.announce.changed(self.seq);
        }
    }

    /// Moves on a new or moved row. See [`crate::announce`].
    fn published_seq(&self) -> Option<i64> {
        Some(self.announce.cursor())
    }

    /// `[{ item, merchant, zone?, copper?, quotes, bought, firstAt, lastAt }]`, first sight first.
    fn snapshot(&self) -> Value {
        json!({ "seq": self.seq, "state": self.rows })
    }
}

#[cfg(test)]
#[path = "spell_vendors_tests.rs"]
mod tests;
