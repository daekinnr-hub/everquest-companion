//! Succession: which of your summoned pets a claim retires (world-model law 4). Split from
//! `world.rs` at the engine's file-size bar; a child module, so it reads the model's own fields.
//!
//! Before Rulers of Kunark a claim retires every other summoned pet (`retire_prior_summoned`). From
//! launch (`petcap.rs`, the line's time) it retires only those past `KUNARK_SUMMONED_PET_CAP`,
//! seen least lately first (`retire_beyond_cap`).
//!
//! Your own limit line (`You cannot have more pets: you have %1, and ... allow(s) %2.`, the client's
//! text, printed to you alone) states your allowance exactly, so from that line `%2` is your cap,
//! whatever the date says. A stance, invocation or Arte line may change the allowance, and the date's
//! cap holds again until the next limit line (`petcap::PetAllowance`, which the buff model holds
//! too). A group mate's pets never read it: their cap stays the date's (`ally_summon.rs`).

use super::{PetKind, WorldModel};
use eqlog::names::id_key_ref;

impl WorldModel {
    /// A claim on a live pet of this name: it is the same pet, seen now.
    pub(super) fn note_claimed(&mut self, at: usize, ts: i64) {
        self.insts[at].last_seen_ts = ts;
        self.insts[at].acted_ts = ts;
    }

    /// The succession a new claim of `pet` sets off, by the rule the line's time puts in force.
    pub(super) fn retire_for_claim(&mut self, pet: usize, ts: i64) {
        self.insts[pet].acted_ts = ts;
        let cap = self.allowance.cap();
        if cap > 1 {
            self.retire_beyond_cap(pet, cap, ts);
        } else {
            self.retire_prior_summoned(pet, ts);
        }
    }

    /// Your pet `name` was credited with an action at `ts`. From Rulers of Kunark (or once your own
    /// limit line stated room for more than one) that is its sign of life for the cap; before it
    /// nothing reads it, so nothing is written.
    pub fn note_pet_acted(&mut self, name: &str, ts: i64) {
        if !self.allowance.several() && self.allowance.cap() <= 1 {
            return;
        }
        if let Some(at) = self.charmed_active(&id_key_ref(name)) {
            let inst = &mut self.insts[at];
            inst.acted_ts = inst.acted_ts.max(ts);
        }
    }

    /// Several summoned pets, from Rulers of Kunark (`petcap.rs`). A claim retires nothing until the
    /// claimed pet would make one too many; then the summoned pets seen least lately (`acted_ts`: a
    /// claim, a repeat claim, a swing, a miss) retire until `cap` are left. The pet just claimed
    /// always stays. The cap is what keeps a name the game despawned without a line from being
    /// yours for good.
    fn retire_beyond_cap(&mut self, pet: usize, cap: usize, ts: i64) {
        let mut others: Vec<usize> = Vec::new();
        for (_, list) in self.active_by_name.iter() {
            others.extend(list.iter().copied().filter(|&at| {
                let inst = &self.insts[at];
                at != pet && inst.charmed && inst.pet_kind == Some(PetKind::Summoned)
            }));
        }
        let keep = cap.saturating_sub(1);
        if others.len() <= keep {
            return;
        }
        // Seen least lately first; two seen at the same moment go oldest spawn first.
        others.sort_by_key(|&at| (self.insts[at].acted_ts, at));
        let excess = others.len() - keep;
        for at in others.into_iter().take(excess) {
            self.retire(at, ts);
        }
    }

    /// The single-pet invariant, for summoned pets (world-model law 4), on every line written
    /// before Rulers of Kunark's launch instant.
    ///
    /// You get one class pet, and re-summoning despawns the one you had — the game prints nothing
    /// when it happens, so the successor's own claim tell is the only evidence that ever arrives.
    ///
    /// Retirement, not deletion: the old pet keeps its instance and everything already attributed to
    /// it (aggregates key by instanceId). What ends is its future.
    ///
    /// Summoned only. A charmed pet and a summoned one demonstrably alive together is an unobserved
    /// shape, and the awaiting-sample law says it gets no rule invented for it — least of all one
    /// whose failure mode is deleting a live pet's damage.
    fn retire_prior_summoned(&mut self, pet: usize, ts: i64) {
        let keys: Vec<String> = self
            .active_by_name
            .iter()
            .map(|(k, _)| k.to_string())
            .collect();
        for key in keys {
            // Backwards by index, for the reason `retire_stale` states: `retire()` splices these.
            let mut i = match self.active_by_name.get(&key) {
                Some(live) => live.len(),
                None => continue,
            };
            while i > 0 {
                i -= 1;
                let at = match self.active_by_name.get(&key) {
                    Some(live) if i < live.len() => live[i],
                    _ => continue,
                };
                let inst = &self.insts[at];
                if !inst.charmed || inst.pet_kind != Some(PetKind::Summoned) || at == pet {
                    continue;
                }
                self.retire(at, ts);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::combat::petcap::{PetAllowance, KUNARK_SUMMONED_PET_CAP};

    /// From Rulers of Kunark a claim keeps the pets you have, up to the cap; past it the pet seen
    /// least lately retires, and a pet that swung since is seen more lately than its elder.
    #[test]
    fn several_pets_stay_until_the_cap_and_the_one_seen_least_lately_retires() {
        let mut w = WorldModel::new();
        w.allowance = PetAllowance::for_test(true, None);
        let a = w.claim("Jaber", 0);
        let b = w.claim("Gonekn", 1_000);
        let c = w.claim("Vebarn", 2_000);
        for pet in [&a, &b, &c] {
            assert!(w.is_live_pet(&pet.instance_id));
        }
        // Jaber swings after the others were claimed: Gonekn is now the one seen least lately.
        w.note_pet_acted("Jaber", 3_000);
        let d = w.claim("Kabn", 4_000);
        assert!(w.is_retired(&b.instance_id));
        for pet in [&a, &c, &d] {
            assert!(w.is_live_pet(&pet.instance_id));
        }
        assert_eq!(w.pet_instances().len(), KUNARK_SUMMONED_PET_CAP);
    }

    /// A charmed pet is no summoned pet: the cap never counts or retires it, before launch or after.
    #[test]
    fn a_charmed_pet_stays_beside_any_number_of_summoned_claims() {
        for several in [false, true] {
            let mut w = WorldModel::new();
            w.allowance = PetAllowance::for_test(several, None);
            let charmed = w.charm("a rock golem", 0);
            for (i, name) in ["Jaber", "Gonekn", "Vebarn", "Kabn"].iter().enumerate() {
                w.claim(name, 1_000 * (i as i64 + 1));
            }
            assert!(w.is_live_pet(&charmed.instance_id));
            assert_eq!(w.charmed_instances().len(), 1);
            let summoned = if several { KUNARK_SUMMONED_PET_CAP } else { 1 };
            assert_eq!(w.pet_instances().len(), 1 + summoned);
        }
    }

    /// Your own limit line's allowance is your cap, above or below the date's guess. When it stands
    /// is `petcap.rs`'s own test.
    #[test]
    fn a_stated_allowance_is_your_cap() {
        let names = ["Jaber", "Gonekn", "Vebarn", "Kabn", "Zarn"];
        for (several, stated, held) in [(true, 2, 2), (true, 4, 4), (true, 1, 1), (false, 2, 2)] {
            let mut w = WorldModel::new();
            w.allowance = PetAllowance::for_test(several, Some(stated));
            for (i, name) in names.iter().enumerate() {
                w.claim(name, 1_000 * i as i64);
            }
            assert_eq!(w.pet_instances().len(), held, "{several} {stated}");
            // The newest claims are the ones kept.
            let last = w.pet_instances();
            assert!(last.iter().any(|p| p.instance_id.starts_with("zarn#")));
        }
        let mut w = WorldModel::new();
        w.allowance = PetAllowance::for_test(true, Some(2));
        w.reset();
        assert_eq!(w.allowance.stated(), None, "a character rebirth forgets it");
    }

    /// Before launch a pet's action is not written down at all: the one-pet rule never reads it.
    #[test]
    fn before_launch_a_pets_action_writes_nothing() {
        let mut w = WorldModel::new();
        w.claim("Jaber", 0);
        w.note_pet_acted("Jaber", 5_000);
        let at = w.charmed_active("jaber").expect("live");
        assert_eq!(w.insts[at].acted_ts, 0);
    }
}
