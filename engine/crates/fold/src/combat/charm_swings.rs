//! A caster-less charm broadcast can precede an ownership-specific line by a whole fight.
//! Keep only aggregate rows for swings against an engaged enemy during that candidate's lifetime.
//! They enter the visible meter only if the pet confirms its owner or the matching own charm fades.

use super::aggregate::{new_source, Agg, SourceKind, SourceRef, SourceStat};
use super::rekey::merge_source;
use super::state::EngineState;
use eqlog::names::id_key_ref;
use std::collections::BTreeMap;

#[derive(Clone, Debug, Default, serde::Serialize, serde::Deserialize)]
pub(super) struct PendingSwings(BTreeMap<String, SourceStat>);

/// A hostile same-name twin makes the pending attribution unreadable. Discard the interval
/// rather than awarding it when a later command names one of the twins.
pub(super) fn candidate_row<'a>(
    st: &'a mut EngineState,
    attacker: &str,
    target: &str,
    ts: i64,
) -> Option<&'a mut SourceStat> {
    if st.charm.idle() {
        return None;
    }
    let actor = id_key_ref(attacker);
    let target = id_key_ref(target);
    if actor == "you" && st.charm.is_provisional(&target) {
        st.charm.release(&target);
        return None;
    }
    if !st.charm.is_provisional(&actor) {
        return None;
    }
    if actor == target || st.ally_friendly(&target) || st.ally.bind_of(&actor).is_some() {
        st.charm.release(&actor);
        return None;
    }
    if st.pet_names.contains(actor.as_ref())
        || !st.fresh_encounter_id(ts)
        || !st.is_engaged_hostile(&target)
    {
        return None;
    }
    let fight = st.current.as_ref()?;
    let pending = st.charm.pending_swings(&actor)?;
    let row = pending
        .0
        .entry(fight.id.clone())
        .or_insert_with(|| new_source(attacker, SourceKind::Pet));
    row.clock.stamp(ts, st.seq);
    Some(row)
}

impl PendingSwings {
    pub(super) fn credit(self, st: &mut EngineState, source: &SourceRef) {
        for (id, row) in self.0 {
            let fight = st
                .current
                .iter_mut()
                .chain(&mut st.history)
                .find(|e| e.id == id);
            if let Some(fight) = fight {
                Self::add(&mut fight.agg, source, row.clone());
                fight.summary = None;
            }
            Self::add(&mut st.zone_agg, source, row);
        }
    }

    fn add(agg: &mut Agg, source: &SourceRef, row: SourceStat) {
        agg.self_clock.merge(row.clock.clone());
        let existing = agg
            .out
            .get_or_insert_with(&source.id, || new_source(&source.name, source.kind));
        merge_source(existing, row);
    }
}
