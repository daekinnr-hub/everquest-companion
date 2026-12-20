//! `buffs.rs` across your pet's identity: a charm, a claim, a charm broken and a death, each
//! rebinding or retiring the entity slots (`buffs_entities.rs`) and the instances held against
//! them. A child module of `buffs`, for its fields.

use super::{BuffsCore, BuffsModule};
use crate::event::{Event, Key};
use eqlog::names::id_key;

impl BuffsModule {
    /// Disposition, not identity: re-charming the same name after a charm break — with no
    /// intervening death or zone of that name — is the SAME entity. Its buffs are still active on it
    /// and it must not trigger single-pet succession against itself.
    pub(super) fn on_charm(&mut self, ev: &Event) {
        let mob = ev.str(Key::Mob).unwrap_or_default().to_string();
        let new_key = id_key(&mob);
        let same_as_broken = self.pets.broken_charm_key.as_deref() == Some(new_key.as_str());
        let same_as_charmed = self.pets.charmed_key.as_deref() == Some(new_key.as_str());
        if !same_as_broken && !same_as_charmed {
            // One charm at a time: charming a DIFFERENT entity retires the prior one, including a
            // broken-charm entity never re-charmed — that one really is left behind. A summoned pet
            // goes with it only while you are allowed one pet in all.
            self.retire_charmed();
            if self.one_pet() {
                self.retire_succeeded();
            }
            self.pets.pet_target_key = None;
            self.pets.pet_target_display = None;
        }
        // Re-bind the charmed entity. If this reconnects a broken charm, its buff instances were
        // never censored and remain active on it.
        self.pets.charmed_key = Some(new_key);
        self.pets.charmed_display = Some(mob);
        self.pets.broken_charm_key = None;
        self.pets.broken_charm_display = None;
    }

    pub(super) fn on_pet_claim(&mut self, ev: &Event) {
        let name = ev.str(Key::Name).unwrap_or_default().to_string();
        let key = id_key(&name);
        // A pet you hold answering again is the same pet, unless the summon that made it was cast
        // again: then it is the new one, the old one's buffs go with the old one (the succession
        // below retires it by its spell) and the cast is answered.
        if self.pets.is_summoned(&key) && !self.pets.made_again(&key) {
            self.pets.note_claimed_again(&key, ev.ts());
            return;
        }
        let charmed = [
            self.pets.charmed_key.as_deref(),
            self.pets.broken_charm_key.as_deref(),
        ];
        if charmed.contains(&Some(key.as_str())) {
            return;
        }
        // Succession, by the meter's own rule (`combat/world/succession.rs`): before Rulers of
        // Kunark a DIFFERENT pet's claim is the only word that the prior one went, a broken-charm
        // entity never re-charmed included. From it a claim says nothing about the pets beside it
        // until you would hold more than your allowance, and nothing about a charm.
        self.retire_succeeded();
        if self.one_pet() {
            self.retire_charmed();
        }
        self.pets.add_summoned(key, name, ev.ts());
    }

    /// You are allowed one pet in all at the line being folded.
    fn one_pet(&self) -> bool {
        self.pets.allowance.cap() <= 1
    }

    /// Retire the charmed entity and the one whose charm broke.
    fn retire_charmed(&mut self) {
        for slot in [
            self.pets.charmed_key.clone(),
            self.pets.broken_charm_key.clone(),
        ]
        .into_iter()
        .flatten()
        {
            self.inst.retire_entity(&slot, &mut self.pets);
        }
    }

    /// Retire the summoned pets a new one ends.
    fn retire_succeeded(&mut self) {
        for key in self.pets.ended_by_a_claim() {
            self.inst.retire_entity(&key, &mut self.pets);
        }
    }

    /// A charm break is a disposition change, not a retirement. The mob keeps its identity and every
    /// buff instance; it is simply hostile-capable until you re-charm it. The broken-charm slot is
    /// what lets a re-charm of the SAME name reconnect with buffs intact, and a death or zone of
    /// that name in the meantime retires it through the existing paths.
    pub(super) fn on_uncharm(&mut self, ev: &Event) {
        let mob = id_key(ev.str(Key::Mob).unwrap_or_default());
        if self.pets.charmed_key.as_deref() == Some(mob.as_str()) {
            self.pets.broken_charm_key = self.pets.charmed_key.take();
            self.pets.broken_charm_display = self.pets.charmed_display.take();
        }
    }

    /// A death is two questions with different answers.
    ///
    /// "Did something of that name just die?" — the debuff censor runs unconditionally, on the dead
    /// name and never on the killer. The killer is a name too, and it can be the same name: a
    /// charmed pet killing its twin prints `X has been slain by X!`.
    ///
    /// "Is the ENTITY behind that name retired?" — about identity, and the only place the pet
    /// bindings get a vote. Letting that question swallow the first is how a death naming the
    /// charmed pet used to leave even the slow on the corpse standing.
    pub(super) fn on_death(&mut self, ev: &Event, core: &mut BuffsCore) {
        let name = ev.str(Key::Name).unwrap_or_default();
        let key = id_key(name);
        self.inst
            .on_entity_death(&key, ev.ts(), &mut core.stats, &self.pets);
        if self.death_retires_entity(ev, &key) {
            self.inst.retire_entity(&key, &mut self.pets);
        }
        if self.pets.pet_target_key.as_deref() == Some(key.as_str()) {
            self.pets.pet_target_key = None;
            self.pets.pet_target_display = None;
        }
    }

    /// Whether this death retires the ENTITY — its identity and every buff on it — not just its
    /// debuffs. A death line naming the LIVE charmed pet is ambiguous between the pet and a twin of
    /// its name, so it never retires; the branch is written out rather than folded away so the rule
    /// stays visible.
    fn death_retires_entity(&self, ev: &Event, key: &str) -> bool {
        let killer_is_you =
            ev.bool(Key::BySelf) || id_key(ev.str(Key::Killer).unwrap_or_default()) == "you";
        if self.pets.is_summoned(key) {
            return !killer_is_you;
        }
        if self.pets.charmed_key.as_deref() == Some(key) {
            return false;
        }
        // A death naming the broken-charm entity genuinely retires it, so the next charm of that
        // name binds a fresh entity. The twin ambiguity that protects a LIVE charmed pet does not
        // apply once the charm has broken.
        self.pets.broken_charm_key.as_deref() == Some(key)
    }
}
