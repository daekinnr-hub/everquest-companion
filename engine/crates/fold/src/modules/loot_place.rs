//! Where a loot happened (owner, 2026-12-15, on a Best in slot hover: "how do we know if it's from
//! the raid instance or the non-raid?"; "find a way to make it obvious if it's open world or raid
//! specific loot"). The `loot` module stamps each row with the place it stood in when the line was
//! folded: `raid`, `instance` or `open`, and `stay`, the time of the zone line that place began at.
//!
//! The instance rules are `crawl_kills.rs`'s, on the same measured lines (MEASURED.md, "Instance
//! lines"): `Player <You> creating instance <Zone> <Id>.` or `<Name> has asked you to join the
//! instance: <Zone line>.` before the zone line starts an instance; a `- Group` / `- Solo` zone line
//! starts one by itself and is the RAID instance (186 such stays in the owner's log, Aug 12 to
//! Dec 15, none printed a Dungeon Crawl completion); coming back to the unfinished, unremoved
//! instance's zone line inside `RESUME_MS` resumes it; anything else is the open world.
//!
//! An instance prints the open world's own zone line, so the SAME line again is read by where you
//! stood (fork #33; MEASURED.md, "Which side of an instance a repeated zone line is"): inside, it is
//! the step OUT into the zone's open version, unless a login came first (that puts you back in);
//! outside, it is the step back IN when the zone line before it was this zone's, and the open world
//! when you walked in from another zone. A `- Group` / `- Solo` line is never the open world's, so it
//! always resumes. The respawn clocks read the same tracker (`respawn_places.rs`).
//!
//! An open tier reached from another one is a `/pickzone` or the step back in, and both print the
//! instance's line. `pickzone.rs` settles most of them at the zone line. The rest are read as the step
//! in and stay open to proof (`Unsure`): the wait line that dates a pick to this very move, the same
//! tier's line again (only the open tier leads into the instance by it: out of an instance you land in
//! the zone without a tier), or a mob up before it could be, which the respawn clocks see
//! (`respawn_places.rs`). Each makes the stay the open world's, from the line that proves it.
//!
//! Whether an instance was a Dungeon Crawl is only known at its completion line, after many of its
//! loots. Rows are never rewritten (the app concatenates appended rows), so `stay` is the join: an
//! instance's `stay` is the `startTs` crawl_kills gives its run, and the app calls a row a crawl's
//! when a completed run starts at its `stay` (`shared/lootPlace.ts`). A completion in the open world
//! makes crawl_kills a run from that zone line, which is the open stay's `stay` too.

use super::crawl_kills::{invite_of, removed_of, EVIDENCE_MS, RESUME_MS};
use super::pickzone::{is_move, Move, Pick, Picks};
use crate::jsfn::zone_tier;
use eqlog::names::id_key;

/// A notice or invite waiting for its zone line (`crawl_kills.rs Evidence`).
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
struct Evidence {
    ts: i64,
    zone: String,
    exact: bool,
    id: Option<i64>,
}

/// The newest instance, for a resume.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
struct Inst {
    zone: String,
    start: i64,
    /// The creation notice's number; an invite prints none.
    id: Option<i64>,
    done: bool,
    removed: bool,
    away_since: Option<i64>,
}

/// The place a loot row is stamped with.
#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize)]
pub struct Here {
    #[serde(with = "crate::persist::static_str")]
    pub place: crate::persist::Static,
    pub stay: i64,
}

/// A stay read as the step back into the instance that may have been a pick of the open tier.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
struct Unsure {
    load: i64,
    entered: i64,
    /// Since when you were out of the instance, if this stay was not in it.
    away_since: Option<i64>,
}

#[derive(Debug, Default, serde::Serialize, serde::Deserialize)]
pub struct PlaceTrack {
    me: String,
    pending: Vec<Evidence>,
    inst: Option<Inst>,
    inside: bool,
    here: Option<Here>,
    /// The zone line before this one, and whether a login came since it.
    last_line: String,
    logged_in: bool,
    picks: Picks,
    unsure: Option<Unsure>,
}

fn is_raid_line(line: &str) -> bool {
    line.contains(" - Group") || line.contains(" - Solo")
}

/// `Lake Nerius 4 (Refined)`, not `Lake Nerius`: an open zone is entered by this line only by a pick.
fn has_tier(line: &str) -> bool {
    zone_tier(line).0 != line
}

/// From one line of a zone to another with a tier, in the open world: a pick.
fn is_pick(before: &str, line: &str) -> bool {
    before != line
        && has_tier(line)
        && !is_raid_line(before)
        && zone_tier(before).0 == zone_tier(line).0
}

impl Evidence {
    /// Is this the zone line it announced?
    fn names(&self, line: &str) -> bool {
        if self.exact {
            line == self.zone
        } else {
            zone_tier(line).0 == self.zone
        }
    }
}

impl PlaceTrack {
    /// `me` is the log's character name, when the file name gave one: only your own removal ends an instance.
    pub fn new(me: Option<&str>) -> Self {
        PlaceTrack {
            me: me.map(id_key).unwrap_or_default(),
            ..Self::default()
        }
    }

    /// Where the next loot row stands; none before the first zone line.
    #[must_use]
    pub fn here(&self) -> Option<Here> {
        self.here
    }

    pub fn clear(&mut self) {
        self.pending.clear();
        self.inst = None;
        self.inside = false;
        self.here = None;
        self.last_line.clear();
        self.logged_in = false;
        self.picks = Picks::default();
        self.unsure = None;
    }

    /// The stay is read as your instance, but may be the open tier of the same line.
    #[must_use]
    pub fn is_unsure(&self) -> bool {
        self.unsure.is_some()
    }

    /// Something proved that an unsure stay was the open world's. True when there was one.
    pub fn was_open(&mut self) -> bool {
        let Some(u) = self.unsure.take() else {
            return false;
        };
        self.picks.picked(u.load);
        self.inside = false;
        if let Some(i) = self.inst.as_mut() {
            i.away_since = u.away_since;
        }
        self.here = Some(Here {
            place: "open",
            stay: u.entered,
        });
        true
    }

    /// Somebody began to cast: an evacuation moves you inside the place you are in.
    pub fn on_cast(&mut self, ts: i64, spell: &str) {
        self.picks.on_cast(ts, spell);
    }

    /// The private instance you stand in: its own number, or the time it began when none was printed.
    #[must_use]
    pub fn private_id(&self) -> Option<i64> {
        let inst = self.inst.as_ref().filter(|_| self.inside)?;
        Some(inst.id.unwrap_or(inst.start))
    }

    /// An instance to come. Its zone line may repeat the one you stand by, so nothing is proved by that
    /// line, and a creation has closed the old instance's clocks: an unsure stay is left as it was read.
    fn announced(&mut self, evidence: Evidence) {
        self.unsure = None;
        self.pending.push(evidence);
    }

    /// `Welcome to EverQuest Legends!`: the next zone line is where you logged out, not a step.
    pub fn on_login(&mut self) {
        self.logged_in = true;
    }

    /// `Player <You> creating instance <Zone> <Id>.`: the base zone name and the number.
    pub fn on_create(&mut self, ts: i64, zone: &str, id: Option<i64>) {
        self.announced(Evidence {
            ts,
            zone: zone.trim().to_string(),
            exact: false,
            id,
        });
    }

    /// An unparsed line: an invite, your removal from an instance, or a `/pickzone` line. True when it
    /// proves the stay was the open world's (`was_open`).
    pub fn on_line(&mut self, ts: i64, text: &str) -> bool {
        if let Some(picked) = self.picks.on_line(ts, text) {
            return self.on_dated_pick(picked);
        }
        if let Some(line) = invite_of(text) {
            self.announced(Evidence {
                ts,
                zone: line,
                exact: true,
                id: None,
            });
            return false;
        }
        if let Some((who, zone)) = removed_of(text) {
            let place = zone_tier(zone).0;
            if self.me.is_empty() || id_key(who) != self.me {
                return false;
            }
            if let Some(i) = self.inst.as_mut().filter(|i| zone_tier(&i.zone).0 == place) {
                i.removed = true;
            }
        }
        false
    }

    /// The last pick is dated: it was the move into this stay, or an older one and this was none.
    fn on_dated_pick(&mut self, picked: i64) -> bool {
        match self.unsure.as_ref() {
            Some(u) if is_move(picked, u.load) => self.was_open(),
            _ => {
                self.unsure = None;
                false
            }
        }
    }

    /// The Dungeon Crawl completion: the instance it lands in does not resume.
    pub fn on_done(&mut self) {
        self.unsure = None;
        if let Some(i) = self.inst.as_mut().filter(|_| self.inside) {
            i.done = true;
        }
    }

    /// A zone line: start, resume or leave the instance. True when it proves that the stay it ends
    /// was the open world's (`was_open`).
    pub fn on_zone(&mut self, ts: i64, line: &str) -> bool {
        let step = self.picks.arrive(ts);
        let again = self.last_line == line && !self.logged_in && !step.evac;
        let corrected = again && has_tier(line) && self.was_open();
        self.unsure = None;
        self.settle(ts, line, &step);
        corrected
    }

    fn settle(&mut self, ts: i64, line: &str, step: &Move) {
        self.pending.retain(|e| ts - e.ts <= EVIDENCE_MS);
        let logged_in = std::mem::take(&mut self.logged_in);
        let before = std::mem::replace(&mut self.last_line, line.to_string());
        if let Some(at) = self.pending.iter().rposition(|e| e.names(line)) {
            let evidence = self.pending.remove(at);
            return self.start(ts, line, evidence.id);
        }
        let stayed = logged_in || step.evac;
        if self.back_in(ts, line, &before, stayed) && self.is_step_in(ts, line, &before, step) {
            return self.resume(line);
        }
        if is_raid_line(line) {
            return self.start(ts, line, None);
        }
        if !logged_in && is_pick(&before, line) {
            self.picks.picked(step.load);
        }
        if let Some(i) = self.inst.as_mut().filter(|_| self.inside) {
            i.away_since = Some(ts);
        }
        self.inside = false;
        self.here = Some(Here {
            place: "open",
            stay: ts,
        });
    }

    /// The zone line may be the instance's (`back_in`). Is it, and not a pick of the open tier of the
    /// same line? Yes when the log does not say, and then the stay is unsure.
    fn is_step_in(&mut self, ts: i64, line: &str, before: &str, step: &Move) -> bool {
        if self.inside || before == line || is_raid_line(line) {
            return true;
        }
        match self.picks.was_pick(step) {
            Pick::No => true,
            Pick::Yes => {
                self.picks.picked(step.load);
                false
            }
            Pick::Unknown => {
                self.unsure = Some(Unsure {
                    load: step.load,
                    entered: ts,
                    away_since: self.inst.as_ref().and_then(|i| i.away_since),
                });
                true
            }
        }
    }

    /// Is this zone line the running instance's, and not the open world's of the same name? `stayed`: a
    /// login or an evacuation inside the zone, which leave you where you were, in an instance whose
    /// Dungeon Crawl is done too.
    fn back_in(&self, ts: i64, line: &str, before: &str, stayed: bool) -> bool {
        let Some(i) = self.inst.as_ref() else {
            return false;
        };
        if self.inside && stayed {
            return !i.removed && i.zone == line;
        }
        let live = !i.done
            && !i.removed
            && i.zone == line
            && i.away_since.is_none_or(|a| ts - a <= RESUME_MS);
        if !live || is_raid_line(line) {
            return live;
        }
        if self.inside || (stayed && before == line) {
            return false;
        }
        zone_tier(before).0 == zone_tier(line).0
    }

    fn resume(&mut self, line: &str) {
        let Some(i) = self.inst.as_mut() else {
            return;
        };
        i.away_since = None;
        self.inside = true;
        self.here = Some(Here {
            place: if is_raid_line(line) { "raid" } else { "instance" },
            stay: i.start,
        });
    }

    fn start(&mut self, ts: i64, line: &str, id: Option<i64>) {
        self.inst = Some(Inst {
            zone: line.to_string(),
            start: ts,
            id,
            done: false,
            removed: false,
            away_since: None,
        });
        self.inside = true;
        self.here = Some(Here {
            place: if is_raid_line(line) { "raid" } else { "instance" },
            stay: ts,
        });
    }
}
