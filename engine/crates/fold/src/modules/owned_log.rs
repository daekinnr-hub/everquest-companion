//! `ownedLog`: what the log says the character scribed, put on its key ring, or moved in or out of
//! its personal depot, so the app moves between `/outputfile` exports (owner, 2026-12-08: "analyze
//! all the stuff from my log, anything else we need to address?").
//!
//! - THE LINES (the owner's log of 2026-12-08, verbatim; anchored at the message, so a chat line
//!   quoting one starts with its speaker and is not read):
//!   - `You have finished scribing Eradicate Disease.` and `You already have scribed the Spell:
//!     Savagery in your book.`: the spell is in the book. `Beginning to scribe X...` is not read: the
//!     scribe can still fail or be cancelled, and `finished` follows it seconds later.
//!   - `A Stone Key has been added to your key ring.`, `Trakanon Idol has been added to your key
//!     ring.`: the item is on the key ring (it left the bags).
//!   - `You have deposited 300 Bat Wing to your personal depot.`, `You have taken 385 Fresh Fish from
//!     your personal depot.`: that many moved between the bags and the depot.
//! - WHY. The spellbook and inventory exports are snapshots; the readers (`src/shared/ownedLog.ts`)
//!   take a line newer than the export it would change, so the export stays the authority when it is
//!   newer.
//! - One `scribed` row per spell and one `keyRing` row per item (case folded, the latest line kept
//!   with its instant); every depot move kept, oldest first (a few thousand in the owner's whole
//!   history). A rebirth clears them all.

use crate::event::{Event, Kind};
use crate::message_overlay::message_text_of;
use crate::EqModule;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

/// The spell a scribe line says is in the book.
pub fn scribed_of(text: &str) -> Option<&str> {
    let finished = || {
        text.strip_prefix("You have finished scribing ")?
            .strip_suffix('.')
    };
    let already = || {
        text.strip_prefix("You already have scribed the Spell: ")?
            .strip_suffix(" in your book.")
    };
    named(finished().or_else(already)?)
}

/// The item a key ring line says was added.
pub fn key_ring_of(text: &str) -> Option<&str> {
    named(text.strip_suffix(" has been added to your key ring.")?)
}

/// A depot move: the item and the count, positive for a deposit, negative for a take.
pub fn depot_move_of(text: &str) -> Option<(&str, i64)> {
    let (rest, sign) = match text.strip_prefix("You have deposited ") {
        Some(rest) => (rest.strip_suffix(" to your personal depot.")?, 1),
        None => (
            text.strip_prefix("You have taken ")?
                .strip_suffix(" from your personal depot.")?,
            -1,
        ),
    };
    let (count, item) = rest.split_once(' ')?;
    let count: i64 = count.parse().ok().filter(|n| *n > 0)?;
    Some((named(item)?, sign * count))
}

/// A trimmed name with no quote in it: a chat line's `'` never reads as an item or a spell.
fn named(name: &str) -> Option<&str> {
    let name = name.trim();
    (!name.is_empty() && !name.contains(", '")).then_some(name)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Named {
    ts: i64,
    name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct DepotMove {
    ts: i64,
    item: String,
    /// Deposited (positive) or taken (negative).
    n: i64,
}

#[derive(Default, Serialize, Deserialize)]
pub struct OwnedLogModule {
    /// Oldest line first, one per spell.
    scribed: Vec<Named>,
    /// Oldest line first, one per item.
    key_ring: Vec<Named>,
    /// Every move, oldest first.
    depot: Vec<DepotMove>,
    seq: i64,
    announce: crate::announce::Announce,
}

/// The row for `name` moved to the end with the newer instant.
fn file(rows: &mut Vec<Named>, ts: i64, name: &str) {
    let key = name.to_lowercase();
    rows.retain(|r| r.name.to_lowercase() != key);
    rows.push(Named {
        ts,
        name: name.to_string(),
    });
}

impl OwnedLogModule {
    pub fn new() -> Self {
        Self::default()
    }

    /// A scribe, key ring or depot line files its row. True when one was filed.
    fn line(&mut self, ev: &Event) -> bool {
        let text = message_text_of(ev.raw());
        let ts = ev.ts();
        if let Some(spell) = scribed_of(text) {
            file(&mut self.scribed, ts, spell);
        } else if let Some(item) = key_ring_of(text) {
            file(&mut self.key_ring, ts, item);
        } else if let Some((item, n)) = depot_move_of(text) {
            self.depot.push(DepotMove {
                ts,
                item: item.to_string(),
                n,
            });
        } else {
            return false;
        }
        true
    }
}

impl EqModule for OwnedLogModule {
    fn id(&self) -> &'static str {
        "ownedLog"
    }

    crate::persist_state!(keep: [], shared: []);

    fn reset(&mut self) {
        self.scribed.clear();
        self.key_ring.clear();
        self.depot.clear();
        self.seq = 0;
        self.announce.reset();
    }

    fn on_event(&mut self, ev: &Event, _live: bool) {
        self.seq = ev.seq();
        let changed = match ev.kind_of() {
            Kind::Epoch => {
                self.scribed.clear();
                self.key_ring.clear();
                self.depot.clear();
                true
            }
            Kind::Unknown => self.line(ev),
            _ => false,
        };
        if changed {
            self.announce.changed(self.seq);
        }
    }

    /// Moves on a filed line or a rebirth. See [`crate::announce`].
    fn published_seq(&self) -> Option<i64> {
        Some(self.announce.cursor())
    }

    /// `{ scribed: [{ ts, name }], keyRing: [{ ts, name }], depot: [{ ts, item, n }] }`, oldest first.
    fn snapshot(&self) -> Value {
        json!({
            "seq": self.seq,
            "state": { "scribed": self.scribed, "keyRing": self.key_ring, "depot": self.depot }
        })
    }
}

#[cfg(test)]
#[path = "owned_log_tests.rs"]
mod tests;
