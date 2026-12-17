//! Actor-specific Proc Rates tables, independent of the encounter-wide poison dashboard.
use super::{MemberProcView, PetProcView, PlayerProcLane, ProcLaneView, FINISHING_BLOW};
use crate::combat::procdetect::{LaneSides, SpellProcLane};
use crate::combat::procledger::{MemberProcs, ProcAccum, SPELL_BLADE_STATE};
use crate::jsmap::JsMap;

/// The poison dashboard uses target emotes, which have no actor. Read each player's actual
/// hits and heals before that dashboard suppresses matching spell names. A landing message
/// alone cannot identify a caster. Spell Blade activity is observable only for the log owner.
fn attributed_spells(spells: &JsMap<SpellProcLane>, own: bool) -> Vec<PlayerProcLane> {
    spells
        .iter()
        .filter_map(|(key, l)| {
            // Blood poisons print an unmarked heal on each tick. Only the initial hit is a proc.
            let count_hits = |hits: &LaneSides| match key {
                "blood draw strike" | "blood siphon strike" => hits.damage(),
                _ => hits.damage().max(hits.heal()),
            };
            let count = count_hits(&l.hits);
            if l.click || count == 0 {
                return None;
            }
            Some(PlayerProcLane {
                name: l.name.clone(),
                origin: "spell",
                count,
                spell_blade_count: own
                    .then(|| l.by_state.get(SPELL_BLADE_STATE).map_or(0, count_hits)),
            })
        })
        .collect()
}

fn actor_proc_view(key: &str, actor: &MemberProcs) -> MemberProcView {
    let mut lanes = attributed_spells(&actor.spell_procs, false);
    for (name, origin, count) in [
        ("Slay Undead", "slay", actor.slay),
        (FINISHING_BLOW, "aa", actor.finishing_blow),
    ] {
        if count > 0 {
            lanes.push(PlayerProcLane {
                name: name.to_owned(),
                origin,
                count,
                spell_blade_count: None,
            });
        }
    }
    MemberProcView {
        key: key.to_owned(),
        melee_sec: actor.melee_exposure.seconds().map_or(0., |(all, _)| all),
        lanes,
    }
}

pub(super) fn pets(p: &ProcAccum) -> Vec<PetProcView> {
    p.pets
        .iter()
        .filter_map(|(key, pet)| {
            let actor = actor_proc_view(key, &pet.actor);
            // A pet swinging with no observed procs is a useful result in its own right.
            (actor.melee_sec > 0. || !actor.lanes.is_empty()).then(|| PetProcView {
                name: pet.name.clone(),
                owner_key: pet.owner_key.clone(),
                actor,
            })
        })
        .collect()
}

pub(super) fn group(p: &ProcAccum) -> Vec<MemberProcView> {
    p.group
        .iter()
        .map(|(key, actor)| actor_proc_view(key, actor))
        .filter(|m| !m.lanes.is_empty())
        .collect()
}

pub(super) fn personal(p: &ProcAccum, lanes: &[ProcLaneView]) -> Vec<PlayerProcLane> {
    let mut personal_lanes = attributed_spells(&p.spell_procs, true);
    personal_lanes.extend(
        lanes
            .iter()
            .filter(|l| matches!(l.origin, "slay" | "aa"))
            .map(|l| PlayerProcLane {
                name: l.name.clone(),
                origin: l.origin,
                count: l.count,
                spell_blade_count: None,
            }),
    );
    personal_lanes
}
