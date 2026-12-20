//! The one door that binds a pet as yours: a claim (`<Pet> told you, 'Attacking ... Master.'`, `My
//! leader is <you>.`), a pet-only spell landing on it, or its own name stating you (`<You>`s
//! warder`). Split from `ingest.rs` at the engine's file-size bar (2026-12-13). The name rule binds
//! somebody else's such pet to them as well (`bind_owner_named_pet`).

use crate::combat::routing;
use crate::combat::state::EngineState;
use eqlog::names::{id_key, id_key_ref, is_summoned_pet_name, owner_named_by_pet, warder_owner};
use std::borrow::Cow;

/// The ownership witness shown beside a claim in the reading log.
fn claim_note(via: &str) -> &'static str {
    match via {
        "leader" => " (it named you its leader)",
        "petHeal" => " (your named pet-only heal landed on it)",
        "petBuff" => " (you cast a pet-only spell on it)",
        "name" | "warder" => " (its name identifies you as its owner)",
        "wearoff" => " (your charm wore off this mob)",
        // `tell` — the private, unforgeable route, which needs no explaining.
        _ => "",
    }
}

/// Apply a named ownership witness and identify the creature as summoned or charmed.
pub(crate) fn bind_pet_claim(st: &mut EngineState, name: &str, ts: i64, via: &str) {
    let key = id_key(name);
    // `says` is forgeable: a person saying it is no pet, and binding one retires the real pet.
    if via == "leader" && st.is_player_side(&key) {
        st.log_lazy(ts, "pet", "info", || {
            format!("✕ {name} named you its leader but is a player - not bound")
        });
        return;
    }
    let named_owner = warder_owner(name).or_else(|| owner_named_by_pet(name));
    if named_owner.is_some_and(|owner| {
        !st.player_key
            .as_deref()
            .is_some_and(|player| player.eq_ignore_ascii_case(owner))
    }) {
        return;
    }
    // Anything that names itself yours stops being anybody else's. All three claim routes are
    // first-person and ownership-definitive; an ally bind rests on a broadcast, which is weaker by
    // construction, so this override needs no tie-break.
    // Read before the release, which forgets it.
    let since = st.ally.watch.first_seen(&key);
    let guess = st.ally.release(&key);
    st.ally.watch.clear_own();
    let candidate = st.charm.take_swings(&key);
    let observed_charm = st.charm.claim_is_charmed(&key, ts);
    // A named NPC can answer a pet command when its charm cast was outside log range.
    // An explicitly confirmed NPC charm ends on zone and does not displace a summoned warder.
    let summon_name = is_summoned_pet_name(name) || named_owner.is_some();
    let promote = st.world.pet_instance(name).is_none() && (observed_charm || !summon_name);
    let inst = if promote {
        st.world.charm(name, ts)
    } else {
        st.world.claim(name, ts)
    };
    let (label, id) = (inst.label.clone(), inst.instance_id.clone());
    st.drain_retirements();
    // ITS SWINGS BEFORE THIS LINE MOVE TO ITS ROW (owner, 2026-10-28: Venekn fought Master Yael as
    // "another player" and then said "My leader is Drywrought"). `note_pet` would retract that row,
    // which drops the damage from every fight it fought in; the claim is first-person and names the
    // row, so it moves, as a group mate's pet's does on its leader line (`ally_pet_leader`). A mob a
    // charm broadcast named was retracted then (`ingest_charm`), so a promote finds nothing to move.
    let why = format!("claimed as your pet{}", claim_note(via));
    let summoned = inst.pet_kind == Some(super::world::PetKind::Summoned);
    let mine = routing::pet_source(inst, st.player_key.as_deref());
    // A summoned pet was always a pet. An NPC may have fought as somebody else before it
    // became our charm. Only the swings buffered within the confirmed charm interval belong.
    if summoned {
        st.rekey_other(&key, &mine, &why, since);
        if let Some(guess) = guess {
            st.settle_guessed_pet(&guess, &mine);
        }
    }
    if let Some(swings) = candidate {
        swings.credit(st, &mine);
    }
    st.note_pet(&key);
    // …and it answers the nudge, whichever route produced it: a bound pet needs no coaching, and a
    // claim inside the grace window means the nudge was never drawn at all.
    st.pet_nudge.note_bound();
    let what = if promote { "charm claim" } else { "pet claim" };
    st.log_lazy(ts, if promote { "charm" } else { "pet" }, "info", || {
        format!("⚡ {what} {label} [{id}]{}", claim_note(via))
    });
    retire_excess_pets(st, ts, name);
}

fn retire_excess_pets(st: &mut EngineState, ts: i64, name: &str) {
    // Succession: claiming a new summoned pet retires the previous one inside the world model (from
    // Rulers of Kunark, only those past the cap), and the name index has to follow it out or routing
    // would go on admitting the retired pet's swings as yours. The world model decides; the index
    // and the charm model are told.
    let cap = st.world.allowance.cap();
    let why = if cap > 1 {
        let said = if st.world.allowance.stated().is_some() {
            " (your limit line)"
        } else {
            ""
        };
        Cow::Owned(format!(
            "{cap} pets at most{said}, it was seen least lately"
        ))
    } else {
        Cow::Borrowed("one pet at a time")
    };
    for gone in st.sync_pet_names() {
        st.charm.release(&gone);
        st.log_lazy(ts, "pet", "info", || {
            format!("✕ {gone} retired - {why}; {name} is yours now")
        });
    }
}

/// A pet named after its owner (`Brindle`s warder`, EQLogParser `DamageLineParser.CheckOwner`)
/// just acted: bind it to that owner by its name, before the line is routed, so the line itself is
/// credited. Yours goes through the claim door above; anybody else's becomes an ally pet bind,
/// shown under the owner (Everyone scope, and Group scope when the owner is a group mate). The
/// owner of a warder with 815 lines and 10,708 damage on 2026-12-12 was on no meter before.
pub fn bind_owner_named_pet(st: &mut EngineState, name: &str, ts: i64) {
    // The cheap refusal first: every damage and miss line asks.
    if !name.contains('`') {
        return;
    }
    let Some(owner) = owner_named_by_pet(name) else {
        return;
    };
    let pet_key = id_key_ref(name);
    if st.pet_names.contains(pet_key.as_ref()) || st.ally.bind_of(&pet_key).is_some() {
        return;
    }
    let owner_key = id_key_ref(owner);
    if st.player_key.as_deref() == Some(owner_key.as_ref()) {
        bind_pet_claim(st, name, ts, "name");
        return;
    }
    if !st.ally_caster_allowed(&owner_key) {
        return;
    }
    let bind = st.ally.bind_by_name(&pet_key, name, owner, ts);
    st.log_lazy(ts, "charm", "info", || {
        format!(
            "⚡ {name} is named after {} - crediting its damage to them",
            bind.charmer
        )
    });
}
