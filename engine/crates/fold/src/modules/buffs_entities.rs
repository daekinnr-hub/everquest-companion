//! The buffs model's ENTITY state — a tiny parallel to the combat world model, sharing its rules.
//!
//! Entities, not names; disposition, not identity. A buff binds to the entity a landing message
//! named, and retiring that entity censors every instance bound to its key. A "pet" is simply the
//! entity currently claimed: there are no pet-specific branches in the instance store, and the only
//! pet-shaped knowledge is the slots below. How many summoned pets may stand at once is the meter's
//! own rule (`combat/petcap.rs`).

use crate::combat::petcap::PetAllowance;
use crate::combat::spellfacts::is_pet_summon_spell;
use crate::event::{Event, Key, Kind};
use crate::jsmap::JsMap;
use crate::modules::buffs_shapes::{Disposition, SELF_KEY};
use eqlog::names::{id_key, id_key_ref, spell_canon_key};

/// One summoned pet of yours.
#[derive(serde::Serialize, serde::Deserialize)]
pub struct SummonedPet {
    pub key: String,
    pub display: String,
    /// The summon that made it, when one cast alone can have.
    spell: Option<String>,
    /// Its last sign of life: a claim, a swing or a miss. Where there is no room for all of them, the
    /// least lately seen goes.
    pub acted_ts: i64,
}

/// One live pet of yours in the buffs snapshot: its display name and how it is yours.
#[derive(serde::Serialize)]
pub struct LivePet<'a> {
    pub name: &'a str,
    pub disposition: &'static str,
}

#[derive(Default, serde::Serialize, serde::Deserialize)]
pub struct PetEntities {
    pub charmed_key: Option<String>,
    pub charmed_display: Option<String>,
    /// A charm that just BROKE but whose entity is not yet retired. Charm and uncharm change an
    /// entity's disposition, never its identity: the mob keeps its buffs and is merely
    /// hostile-capable until you re-charm it. Remembering it here is what lets a re-charm of the
    /// same name — with no intervening death or zone of it — reconnect to the same entity.
    pub broken_charm_key: Option<String>,
    pub broken_charm_display: Option<String>,
    /// Your summoned pets, oldest claim first: one before Rulers of Kunark, up to your allowance
    /// from it.
    pub summoned: Vec<SummonedPet>,
    /// How many of them you may hold at the line being folded.
    pub allowance: PetAllowance,
    /// The pet summons you cast since the last new pet's claim, one per spell line.
    summoning: Vec<String>,
    /// The pet's CURRENT hostile fight target (canonical key + display), if cheaply known.
    pub pet_target_key: Option<String>,
    pub pet_target_display: Option<String>,
    /// Display casing for arbitrary bound entities (mobs/players named by a buff message), so the
    /// row's chip reads "Cazic-Thule" and not the lowercased key.
    pub named_entity_display: JsMap<String>,
}

impl PetEntities {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn reset(&mut self) {
        self.clear_for_gap();
        self.named_entity_display.clear();
        self.allowance.forget_stated();
    }

    /// Session-gap / rebirth clear: every live pet binding goes, learned display casing stays.
    pub fn clear_for_gap(&mut self) {
        self.charmed_key = None;
        self.charmed_display = None;
        self.broken_charm_key = None;
        self.broken_charm_display = None;
        self.summoned.clear();
        self.summoning.clear();
        self.pet_target_key = None;
        self.pet_target_display = None;
    }

    /// The summoned pet of this key.
    fn summoned_pet(&self, key: &str) -> Option<&SummonedPet> {
        self.summoned.iter().find(|p| p.key == key)
    }

    pub fn is_summoned(&self, key: &str) -> bool {
        self.summoned_pet(key).is_some()
    }

    /// Your live pets' keys, summoned before charmed.
    pub fn pet_keys(&self) -> impl Iterator<Item = &str> {
        (self.summoned.iter().map(|p| p.key.as_str())).chain(self.charmed_key.as_deref())
    }

    /// Your live pets as the buffs snapshot names them (`pets`), summoned before charmed: whether or
    /// not they carry a buff, so the Buffs overlay's missing reminder has a pet to draw under. A charm
    /// that broke is not one.
    pub fn live_pets(&self) -> Vec<LivePet<'_>> {
        let summoned = (self.summoned.iter()).map(|p| LivePet {
            name: &p.display,
            disposition: "summoned",
        });
        let charmed = (self.charmed_display.as_deref()).map(|name| LivePet {
            name,
            disposition: "charmed",
        });
        summoned.chain(charmed).collect()
    }

    /// A claim on a summoned pet you already hold: it is the same pet, seen now.
    pub fn note_claimed_again(&mut self, key: &str, ts: i64) {
        if let Some(pet) = self.summoned.iter_mut().find(|p| p.key == key) {
            pet.acted_ts = ts;
        }
    }

    /// A swing or a miss of a summoned pet of yours is its sign of life. With one pet there is
    /// nothing to compare, and nearly every line of a fight stops there.
    pub fn note_acted(&mut self, ev: &Event) {
        if self.summoned.len() < 2 || !matches!(ev.kind_of(), Kind::Damage | Kind::Miss) {
            return;
        }
        let attacker = id_key_ref(ev.str(Key::Attacker).unwrap_or_default());
        if let Some(pet) = self.summoned.iter_mut().find(|p| p.key == attacker) {
            pet.acted_ts = ev.ts();
        }
    }

    /// Your own cast-begin line: a pet summon is waiting for the claim of the pet it makes.
    pub fn note_cast(&mut self, spell: &str) {
        if !is_pet_summon_spell(spell) {
            return;
        }
        let key = spell_canon_key(spell);
        if !self.summoning.contains(&key) {
            self.summoning.push(key);
        }
    }

    /// The game refused a summon of yours, so a cast waiting for its pet may never have one.
    pub fn note_summon_refused(&mut self) {
        self.summoning.clear();
    }

    /// Your cast of `spell` fizzled or was interrupted: if it was a pet summon, it made no pet and
    /// waits for no claim. Left waiting, it named the pet another claim made and ended the pet the
    /// same spell made before.
    pub fn note_cast_failed(&mut self, spell: &str) {
        let key = spell_canon_key(spell);
        self.summoning.retain(|s| *s != key);
    }

    /// A claim by a summoned pet you hold is a NEW pet when the one summon waiting for a claim is the
    /// one that made it: a warder is named after its owner, so the re-cast's pet has the old one's
    /// name (the old one went without a line, as any pet the same spell made before does).
    pub fn made_again(&self, key: &str) -> bool {
        match (self.summoning.as_slice(), self.summoned_pet(key)) {
            ([one], Some(pet)) => pet.spell.as_ref() == Some(one),
            _ => false,
        }
    }

    /// A new pet's claim: it joins your summoned pets, made by the one summon cast waiting for a
    /// claim. With several waiting nothing says which made it, and none is named.
    pub fn add_summoned(&mut self, key: String, display: String, ts: i64) {
        let spell = match std::mem::take(&mut self.summoning).as_mut_slice() {
            [one] => Some(std::mem::take(one)),
            _ => None,
        };
        self.summoned.push(SummonedPet {
            key,
            display,
            spell,
            acted_ts: ts,
        });
    }

    /// The summoned pets a new one's claim ends, asked before it joins them.
    ///
    /// The pet the same spell made before: the game keeps one per spell (its refusal, `You already
    /// have an active pet from that spell.`), so it is gone, though no line says so. Without this a
    /// player who runs one pet kept the old one's rows until they ran out (the owner's log,
    /// 2026-12-08 to 11: three re-summons, rows left for up to 84 minutes).
    ///
    /// Then, past your allowance, the ones seen least lately (`combat/world/succession.rs`
    /// `retire_beyond_cap`). An allowance of one ends them all.
    pub fn ended_by_a_claim(&self) -> Vec<String> {
        let again = match self.summoning.as_slice() {
            [one] => Some(one),
            _ => None,
        };
        let (mut ended, mut rest): (Vec<&SummonedPet>, Vec<&SummonedPet>) =
            (self.summoned.iter()).partition(|p| again.is_some() && p.spell.as_ref() == again);
        // A stable sort, so two seen at the same moment go oldest claim first.
        rest.sort_by_key(|p| p.acted_ts);
        let keep = self.allowance.cap().saturating_sub(1);
        rest.truncate(rest.len().saturating_sub(keep));
        ended.append(&mut rest);
        ended.into_iter().map(|p| p.key.clone()).collect()
    }

    /// Current pet identities, for the fade classifier. During a charm-break window the ex-pet is
    /// still the SAME entity, so a buff fading on it is the pet's buff, not a hostile debuff.
    fn charmed_or_broken(&self) -> Option<&str> {
        self.charmed_key
            .as_deref()
            .or(self.broken_charm_key.as_deref())
    }

    /// The pet an unnamed `Your pet's …` line can only mean: your one summoned pet, else the charmed
    /// one, as (key, display). Nothing when several are summoned.
    fn current_pet(&self) -> Option<(&str, Option<&str>)> {
        match self.summoned.as_slice() {
            [] => (self.charmed_key.as_deref()).map(|k| (k, self.charmed_display.as_deref())),
            [pet] => Some((&pet.key, Some(&pet.display))),
            _ => None,
        }
    }

    /// Disposition for a named message target: a live pet, else hostile.
    pub fn disp_for_named_target(&self, target: &str) -> Disposition {
        let k = id_key(target);
        if self.charmed_key.as_deref() == Some(k.as_str()) {
            return Disposition::Charmed;
        }
        if self.is_summoned(&k) {
            return Disposition::Summoned;
        }
        Disposition::Hostile
    }

    /// A fade-target NAME against the current pet identities. A targetless fade is yours; the
    /// literal `pet` form prefers the SUMMONED pet (the class pet is EQ's canonical "pet") and falls
    /// back to the charmed one; with no known pet it is still a pet-form fade and reads summoned.
    fn classify_fade_target(&self, target_name_key: Option<&str>) -> Disposition {
        let Some(key) = target_name_key else {
            return Disposition::Zelf;
        };
        if key == "pet" {
            if !self.summoned.is_empty() {
                return Disposition::Summoned;
            }
            if self.charmed_or_broken().is_some() {
                return Disposition::Charmed;
            }
            return Disposition::Summoned;
        }
        if self.is_summoned(key) {
            return Disposition::Summoned;
        }
        if self.charmed_or_broken() == Some(key) {
            return Disposition::Charmed;
        }
        Disposition::Hostile
    }

    /// Resolve a `buffFade`'s raw target into an entity key + disposition. `holder` is the pet of
    /// yours that holds the faded spell (`BuffInstances::pet_holding`), which is who an unnamed
    /// `Your pet's …` means; with no holder it is the one pet it can mean.
    pub fn fade_target_entity(
        &self,
        raw_target: Option<&str>,
        holder: Option<String>,
    ) -> (String, Disposition) {
        // An EMPTY target is a targetless fade, not a named one.
        let Some(raw) = raw_target.filter(|t| !t.is_empty()) else {
            return (SELF_KEY.to_string(), Disposition::Zelf);
        };
        if raw == "pet" {
            // Possessive `Your pet's …` — resolve against your own pets.
            let disp = self.classify_fade_target(Some("pet"));
            let key = holder
                .or_else(|| self.current_pet().map(|(key, _)| key.to_string()))
                .unwrap_or_else(|| "pet".to_string());
            return (key, disp);
        }
        let name_key = id_key(raw);
        let disp = self.classify_fade_target(Some(&name_key));
        (name_key, disp)
    }

    /// The expiry target display for a fade: targetless is self; the possessive `pet` form is the
    /// current pet's display name; a named mob is its raw name, because the fade line keeps casing.
    pub fn buff_fade_target_display(&self, raw_target: Option<&str>, entity_key: &str) -> String {
        let Some(raw) = raw_target.filter(|t| !t.is_empty()) else {
            return SELF_KEY.to_string();
        };
        if raw == "pet" {
            return self
                .named_entity_display
                .get(entity_key)
                .cloned()
                .or_else(|| self.current_pet()?.1.map(str::to_string))
                .unwrap_or_else(|| "pet".to_string());
        }
        raw.to_string()
    }

    /// Map an entity key to an expiry target: self, or the entity's display name.
    pub fn target_display_for(&self, entity_key: &str) -> String {
        if entity_key == SELF_KEY {
            return SELF_KEY.to_string();
        }
        self.named_entity_display
            .get(entity_key)
            .cloned()
            .unwrap_or_else(|| entity_key.to_string())
    }

    /// Best display name for an entity key (a pet, the inferred target, a named mob, else the key).
    pub fn entity_display_for(&self, entity_key: &str) -> Option<String> {
        if let Some(pet) = self.summoned_pet(entity_key) {
            return Some(pet.display.clone());
        }
        if self.charmed_key.as_deref() == Some(entity_key) {
            return self.charmed_display.clone();
        }
        if self.pet_target_key.as_deref() == Some(entity_key) {
            return self.pet_target_display.clone();
        }
        if entity_key == "unknown-hostile" || entity_key == "pet" {
            return None;
        }
        Some(
            self.named_entity_display
                .get(entity_key)
                .cloned()
                .unwrap_or_else(|| entity_key.to_string()),
        )
    }

    /// Clear the entity from pet state if it was a pet (charmed / broken-charm / summoned).
    pub fn retire_slots(&mut self, entity_key: &str) {
        if self.charmed_key.as_deref() == Some(entity_key) {
            self.charmed_key = None;
            self.charmed_display = None;
        }
        if self.broken_charm_key.as_deref() == Some(entity_key) {
            self.broken_charm_key = None;
            self.broken_charm_display = None;
        }
        self.summoned.retain(|p| p.key != entity_key);
    }

    /// Zone: the charmed pet is left behind, and so is a broken-charm entity — its actives were
    /// already censored by the instance store, so dropping it here makes a later charm of that name
    /// a fresh entity. The inferred fight target goes unconditionally.
    pub fn clear_on_zone(&mut self) -> bool {
        let mut changed = false;
        if self.charmed_key.is_some() {
            self.charmed_key = None;
            self.charmed_display = None;
            changed = true;
        }
        if self.broken_charm_key.is_some() {
            self.broken_charm_key = None;
            self.broken_charm_display = None;
            changed = true;
        }
        self.pet_target_key = None;
        self.pet_target_display = None;
        changed
    }
}
