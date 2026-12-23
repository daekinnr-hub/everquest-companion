//! Owner observations from named pet-only effects. Public casts alone never prove a target.
use crate::combat::{ally::AllyVia, routing, spellfacts::is_pet_only_spell, state::EngineState};
use crate::event::{Event, Key, Kind};
use eqlog::names::{id_key, is_player_shaped_name, is_summoned_pet_name, spell_canon_key};

fn link(st: &mut EngineState, pet: &str, owner: &str, ts: i64, via: AllyVia, reason: &str) {
    let key = id_key(pet);
    let who = id_key(owner);
    if !is_summoned_pet_name(pet)
        || st.is_player_side(&key)
        || st.pet_names.contains(&key)
        || !is_player_shaped_name(owner)
        || !st.ally_caster_allowed(&who)
        || key == who
        || st.ally.bind_of(&who).is_some()
        || st.charm.ever_charmed(&key)
    {
        return;
    }
    let prior = st.ally.bind_of(&key).cloned();
    if let Some(b) = &prior {
        // Only upgrade timing guesses. Never steal a named, claimed or ambiguous pet.
        if b.via != AllyVia::Summon || b.ambiguous || via == AllyVia::Summon {
            return;
        }
    }
    let since = st.ally.watch.first_seen(&key);
    if prior.as_ref().is_none_or(|p| p.charmer_key != who) {
        st.ally.watch.explained(&who, &key);
        st.ally.end_guesses_past_cap(&who);
    }
    let b = st
        .ally
        .bind_summoned(&key, pet, (who, owner.to_owned()), ts, via);
    let to = routing::ally_pet_source(&b);
    st.rekey_other(&key, &to, reason, since);
    if let Some(old) = prior {
        st.settle_guessed_pet(&old, &to);
    }
    st.log_lazy(ts, "pet", "info", || {
        format!("{pet} linked to {owner} via {reason}")
    });
}

// A unique recent cast plus the matching landing is a guess. A second caster,
// including the local player, vetoes it. Never use a generic group buff as proof.
fn match_cast(st: &mut EngineState, pet: &str, spell: &str, ts: i64, aura: bool) {
    let key = id_key(pet);
    let start = st.ally.watch.first_seen(&key);
    let mut candidates = st
        .ally
        .watch
        .recent_pet_casts
        .iter()
        .filter(|(_, name, at)| {
            name == spell && ts >= *at && ts - *at <= if aura { 30_000 } else { 8_000 }
        });
    let Some((owner, _, at)) = candidates.next() else {
        return;
    };
    if candidates.next().is_some()
        || owner == "you"
        || (aura && (ts - *at < 2_000 || start.is_some_and(|s| s < *at)))
    {
        return;
    }
    let owner = owner.clone();
    st.ally
        .watch
        .recent_pet_casts
        .retain(|(_, n, _)| n != spell);
    link(st, pet, &owner, ts, AllyVia::Summon, spell);
}

pub(super) fn observe(st: &mut EngineState, ev: &Event) {
    let ts = ev.ts();
    let target = ev.str(Key::Target).unwrap_or_default();
    match ev.kind_of() {
        Kind::Zone => st.ally.watch.recent_pet_casts.clear(),
        Kind::Heal => {
            if !is_summoned_pet_name(target) {
                return;
            }
            let Some(owner) = ev.str(Key::Healer) else {
                return;
            };
            let Some(spell) = ev.str(Key::Spell) else {
                return;
            };
            if is_pet_only_spell(spell) || spell_canon_key(spell) == "mend companion" {
                link(st, target, owner, ts, AllyVia::PetSpell, spell);
            }
        }
        Kind::OtherCastBegin
        | Kind::CastBegin
        | Kind::OtherCastFailed
        | Kind::CastFizzle
        | Kind::CastInterrupted => {
            let Some(spell) = ev.str(Key::Spell) else {
                return;
            };
            let caster = ev.str(Key::Caster).unwrap_or("you");
            let name = spell_canon_key(spell);
            if name == "aura of elemental mastery"
                && ev.kind_of() == Kind::OtherCastBegin
                && is_summoned_pet_name(caster)
            {
                match_cast(st, caster, "manifest elements", ts, true);
                return;
            }
            if name != "manifest elements" && !is_pet_only_spell(spell) {
                return;
            }
            let casts = &mut st.ally.watch.recent_pet_casts;
            casts.retain(|(who, n, at)| {
                ts >= *at && ts - *at <= 30_000 && !(n == &name && who.eq_ignore_ascii_case(caster))
            });
            if matches!(ev.kind_of(), Kind::OtherCastBegin | Kind::CastBegin) {
                casts.push((caster.to_string(), name, ts));
            }
        }
        Kind::BuffApply if is_summoned_pet_name(target) => {
            let key = id_key(target);
            if st.ally.bind_of(&key).is_none()
                && !st.is_player_side(&key)
                && !st.pet_names.contains(&key)
            {
                // A pet buffed before a summon cannot have come from that summon.
                st.ally.watch.note_unbound(&key, ts);
            }
            let spells = ev.candidate_names(Key::Candidates);
            if let [spell] = spells.as_slice() {
                if is_pet_only_spell(spell) {
                    match_cast(st, target, &spell_canon_key(spell), ts, false);
                }
            }
        }
        _ => {}
    }
}
