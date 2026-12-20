//! `collectionLog`: every item the log says the Loot window's Auto-collect filed straight into this
//! character's Collections book, by base name, the latest filing each.
//!
//! - THE LINE. `[Tue Dec 08 17:50:10 2026] You looted an Elder Spiritist's Bracer +1 from Reward Chest
//!   and stored it in your collections` (game 2026-12-08, the Loot window's Auto-collect box). The
//!   parser reads it as a `loot` with disposition `collection` (parse/world.rs `loot_stored`): it
//!   really dropped, so every drop reader counts it, but the piece never reached the bags.
//! - THE MERGE. `You looted a Jaundiced Bone Vambraces from a necrosis scarab's corpse and merged it
//!   in your collections to create a Jaundiced Bone Vambraces +1` (game 2026-12-08): the book held
//!   the piece already and the new copy raised it. The same `collection` loot, with `created`; its
//!   row takes the created tier.
//! - WHY. The inventory export never names a piece in the book, and the page's achievement only
//!   says a page was completed once. This ledger says this piece went in, so the Collections tab
//!   and every "you own it" reader (`src/shared/owned.ts`, through `collectedItems`) count it In
//!   collection at once. A copy in the inventory export means it was taken back out (owner,
//!   2026-12-08: pieces come out at will); that rule is the app's, not this module's.
//! - One row per base name (` +N` stripped, case folded), the latest filing kept with its tier
//!   (a piece taken out and collected again moves its row). A rebirth clears them. The
//!   `Added N items to your collections.` line is not read (owner ruling).

use crate::event::{Event, Kind};
use crate::jsfn::{item_base_name, item_tier_from_name};
use crate::EqModule;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

/// The loot disposition the parser gives an Auto-collect line.
pub const COLLECTION_DISPOSITION: &str = "collection";

#[derive(Debug, Clone, Serialize, Deserialize)]
struct CollectedRow {
    ts: i64,
    /// The base name, ` +N` stripped: the catalogue's `CollectionItems.txt` spelling.
    item: String,
    /// The ` +N` the line stated; absent for none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    tier: Option<i64>,
}

#[derive(Default, Serialize, Deserialize)]
pub struct CollectionLogModule {
    /// Oldest filing first.
    rows: Vec<CollectedRow>,
    seq: i64,
    announce: crate::announce::Announce,
}

impl CollectionLogModule {
    pub fn new() -> Self {
        Self::default()
    }

    /// An Auto-collect loot files its piece, or moves its row to the newer filing.
    fn collected(&mut self, ev: &Event) -> bool {
        if ev.str("disposition") != Some(COLLECTION_DISPOSITION) {
            return false;
        }
        let raw = ev.str("item").unwrap_or_default();
        let item = item_base_name(raw);
        if item.is_empty() {
            return false;
        }
        let key = item.to_lowercase();
        self.rows.retain(|r| r.item.to_lowercase() != key);
        self.rows.push(CollectedRow {
            ts: ev.ts(),
            item,
            // A merge into the book's copy names the new tier in `created`; a plain filing in `item`.
            tier: ev
                .str("created")
                .and_then(item_tier_from_name)
                .or_else(|| item_tier_from_name(raw)),
        });
        true
    }
}

impl EqModule for CollectionLogModule {
    fn id(&self) -> &'static str {
        "collectionLog"
    }

    crate::persist_state!(keep: [], shared: []);

    fn reset(&mut self) {
        self.rows.clear();
        self.seq = 0;
        self.announce.reset();
    }

    fn on_event(&mut self, ev: &Event, _live: bool) {
        self.seq = ev.seq();
        let changed = match ev.kind_of() {
            Kind::Epoch => {
                self.rows.clear();
                true
            }
            Kind::Loot => self.collected(ev),
            _ => false,
        };
        if changed {
            self.announce.changed(self.seq);
        }
    }

    /// Moves on a filing or a rebirth. See [`crate::announce`].
    fn published_seq(&self) -> Option<i64> {
        Some(self.announce.cursor())
    }

    /// `[{ ts, item, tier? }]`, oldest filing first.
    fn snapshot(&self) -> Value {
        json!({ "seq": self.seq, "state": self.rows })
    }
}

#[cfg(test)]
#[path = "collection_log_tests.rs"]
mod tests;
