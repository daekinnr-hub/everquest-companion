//! `respawn.rs` across the PLACES of a zone (owner, 2026-11-03): the open pickzone tiers and a
//! private instance each keep their own clock; the respawn estimate is pooled across them, since
//! it is the same in each; creating the next private instance closes the last. A child module of
//! `respawn`, for its fields; `respawn_places_tests.rs` covers it.

use super::*;
use crate::event::Event;
use crate::modules::respawn_learned::least;

/// A zone line's base name, lowercase: the tier, any `- Solo`/`- Group` and a private instance's
/// `[instance N]` tag stripped. `Lake Nerius 4 (Refined) [instance 17]` and `Lake Nerius` are one.
pub(super) fn zone_base(zone: &str) -> String {
    let bare = zone.split(" [instance ").next().unwrap_or(zone);
    crate::jsfn::zone_tier(bare).0.to_lowercase()
}

/// The id a place's clock of a mob is kept and published under.
fn clock_id(zone: &str, key: &str) -> String {
    format!("{}::{}", id_key(zone), key)
}

/// The zone a learned gap files under: the stay's zone without a private instance's `[instance N]`
/// tag, since the respawn is the same in every instance (owner, 2026-11-03) and the wiki number
/// needs every place's gaps in one series (owner, 2026-11-05: three nameds in Nektropos Castle 4,
/// one gap in a joined instance and one in an own instance, each read as one gap on its own).
pub(super) fn learned_place(zone: &str) -> &str {
    zone.split(" [instance ").next().unwrap_or(zone)
}

/// A respawn shorter than this is not read as proof of a side: several mobs sharing the name make gaps
/// as short (`a treant`, Southern Karana, up 1:30 after a kill with gaps agreeing on 2:04).
const PROOF_LEAST_MS: i64 = 5 * 60_000;
/// How far under the shortest gap a mob must be up to prove it.
const PROOF_MARGIN_MS: i64 = 15_000;

/// The stay was a private instance (`zone` above tags it so).
fn is_private_instance(zone: &str) -> bool {
    zone.contains(" [instance ")
}

impl RespawnModule {
    /// `Player <You> creating instance <Zone> <Id>.`: the next zone line into that zone is that
    /// instance. You hold one private instance of a zone at a time, so creating the next closes
    /// the last, and its clocks go with it (owner, 2026-11-03). What it taught (`learned`) stays.
    pub(super) fn instance_created(&mut self, ev: &Event) {
        let (Some(zone), Some(id)) = (ev.str("zone"), ev.int("instance")) else {
            return;
        };
        self.close_private(&zone_base(zone), None);
        self.place.on_create(ev.ts(), zone, Some(id));
    }

    /// Drops the private clocks of one zone, all but those of the stay `keep` names.
    fn close_private(&mut self, base: &str, keep: Option<&str>) {
        let gone: Vec<String> = self
            .history
            .iter()
            .filter(|(_, h)| {
                is_private_instance(&h.zone)
                    && zone_base(&h.zone) == base
                    && keep != Some(h.zone.as_str())
            })
            .map(|(k, _)| k.to_string())
            .collect();
        for k in &gone {
            self.history.remove(k);
        }
        if !gone.is_empty() {
            self.rev += 1;
        }
    }

    /// A zone line: a new stay. Which side of an instance it is, its clocks being its own and never
    /// the open world's under the same line, is the loot tracker's answer (`loot_place.rs`): the
    /// creation notice, a group mate's invite, stepping out and back in, your removal. Until fork
    /// #33 only the creation notice counted, so walking back into an instance filed its kills on
    /// the open world's clock (the owner's crypt caretaker, 2026-12-14 22:05:08).
    pub(super) fn entered(&mut self, ev: &Event) {
        let entered = ev.str("zone").unwrap_or_default();
        if self.place.on_zone(ev.ts(), entered) {
            self.was_open();
        }
        let stay = match self.place.private_id() {
            Some(id) => {
                let stay = format!("{entered} [instance {id}]");
                self.close_private(&zone_base(entered), Some(&stay));
                stay
            }
            None => entered.to_string(),
        };
        let left = std::mem::replace(&mut self.zone, stay);
        self.away.moved(&left, &self.zone, ev.ts());
        self.zone_since = ev.ts();
        self.unsure.clear();
        // No gap spans a new stay, so nothing is awaiting a sign of life any more.
        self.awaiting.clear();
        // The revision moves, because the zone is part of what the screen shows: without this both
        // surfaces keep drawing the old zone's clocks while the log stays quiet.
        self.rev += 1;
    }

    /// A mob is up in a stay that may be the instance or the open tier of the same line (`Unsure` in
    /// `loot_place.rs`). Up before the instance's one can have respawned, it is the open world's, and so
    /// is the stay (fork #33). Only the first line naming it in the stay is asked.
    pub(super) fn named_up(&mut self, key: &str, ts: i64) {
        if !self.place.is_unsure() || self.unsure.contains_key(key) {
            return;
        }
        let before = self.history.get(&clock_id(&self.zone, key)).cloned();
        let too_early = before
            .as_ref()
            .and_then(|h| self.shortest_respawn(h).map(|r| ts - h.last_ts < r - PROOF_MARGIN_MS))
            .unwrap_or(false);
        self.unsure.insert(key.to_string(), before);
        if too_early && self.place.was_open() {
            self.was_open();
        }
    }

    /// The mob's shortest gap, when its gaps agree on it and none is shorter: one mob of that name.
    fn shortest_respawn(&self, h: &MobHistory) -> Option<i64> {
        let agreed = self.agreed_gap(h, 0)?;
        let shortest = self.pooled_gaps(h).0?;
        (shortest >= PROOF_LEAST_MS && agreed - shortest <= PROOF_MARGIN_MS).then_some(shortest)
    }

    /// The stay you stand in was the open world's all along: its zone, its time out and every clock it
    /// touched go there, and the instance's clocks are again what they were before it.
    pub(super) fn was_open(&mut self) {
        let open = learned_place(&self.zone).to_string();
        let inst = std::mem::replace(&mut self.zone, open);
        self.away.misread(&inst, &self.zone, self.zone_since);
        for (key, before) in std::mem::take(&mut self.unsure) {
            let id = clock_id(&inst, &key);
            let stay = self.history.take(&id);
            if let Some(stay) = stay {
                self.join_open(&stay, before.as_ref());
            }
            if let Some(h) = before {
                self.history.insert(id, h);
            }
        }
        self.rev += 1;
    }

    /// One clock of a stay that was the open world's, put on the open world's: its kills and gaps since
    /// `before`, or its sighting alone.
    fn join_open(&mut self, stay: &MobHistory, before: Option<&MobHistory>) {
        let id = clock_id(&self.zone, &stay.key);
        let was = self.history.take(&id);
        let mut h = if stay.last_ts >= self.zone_since {
            let (kills, samples) = before.map_or((0, 0), |b| (b.kills, b.samples));
            let fresh = usize::try_from(stay.samples - samples).unwrap_or(0);
            let gaps = &stay.gaps[stay.gaps.len().saturating_sub(fresh)..];
            let mut h = MobHistory {
                zone: self.zone.clone(),
                gaps: was.as_ref().map(|w| w.gaps.clone()).unwrap_or_default(),
                ..stay.clone()
            };
            h.gaps.extend(gaps);
            h.gaps.drain(..h.gaps.len().saturating_sub(RESPAWN_MAX_GAPS));
            h.min_gap_ms = least(was.as_ref().and_then(|w| w.min_gap_ms), gaps.iter().copied().min());
            h.samples = was.as_ref().map_or(0, |w| w.samples) + stay.samples - samples;
            h.kills = was.as_ref().map_or(0, |w| w.kills) + stay.kills - kills;
            h
        } else {
            let Some(was) = was else { return };
            was
        };
        h.seen_ts = stay.seen_ts;
        h.seen_via = stay.seen_via;
        h.seen_pub_ts = stay.seen_pub_ts;
        self.history.insert(id, h);
    }

    /// The mob's gaps across every place of its zone: the open tiers, a private instance. The
    /// spawn time is the same in each (owner, 2026-11-03: "the amount of time it takes to spawn
    /// isn't different between instances"), so a gap learned in the open +4 times the +3's clock
    /// too. Each place keeps its own clock base; only the smallest gap and the count are pooled.
    ///
    /// Pooled from the LEARNED store as well as the history, because the history forgets a place:
    /// creating the next private instance drops the last one's entries, and the 800-mob LRU drops
    /// the rest in time. Every history gap is recorded in the store the moment it is learned, so
    /// the count is the larger of the two, never their sum (owner, 2026-11-07: the Nektropos
    /// Castle nameds respawned in 21-24 minutes in the Nov 5 instance; two days on, in a fresh
    /// instance, each clock ran from the open world's hour-long gap alone, "your kills (1 gap)").
    pub(super) fn pooled_gaps(&self, h: &MobHistory) -> (Option<i64>, i64) {
        let base = zone_base(&h.zone);
        let mut min = h.min_gap_ms;
        let mut samples = h.samples;
        for o in self.history.values() {
            if o.key != h.key || o.zone == h.zone || o.samples == 0 || zone_base(&o.zone) != base {
                continue;
            }
            samples += o.samples;
            min = least(min, o.min_gap_ms);
        }
        let (learned_min, learned_count) = self.learned.pooled(&h.key, |z| zone_base(z) == base, 0);
        (least(min, learned_min), samples.max(learned_count))
    }

    /// The same with every gap under `floor` left out (a watch marked "several mobs share this
    /// name", owner 2026-11-09): the lowest gap of `floor` or more and how many there are, off the
    /// learned store (every gap) and the history's recent ones. A same-named spawn's short gap never
    /// numbers the clock; with no gap above the floor the ladder falls to the wiki, then to none.
    pub(super) fn pooled_gaps_above(&self, h: &MobHistory, floor: i64) -> (Option<i64>, i64) {
        let base = zone_base(&h.zone);
        let mut min: Option<i64> = None;
        let mut samples: i64 = 0;
        for o in self.history.values() {
            if o.key != h.key || zone_base(&o.zone) != base {
                continue;
            }
            let above = o.gaps.iter().copied().filter(|g| *g >= floor);
            samples += above.clone().count() as i64;
            min = least(min, above.min());
        }
        let (learned_min, learned_count) =
            self.learned.pooled(&h.key, |z| zone_base(z) == base, floor);
        (least(min, learned_min), samples.max(learned_count))
    }

    /// The gap the mob's kills agree on across the zone's places (`respawn_learned.rs agreed`), off
    /// the learned store alone: every gap the history learns is recorded there.
    pub(super) fn agreed_gap(&self, h: &MobHistory, floor: i64) -> Option<i64> {
        let base = zone_base(&h.zone);
        self.learned.agreed(&h.key, |z| zone_base(z) == base, floor)
    }
}
