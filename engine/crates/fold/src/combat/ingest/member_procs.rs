//! Proc observations from named group members. A meter row can include a bystander's attacks
//! made before joining, so we check membership at the line and never reconstruct procs from it.
//! Only the local player's log is available. Other players' casts can be out of range, and their
//! inventory, invocation state and casterless poison emotes cannot be used as evidence.

use super::fold_both;
use crate::combat::aggregate::DamageEvent;
use crate::combat::procdetect::{
    castless_kind, is_castless_heal, proc_eligible_damage, CastVerdict, HealProcInput, ProcSide,
    SpellOrigin, SpellProcFold,
};
use crate::combat::procledger::MemberProcs;
use crate::combat::procviews::FINISHING_BLOW;
use crate::combat::routing::HealLine;
use crate::combat::state::EngineState;
use eqlog::names::id_key_ref;
use std::collections::HashSet;

fn both(st: &mut EngineState, key: &str, ts: i64, fold: impl Fn(&mut MemberProcs)) {
    fold_both(st, ts, |agg, _| {
        fold(agg.procs.group.get_or_insert_with(key, Default::default));
    });
}

fn zone_swings(st: &EngineState, key: &str) -> i64 {
    st.zone_agg.procs.group.get(key).map_or(0, |m| m.swings)
}

pub(super) fn resisted(st: &mut EngineState, caster: &str, spell: &str, ts: i64) {
    let key = id_key_ref(caster);
    let swings = zone_swings(st, &key);
    if let Some(casts) = st.member_casts.get_mut(&key) {
        casts.resisted(spell, ts, swings);
    }
}

pub(super) fn miss(st: &mut EngineState, attacker: &str, ts: i64, verb: Option<&str>) {
    let key = id_key_ref(attacker);
    if st.proc_member(&key) {
        both(st, &key, ts, |m| m.add_swing(ts, verb));
    }
}

/// Called only for landed OutMember damage. Resolve a cast once before updating either scope.
pub(super) fn damage(st: &mut EngineState, ev: &DamageEvent<'_>) {
    let key = id_key_ref(ev.attacker);
    if !st.proc_member(&key) {
        return;
    }
    if matches!(ev.category.as_ref(), "melee" | "slay") {
        both(st, &key, ev.ts, |m| {
            m.add_swing(ev.ts, ev.verb);
            m.slay += i64::from(ev.category == "slay");
            m.finishing_blow += i64::from(ev.modifiers.contains(&FINISHING_BLOW));
        });
        return;
    }
    if !proc_eligible_damage(ev.dtype, &ev.skill) {
        return;
    }
    let swings = zone_swings(st, &key);
    if st
        .member_casts
        .get_mut(&key)
        .is_some_and(|casts| casts.origin_at_swing(&ev.skill, ev.ts, swings) == CastVerdict::Cast)
    {
        return;
    }
    let effect = SpellProcFold {
        spell: &ev.skill,
        ts: ev.ts,
        target: ev.target,
        side: ProcSide::Damage,
        amount: Some(ev.amount),
        active: &HashSet::new(),
        click: false,
    };
    both(st, &key, ev.ts, |m| m.add_spell_proc(&effect));
}

/// Damage and healing share one cast claim per actor. Only your own heal can be attributed to
/// your Quick Buff, an item you hold, or the invocation you have active.
pub(super) fn heal(st: &mut EngineState, ev: &HealLine<'_>, over_time: bool) {
    let (Some(spell), Some(healer)) = (ev.spell, ev.healer) else {
        return;
    };
    let key = id_key_ref(healer);
    let mine = key == "you";
    let recent = if mine {
        &mut st.recent_casts
    } else if st.proc_member(&key) {
        st.member_casts.get_or_insert_with(&key, Default::default)
    } else {
        return;
    };
    let input = HealProcInput {
        spell,
        ts: ev.ts,
        over_time,
        quick_buff_ts: if mine { st.quick_buff_ts } else { 0 },
    };
    if !is_castless_heal(recent, &input) {
        return;
    }
    let click =
        mine && castless_kind(CastVerdict::Proc, spell, &st.held_clickies) == SpellOrigin::Click;
    let empty = HashSet::new();
    fold_both(st, ev.ts, |agg, active| {
        let effect = SpellProcFold {
            spell,
            ts: ev.ts,
            target: ev.target,
            side: ProcSide::Heal,
            amount: Some(ev.amount),
            active: if mine { active } else { &empty },
            click,
        };
        if mine {
            agg.procs.add_spell_proc(&effect);
        } else {
            agg.procs
                .group
                .get_or_insert_with(&key, Default::default)
                .add_spell_proc(&effect);
        }
    });
}
