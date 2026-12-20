//! `voidlings`: where the player's own log met a voidling, the dark NPC whose hail opens a raid
//! instance (owner, 2026-12-08, Kunark launch: "lets do it, do we have the locations or do we need to
//! somehow gather and add to wiki?"). The wiki's Voidling page names no zone, so the log is the
//! source. The Maps tab and the Voidlings list read it (`shared/voidlings.ts`).
//!
//! - A SIGHTING is a line only a player beside a voidling sees: its own words (`Voidling says, '...'`,
//!   to this player or to anyone in earshot), the player's hail (`You say, 'Hail, voidling'`) or a con
//!   (`Voidling regards you ...`). Chat that names a voidling (`X tells General:1, 'voidling in TD?'`)
//!   is never one: the owner's rule, app data comes from his own log, never from chat.
//! - A VISIT is one row: the sightings in one zone with no gap over VISIT_GAP_MS, `{ zone, ts, last, n,
//!   loc?, locTs?, raid?, instance?, inside? }`. The zone is the log's last `You have entered` (the
//!   parser already leaves out `an area where Bind Affinity is allowed`); before any zone line a
//!   sighting has no place and is not filed.
//! - THE LOC is the `/loc` read nearest in time to the visit, within LOC_MS before its first sighting
//!   or after its last (`Your Location is Y, X, Z`, `/loc`'s own order, which is the wiki's).
//! - THE RAID. After `danger` the game assigns `Potential of the Void - <Boss> - Weekly` and says
//!   `<Instance> - Group is now available to you.` (measured 2026-12-08 on the owner's log and archives:
//!   Paineel → Master Yael, The Ruins of Old Paineel; The Oasis of Marr → Innoruuk, The Plane of Hate;
//!   The Feerrott → Cazic Thule, The Plane of Fear; Nagafen's Lair → Lord Nagafen; Permafrost Keep →
//!   Lady Vox, The Permafrost Caverns; Kedge Keep → Kedge Keep, no task). Either within RAID_MS after
//!   the visit's last sighting is that visit's; the first one wins. THE INSTANCE ONLY AFTER THE VOIDLING
//!   TOOK IT (2026-12-12): `Voidling says, 'Your hubris risks our very reality itself.'` (its answer to
//!   `danger`) within RAID_MS before. In the owner's history every voidling-made instance (84) had that line;
//!   the one that did not was Veeshan's Peak on 2026-12-11, opened 26 s after a bare hail by the key just
//!   put on his key ring (`Defiled Key to the Peak has been added to your key ring.`), not by the voidling.
//! - INSIDE: the voidling in a raid instance asks `Ah, time to [leave]?`; that line, or a zone named
//!   `... - Group` / `- Solo` / `- Raid`, marks the visit `inside` (the way out, not the way in).
//! - A WORLD FACT: a rebirth keeps the rows. BOUNDED: the newest VOIDLINGS_CAP visits.

use crate::event::{Event, Kind};
use crate::message_overlay::message_text_of;
use crate::EqModule;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use super::gaps_locs::loc_of;

/// How many visits are kept. `shared/voidlings.ts VOIDLINGS_CAP` is the same number.
pub const VOIDLINGS_CAP: usize = 500;
/// Sightings in one zone further apart than this are two visits.
const VISIT_GAP_MS: i64 = 10 * 60_000;
/// A `/loc` this near a visit (before its first sighting or after its last) places it.
const LOC_MS: i64 = 2 * 60_000;
/// The task and the instance line follow `danger` within seconds; three minutes allows a slow reply.
const RAID_MS: i64 = 3 * 60_000;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Visit {
    zone: String,
    ts: i64,
    last: i64,
    n: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    loc: Option<[f64; 3]>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    loc_ts: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    raid: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    instance: Option<String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    inside: bool,
}

impl Visit {
    /// How far `at` lies from the visit's span: 0 inside it.
    fn gap(&self, at: i64) -> i64 {
        if at < self.ts {
            self.ts - at
        } else if at > self.last {
            at - self.last
        } else {
            0
        }
    }

    /// Take the `/loc` read at `at` when it is nearer than the one kept.
    fn offer_loc(&mut self, at: i64, p: [f64; 3]) -> bool {
        let gap = self.gap(at);
        if gap > LOC_MS || self.loc_ts.is_some_and(|t| self.gap(t) <= gap) {
            return false;
        }
        self.loc = Some(p);
        self.loc_ts = Some(at);
        true
    }
}

#[derive(Default, Serialize, Deserialize)]
pub struct VoidlingsModule {
    /// Oldest visit first.
    rows: Vec<Visit>,
    zone: Option<String>,
    last_loc: Option<(i64, [f64; 3])>,
    /// When the voidling last took a `danger` (its HUBRIS line): an instance line counts only after one.
    #[serde(default)]
    accepted: Option<i64>,
    seq: i64,
    announce: crate::announce::Announce,
}

/// The voidling's answer to `danger`: it is making the instance.
const HUBRIS: &str = "Voidling says, 'Your hubris risks our very reality itself.'";

/// `name` is `voidling`, any case.
pub(crate) fn is_voidling(name: &str) -> bool {
    name.eq_ignore_ascii_case("voidling")
}

/// A line only a player beside a voidling sees: its words, the player's hail, a con.
pub(crate) fn voidling_sighting(text: &str) -> bool {
    if let Some((who, _)) = text.split_once(" says, '") {
        return is_voidling(who);
    }
    if let Some((who, _)) = text.split_once(" regards you ") {
        return is_voidling(who);
    }
    text.strip_prefix("You say, 'Hail, ")
        .and_then(|r| r.strip_suffix('\''))
        .is_some_and(is_voidling)
}

/// `You have been assigned the task 'Potential of the Void - Lord Nagafen - Weekly'.` → `Lord Nagafen`.
/// Kunark raids use `Fragment of the Void - <Boss> - Weekly`.
pub(crate) fn raid_of(text: &str) -> Option<&str> {
    let rest = text.strip_prefix("You have been assigned the task '")?;
    let task = rest
        .strip_prefix("Potential of the Void - ")
        .or_else(|| rest.strip_prefix("Fragment of the Void - "))?
        .strip_suffix("'.")?;
    let boss = task.rsplit_once(" - ").map_or(task, |(b, _)| b).trim();
    (!boss.is_empty()).then_some(boss)
}

/// `The Plane of Hate - Group is now available to you.` → `The Plane of Hate - Group`.
pub(crate) fn instance_of(text: &str) -> Option<&str> {
    let name = text.strip_suffix(" is now available to you.")?.trim();
    (!name.is_empty()).then_some(name)
}

/// A raid instance's zone name: `Nagafen's Lair - Group 4 (Refined)`.
fn instance_zone(zone: &str) -> bool {
    [" - Group", " - Solo", " - Raid"]
        .iter()
        .any(|s| zone.contains(s))
}

impl VoidlingsModule {
    pub fn new() -> Self {
        Self::default()
    }

    /// The visit still open at `ts` for the window `ms` after its last sighting.
    fn open(&mut self, ts: i64, ms: i64) -> Option<&mut Visit> {
        self.rows.last_mut().filter(|v| ts - v.last <= ms)
    }

    fn sighting(&mut self, text: &str, ts: i64) -> bool {
        let Some(zone) = self.zone.clone() else {
            return false;
        };
        let inside = text.contains("[leave]") || instance_zone(&zone);
        let extend = self
            .rows
            .last()
            .is_some_and(|v| v.zone == zone && ts - v.last <= VISIT_GAP_MS);
        if extend {
            if let Some(v) = self.rows.last_mut() {
                v.last = ts;
                v.n += 1;
                v.inside |= inside;
            }
        } else {
            self.rows.push(Visit {
                zone,
                ts,
                last: ts,
                n: 1,
                loc: None,
                loc_ts: None,
                raid: None,
                instance: None,
                inside,
            });
            if self.rows.len() > VOIDLINGS_CAP {
                self.rows.remove(0);
            }
        }
        if let Some((at, p)) = self.last_loc {
            if let Some(v) = self.rows.last_mut() {
                v.offer_loc(at, p);
            }
        }
        true
    }

    fn line(&mut self, ev: &Event) -> bool {
        let text = message_text_of(ev.raw());
        let ts = ev.ts();
        if voidling_sighting(text) {
            if text == HUBRIS {
                self.accepted = Some(ts);
            }
            return self.sighting(text, ts);
        }
        if let Some(p) = loc_of(text) {
            self.last_loc = Some((ts, p));
            return self.open(ts, LOC_MS).is_some_and(|v| v.offer_loc(ts, p));
        }
        if let Some(boss) = raid_of(text) {
            return match self.open(ts, RAID_MS) {
                Some(v) if v.raid.is_none() => {
                    v.raid = Some(boss.to_string());
                    true
                }
                _ => false,
            };
        }
        if let Some(name) = instance_of(text) {
            if !self.accepted.is_some_and(|at| ts >= at && ts - at <= RAID_MS) {
                return false;
            }
            return match self.open(ts, RAID_MS) {
                Some(v) if v.instance.is_none() => {
                    v.instance = Some(name.to_string());
                    true
                }
                _ => false,
            };
        }
        false
    }
}

impl EqModule for VoidlingsModule {
    crate::persist_state!(keep: [], shared: []);

    fn id(&self) -> &'static str {
        "voidlings"
    }

    fn reset(&mut self) {
        self.rows.clear();
        self.zone = None;
        self.last_loc = None;
        self.accepted = None;
        self.seq = 0;
        self.announce.reset();
    }

    fn on_event(&mut self, ev: &Event, _live: bool) {
        self.seq = ev.seq();
        let changed = match ev.kind_of() {
            // A rebirth keeps the rows: where a voidling stands is the world's, not the character's.
            Kind::Epoch => false,
            Kind::Zone => {
                self.zone = ev.str("zone").map(str::to_string);
                false
            }
            _ => self.line(ev),
        };
        if changed {
            self.announce.changed(self.seq);
        }
    }

    /// Moves on a new or longer visit, a loc, a raid or an instance. See [`crate::announce`].
    fn published_seq(&self) -> Option<i64> {
        Some(self.announce.cursor())
    }

    /// `[{ zone, ts, last, n, loc?, locTs?, raid?, instance?, inside? }]`, oldest visit first.
    fn snapshot(&self) -> Value {
        json!({ "seq": self.seq, "state": self.rows })
    }
}

#[cfg(test)]
#[path = "voidlings_tests.rs"]
mod tests;
