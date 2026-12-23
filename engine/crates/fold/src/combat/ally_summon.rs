//! Whose summoned pet is it, when it has not said? The weakest ally bind (2026-11-20,
//! requirements/pet-rules.md rule 3).
//!
//! No line names the pet a summon makes. What the log does say is `<Name> begins casting <a pet
//! summon>.`, so `SummonWatch` keeps the summons no pet has been tied to yet, and
//! `AllyCharms::infer_summon_owner` ties one to a name from the game's pet-name table when that
//! name first acts against something the group is fighting. It guesses only when exactly ONE
//! group mate's summon is waiting. Split from `ally.rs` at the engine's file-size bar; the binds stay
//! there.
//!
//! A pet whose own name states its owner (`Brindle`s warder`) is bound here too (`bind_by_name`,
//! 2026-12-13): the same summoned-pet bind, made from the name instead of a guess.
//!
//! From Rulers of Kunark (`petcap.rs`, the line's time) one owner may hold several summoned pets: a
//! group mate's summons wait side by side (up to the cap) rather than the newest replacing the last,
//! each explains one pet, and a new guess ends only the guesses past the cap, not the earlier one.

use crate::combat::ally::{AllyBind, AllyCharms, AllyKind, AllyVia, NO_CLOCK};
use crate::combat::petcap::summoned_cap;
use crate::jsmap::JsMap;
use std::collections::HashMap;

/// How long after a group mate's `begins casting <a pet summon>` a first-seen pet name may still
/// be that summon's pet. A pet is summoned at camp and may not swing until the next pull.
pub const SUMMON_INFER_WINDOW_MS: i64 = 10 * 60_000;
/// A pet cannot act before its summon has finished casting. The shortest summon is longer.
pub const SUMMON_INFER_MIN_MS: i64 = 2_000;

/// The summons waiting for a pet, and when each unowned pet name was first seen.
#[derive(Default, serde::Serialize, serde::Deserialize)]
pub struct SummonWatch {
    /// casterKey → (display, cast ts oldest first) of a GROUP MATE's pet summons no pet has been
    /// tied to yet. One cast before Rulers of Kunark (a new one replaces it); up to the cap from it.
    /// Each is spent by the bind it explains, by that owner's leader line, and by
    /// `SUMMON_INFER_WINDOW_MS`.
    waiting: JsMap<(String, Vec<i64>)>,
    /// When YOU last began a pet summon no claim has answered. Your pet names you sooner or later;
    /// until it does, a new pet name may be yours, so nothing is guessed for a group mate.
    own_waiting: Option<i64>,
    /// petKey → when a summoned-pet name first acted with no bind. A name already fighting before
    /// a summon was cast is not that summon's pet.
    first_unbound: HashMap<String, i64>,
    /// The line being folded allows several summoned pets per owner (`petcap::several_pets`). Set
    /// before every line; the line's time, so `reset` leaves it alone.
    several_pets: bool,
    #[serde(default)]
    pub(super) recent_pet_casts: Vec<(String, String, i64)>,
}

impl SummonWatch {
    pub fn reset(&mut self) {
        self.waiting.clear();
        self.own_waiting = None;
        self.first_unbound.clear();
        self.recent_pet_casts.clear();
    }

    /// The line now being folded was written on or after Rulers of Kunark's launch instant.
    pub fn set_several_pets(&mut self, several: bool) {
        self.several_pets = several;
    }

    /// True while the line being folded allows several summoned pets per owner.
    pub fn several_pets(&self) -> bool {
        self.several_pets
    }

    /// A group mate began a pet summon. Before Rulers of Kunark it replaces their earlier one; from
    /// it, it waits beside them and only the oldest past the cap is dropped.
    pub fn note_group_summon(&mut self, caster_key: &str, caster: &str, ts: i64) {
        if let Some((display, casts)) = self.waiting.get_mut(caster_key) {
            if self.several_pets {
                *display = caster.to_string();
                casts.push(ts);
                let over = casts.len().saturating_sub(summoned_cap(true));
                casts.drain(..over);
                return;
            }
        }
        self.waiting
            .insert(caster_key.to_string(), (caster.to_string(), vec![ts]));
    }

    /// A group mate's summon was interrupted or fizzled: their newest waiting cast made no pet.
    pub fn group_summon_failed(&mut self, caster_key: &str) {
        let Some((_, casts)) = self.waiting.get_mut(caster_key) else {
            return;
        };
        casts.pop();
        if casts.is_empty() {
            self.waiting.remove(caster_key);
        }
    }

    /// A leader line tied this pet to this owner: one summon of theirs is explained (the only one,
    /// before Rulers of Kunark; the oldest, from it).
    pub fn explained(&mut self, owner_key: &str, pet_key: &str) {
        self.spend(owner_key, 0);
        self.first_unbound.remove(pet_key);
    }

    /// Spend the owner's waiting cast at `index`; the entry goes with its last cast.
    fn spend(&mut self, owner_key: &str, index: usize) {
        let Some((_, casts)) = self.waiting.get_mut(owner_key) else {
            return;
        };
        if index < casts.len() {
            casts.remove(index);
        }
        let emptied = casts.is_empty();
        if emptied || !self.several_pets {
            self.waiting.remove(owner_key);
        }
    }

    /// The bind on this name ended. The next pet with this name is a new one.
    pub fn forget_pet(&mut self, pet_key: &str) {
        self.first_unbound.remove(pet_key);
    }

    /// A summoned-pet name acted with no bind, whatever it swung at. The first such moment is kept.
    pub fn note_unbound(&mut self, pet_key: &str, ts: i64) -> i64 {
        *self.first_unbound.entry(pet_key.to_string()).or_insert(ts)
    }

    /// When this name first acted with no owner, if it has since its last bind or death.
    pub fn first_seen(&self, pet_key: &str) -> Option<i64> {
        self.first_unbound.get(pet_key).copied()
    }

    /// `You begin casting <a pet summon>.`
    pub fn note_own(&mut self, ts: i64) {
        self.own_waiting = Some(ts);
    }

    /// Your summon failed, or a pet has named you: nothing of yours is waiting for a name.
    pub fn clear_own(&mut self) {
        self.own_waiting = None;
    }

    /// The one group mate this pet can be credited to, spending their summon; `None` when there is
    /// not exactly one, or the name first acted before that cast could have finished.
    fn pick(
        &mut self,
        pet_key: &str,
        ts: i64,
        still_member: impl Fn(&str) -> bool,
    ) -> Option<(String, String)> {
        let first = self.note_unbound(pet_key, ts);
        let floor = ts.saturating_sub(SUMMON_INFER_WINDOW_MS);
        for (_, casts) in self.waiting.values_mut() {
            casts.retain(|at| *at >= floor);
        }
        self.waiting
            .retain(|k, (_, casts)| !casts.is_empty() && still_member(k));
        if self.own_waiting.is_some_and(|at| at < floor) {
            self.own_waiting = None;
        }
        if self.own_waiting.is_some() || self.waiting.len() != 1 {
            return None;
        }
        let (owner_key, owner, index) = {
            let (k, (owner, casts)) = self.waiting.iter().next()?;
            // The oldest cast that had finished before the name first acted. None: the name was
            // already acting before any of them could have finished, so it is somebody else's pet.
            let index = casts
                .iter()
                .position(|cast| first >= cast.saturating_add(SUMMON_INFER_MIN_MS))?;
            (k.to_string(), owner.clone(), index)
        };
        self.spend(&owner_key, index);
        self.first_unbound.remove(pet_key);
        Some((owner_key, owner))
    }
}

impl AllyCharms {
    /// A summoned-pet name acted with no bind, against something the group is fighting. Whose is
    /// it? `Some` when exactly one group mate's summon is waiting and the name first acted after
    /// that cast; the bind is made here. `still_member` is asked of each waiting caster, because a
    /// group mate who left is no longer guessed for.
    pub fn infer_summon_owner(
        &mut self,
        pet_key: &str,
        pet: &str,
        ts: i64,
        still_member: impl Fn(&str) -> bool,
    ) -> Option<AllyBind> {
        if self.binds.contains_key(pet_key) {
            return None;
        }
        let (owner_key, owner) = self.watch.pick(pet_key, ts, still_member)?;
        self.end_guesses_past_cap(&owner_key);
        Some(self.bind_summoned(pet_key, pet, (owner_key, owner), ts, AllyVia::Summon))
    }

    /// `Brindle`s warder`: a pet whose own name states its owner, bound the first time it acts. As
    /// sure as a leader line, and a summoned pet by construction (a warder, a familiar). It explains
    /// one waiting summon of the owner's, as a leader line does.
    pub fn bind_by_name(&mut self, pet_key: &str, pet: &str, owner: &str, ts: i64) -> AllyBind {
        let owner_key = eqlog::names::id_key(owner);
        self.watch.explained(&owner_key, pet_key);
        self.bind_summoned(
            pet_key,
            pet,
            (owner_key, owner.to_string()),
            ts,
            AllyVia::Name,
        )
    }

    /// A summoned pet's bind: no clock and no break rule. `owner` is (key, display).
    pub(super) fn bind_summoned(
        &mut self,
        pet_key: &str,
        pet: &str,
        owner: (String, String),
        ts: i64,
        via: AllyVia,
    ) -> AllyBind {
        let (owner_key, owner) = owner;
        let bind = AllyBind {
            name_key: pet_key.to_string(),
            display: pet.to_string(),
            charmer_key: owner_key.clone(),
            charmer: owner,
            bound_ts: ts,
            hold_until: NO_CLOCK,
            window_ms: NO_CLOCK,
            ambiguous: false,
            via,
            kind: AllyKind::Summon,
            defaulted: false,
        };
        self.binds.insert(pet_key.to_string(), bind.clone());
        self.friendlies.insert(owner_key);
        bind
    }

    /// Make room for a new summon guess for this owner. Before Rulers of Kunark: one pet at a time,
    /// so an earlier guess is over. From it: the owner's guesses stay up to the cap, and the oldest
    /// past it (counting the new one) end.
    pub(super) fn end_guesses_past_cap(&mut self, owner_key: &str) {
        let is_guess = |b: &AllyBind| b.via == AllyVia::Summon && b.charmer_key == owner_key;
        if !self.watch.several_pets() {
            self.binds.retain(|_, b| !is_guess(b));
            return;
        }
        let mut guesses: Vec<(i64, String)> = (self.binds.iter())
            .filter(|(_, b)| is_guess(b))
            .map(|(k, b)| (b.bound_ts, k.to_string()))
            .collect();
        let keep = summoned_cap(true).saturating_sub(1);
        if guesses.len() <= keep {
            return;
        }
        guesses.sort();
        let excess = guesses.len() - keep;
        for (_, key) in guesses.into_iter().take(excess) {
            self.binds.remove(&key);
        }
    }
}
