//! Separate proc clocks for members and their pets. Test ownership and membership on each
//! line, before the meter can combine damage from different owners or membership intervals.

use super::fold_both;
use crate::combat::aggregate::DamageEvent;
use crate::combat::procdetect::{
    castless_kind, is_castless_heal, proc_eligible_damage, CastVerdict, HealProcInput, ProcSide,
    SpellOrigin, SpellProcFold,
};
use crate::combat::procledger::{MemberProcs, PetProcs, ProcAccum};
use crate::combat::procviews::FINISHING_BLOW;
use crate::combat::routing::{Attribution, HealLine};
use crate::combat::state::EngineState;
use eqlog::names::{id_key_ref, warder_owner};
use std::borrow::Cow;
use std::collections::HashSet;

struct Actor<'a> {
    key: Cow<'a, str>,
    pet: Option<(String, &'a str)>,
}

impl<'a> Actor<'a> {
    /// A warder can cast before its first swing establishes the normal meter binding.
    fn identify(st: &EngineState, name: &'a str) -> Option<Self> {
        let key = id_key_ref(name);
        if st.proc_member(&key) {
            return Some(Self { key, pet: None });
        }
        let owner = if st.pet_names.contains(key.as_ref()) {
            if st.world.ambiguous_charm(&key, false) {
                return None;
            }
            "you"
        } else if let Some(bind) = st.ally.creditable(&key) {
            st.proc_member(&bind.charmer_key)
                .then_some(bind.charmer_key.as_str())?
        } else {
            let owner = warder_owner(&key)?;
            if st.ally.bind_of(&key).is_some() {
                return None; // an ambiguous bind must stay ambiguous
            }
            if Some(owner) == st.player_key.as_deref() {
                "you"
            } else {
                st.proc_member(owner).then_some(owner)?
            }
        };
        Some(Self {
            key: Cow::Owned(format!("{owner}:{key}")),
            pet: Some((owner.to_owned(), name)),
        })
    }

    fn outgoing(st: &EngineState, name: &'a str, target: &str, at: &Attribution) -> Option<Self> {
        match at {
            Attribution::OutMember
            | Attribution::OutPet {
                ambiguous: false, ..
            } => {}
            // Ally pets take the aggregate-only routing path. Require its live bind and
            // never credit a spell damaging its own caster.
            Attribution::Ignore
                if !st.ally.idle()
                    && st.ally.creditable(&id_key_ref(name)).is_some()
                    && id_key_ref(name) != id_key_ref(target) => {}
            _ => return None,
        }
        Self::identify(st, name)
    }

    fn ledger<'b>(&self, acc: &'b mut ProcAccum) -> &'b mut MemberProcs {
        if let Some((owner, name)) = &self.pet {
            return &mut acc
                .pets
                .get_or_insert_with(&self.key, || PetProcs {
                    owner_key: owner.clone(),
                    name: (*name).to_owned(),
                    actor: MemberProcs::default(),
                })
                .actor;
        }
        acc.group.get_or_insert_with(&self.key, Default::default)
    }

    fn both(&self, st: &mut EngineState, ts: i64, fold: impl Fn(&mut MemberProcs)) {
        fold_both(st, ts, |agg, _| fold(self.ledger(&mut agg.procs)));
    }

    fn zone_swings(&self, st: &EngineState) -> i64 {
        let acc = &st.zone_agg.procs;
        if self.pet.is_some() {
            acc.pets.get(&self.key).map_or(0, |p| p.actor.swings)
        } else {
            acc.group.get(&self.key).map_or(0, |m| m.swings)
        }
    }
}

pub(super) fn cast(st: &mut EngineState, caster: &str, spell: &str, ts: i64) {
    if let Some(actor) = Actor::identify(st, caster) {
        st.member_casts
            .get_or_insert_with(&actor.key, Default::default)
            .note(spell, ts);
    }
}

pub(super) fn end_pet(st: &mut EngineState, name: &str) {
    let Some(actor) = Actor::identify(st, name).filter(|a| a.pet.is_some()) else {
        return;
    };
    st.member_casts.remove(&actor.key);
    if let Some(p) = st.zone_agg.procs.pets.get_mut(&actor.key) {
        p.actor.end_interval();
    }
    if let Some(p) = st
        .current
        .as_mut()
        .and_then(|e| e.agg.procs.pets.get_mut(&actor.key))
    {
        p.actor.end_interval();
    }
}

pub(super) fn resisted(st: &mut EngineState, caster: &str, spell: &str, ts: i64) {
    let Some(actor) = Actor::identify(st, caster) else {
        return;
    };
    let swings = actor.zone_swings(st);
    if let Some(casts) = st.member_casts.get_mut(&actor.key) {
        casts.resisted(spell, ts, swings);
    }
}

pub(super) fn miss(st: &mut EngineState, ev: &super::MissLine<'_>, at: &Attribution) {
    if let Some(actor) = Actor::outgoing(st, ev.attacker, ev.target, at) {
        actor.both(st, ev.ts, |m| m.add_swing(ev.ts, ev.verb));
    }
}

/// Resolve a cast once before updating either scope.
pub(super) fn damage(st: &mut EngineState, ev: &DamageEvent<'_>, at: &Attribution) {
    let Some(actor) = Actor::outgoing(st, ev.attacker, ev.target, at) else {
        return;
    };
    if matches!(ev.category.as_ref(), "melee" | "slay") {
        actor.both(st, ev.ts, |m| {
            m.add_swing(ev.ts, ev.verb);
            m.slay += i64::from(ev.category == "slay");
            m.finishing_blow += i64::from(ev.modifiers.contains(&FINISHING_BLOW));
        });
        return;
    }
    if !proc_eligible_damage(ev.dtype, &ev.skill) {
        return;
    }
    let swings = actor.zone_swings(st);
    if st
        .member_casts
        .get_mut(&actor.key)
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
    actor.both(st, ev.ts, |m| m.add_spell_proc(&effect));
}

/// Damage and healing share one cast claim per actor. Only your own heal can be attributed to
/// your Quick Buff, an item you hold, or the invocation you have active.
pub(super) fn heal(st: &mut EngineState, ev: &HealLine<'_>, over_time: bool) {
    let (Some(spell), Some(healer)) = (ev.spell, ev.healer) else {
        return;
    };
    let mine = id_key_ref(healer) == "you";
    let actor = if mine {
        None
    } else {
        Actor::identify(st, healer)
    };
    let recent = if let Some(a) = &actor {
        st.member_casts.get_or_insert_with(&a.key, Default::default)
    } else if mine {
        &mut st.recent_casts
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
        if let Some(a) = &actor {
            a.ledger(&mut agg.procs).add_spell_proc(&effect);
        } else {
            agg.procs.add_spell_proc(&effect);
        }
    });
}
