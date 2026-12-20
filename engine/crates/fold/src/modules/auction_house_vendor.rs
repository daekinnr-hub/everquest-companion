//! What merchants paid or offered for ONE of an item, at the most, over the whole log (owner,
//! 2026-12-17: "sold should be the highest VENDOR SOLD or VENDOR OFFEREED price"): the Inventory
//! tab's Vendor price column. Kept beside the Auction House's trades (`auction_house.rs`), which
//! already reads the offers.
//!
//! - AN OFFER (`gaps_offers.rs`): `for the X.` is one unstackable item, `per X` one of a stack.
//! - A SALE (`You receive <coin> from <merchant> for the <item>(s).`, the parser's `coin` event with
//!   source `vendor`) names no count: a stack prints one line for the whole of it. The game prints
//!   the merchant's offer when the item is put in the sell slot, so the sale is priced for one off
//!   the offer just before it, from the same merchant, for the same item: a `for the` offer makes
//!   the sale one item, a `per` offer makes it coin / offer of them. Measured on the owner's whole
//!   log (6 archives and the live log, 2026-08-12 to 2026-12-17): 2,565 sale lines, every one with
//!   that offer within 117 s (half within 1 s); the 2,196 after a `for the` offer paid it exactly,
//!   the 369 after a `per` offer paid an exact multiple of it (237 of them more than one).
//! - LEFT OUT: a sale with no such offer within [`PAIRED_MS`], or whose coin is no whole multiple
//!   of a `per` offer. Its count cannot be told, so it says nothing about one (none on that log).
//! - A price of nothing (`absolutely nothing`, a free sale) is not a price.
//! - Highest wins; a tie keeps the newer date. Reading a stretch again changes nothing: a maximum.

use super::crafting_money::sale_copper;
use super::gaps_offers::Offer;
use crate::event::{Event, Key};
use crate::message_overlay::message_text_of;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// How long an offer prices the sale after it (the owner's log: at most 117 s apart).
pub const PAIRED_MS: i64 = 600_000;

/// The newest offer per item, until the sale it prices.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct Pending {
    merchant: String,
    copper: i64,
    per: bool,
    ts: i64,
}

/// One price for one, and when.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Paid {
    pub copper: i64,
    pub ts: i64,
    /// How many the sale was; absent for an offer.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub count: Option<i64>,
}

/// One item's highest offer and highest sale, each for one.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VendorBest {
    /// As the line spells it, ` +N` and all.
    pub item: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub offered: Option<Paid>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sold: Option<Paid>,
}

#[derive(Default, Serialize, Deserialize)]
pub struct VendorPrices {
    pending: BTreeMap<String, Pending>,
    best: BTreeMap<String, VendorBest>,
}

/// `b` beats `a`: higher, or as high and newer.
fn beats(a: Option<&Paid>, b: &Paid) -> bool {
    a.is_none_or(|a| b.copper > a.copper || (b.copper == a.copper && b.ts > a.ts))
}

impl VendorPrices {
    fn row(&mut self, item: &str) -> &mut VendorBest {
        (self.best.entry(item.to_lowercase())).or_insert_with(|| VendorBest {
            item: item.to_string(),
            offered: None,
            sold: None,
        })
    }

    /// An offer line: kept for the sale after it, and as the item's offer when it is the highest.
    pub fn offered(&mut self, o: &Offer, ts: i64) -> bool {
        let pending = Pending {
            merchant: o.merchant.to_string(),
            copper: o.copper,
            per: o.per,
            ts,
        };
        self.pending.insert(o.item.to_lowercase(), pending);
        let paid = Paid {
            copper: o.copper,
            ts,
            count: None,
        };
        let row = self.row(o.item);
        let better = o.copper > 0 && beats(row.offered.as_ref(), &paid);
        if better {
            row.offered = Some(paid);
        }
        better
    }

    /// A `coin` event: a merchant's payment, priced for one off the offer before it.
    pub fn sold(&mut self, ev: &Event) -> bool {
        if ev.str(Key::Source) != Some("vendor") {
            return false;
        }
        let (Some(item), Some(merchant)) = (ev.str(Key::Item), ev.str(Key::Npc)) else {
            return false;
        };
        let Some(paid) = self.priced(item, merchant, ev.ts(), message_text_of(ev.raw())) else {
            return false;
        };
        let row = self.row(item);
        let better = beats(row.sold.as_ref(), &paid);
        if better {
            row.sold = Some(paid);
        }
        better
    }

    /// The sale for one, or None when no offer before it says how many it was.
    fn priced(&self, item: &str, merchant: &str, ts: i64, text: &str) -> Option<Paid> {
        let copper = sale_copper(text).filter(|c| *c > 0)?;
        let o = self.pending.get(&item.to_lowercase())?;
        let paired = o.merchant == merchant && (0..=PAIRED_MS).contains(&(ts - o.ts));
        let count = match o.per {
            false => 1,
            true if o.copper > 0 && copper % o.copper == 0 => copper / o.copper,
            true => 0,
        };
        (paired && count > 0).then(|| Paid {
            copper: copper / count,
            ts,
            count: Some(count),
        })
    }

    pub fn rows(&self) -> Vec<&VendorBest> {
        self.best
            .values()
            .filter(|b| b.offered.is_some() || b.sold.is_some())
            .collect()
    }
}
