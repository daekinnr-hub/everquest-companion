//! The quest log's steps: which step a line answers, chains, a new step, what a step gathered since
//! its line, and one quest served. Split out of `gaps_quest_log.rs` for the factoring bar
//! (2026-12-06).

use super::*;

impl QuestLogs {
    /// The step a line after the newest one belongs to: the newest, or the step that chained it.
    pub(super) fn answer_step(&mut self, ts: i64, ms: i64) -> Option<&mut Step> {
        let (key, i) = self.last.clone()?;
        let s = self
            .quests
            .get(&key)?
            .steps
            .get(i)
            .filter(|s| ts - s.ts <= ms)?;
        let (key, i) = s.from.clone().unwrap_or((key, i));
        self.quests.get_mut(&key)?.steps.get_mut(i)
    }

    /// The newest step, when it is within `ms` of `ts`.
    pub(super) fn last_step(&mut self, ts: i64, ms: i64) -> Option<&mut Step> {
        let (key, i) = self.last.clone()?;
        let s = self.quests.get_mut(&key)?.steps.get_mut(i)?;
        (ts - s.ts <= ms).then_some(s)
    }

    /// A task assigned in the second after another quest's step is that quest's next, given by that
    /// step (Something Fishy's hand-in to Nikko Canti assigns Alchemical Solution): that step.
    pub(super) fn chain_of(&mut self, name: &str, key: &str, ts: i64) -> Option<(String, usize)> {
        let from = self.last.clone().filter(|(k, _)| k != key)?;
        self.last_step(ts, AFTER_MS)?.next = Some(name.to_string());
        Some(from)
    }

    pub(super) fn step(
        &mut self,
        name: &str,
        kind: &'static str,
        ts: i64,
        zone: Option<&str>,
        at: &str,
    ) {
        let key = quest_key(name);
        let chained = if kind == "assigned" {
            self.chain_of(name, &key, ts)
        } else {
            None
        };
        let from_name = chained
            .as_ref()
            .and_then(|(k, _)| self.quests.get(k))
            .map(|q| q.name.clone());
        let quest = self.quests.entry(key.clone()).or_insert_with(|| Quest {
            name: name.to_string(),
            ..Quest::default()
        });
        if kind == "assigned" && !quest.steps.is_empty() {
            quest.reruns += 1;
        }
        let same_second = quest.steps.last().is_some_and(|s| s.ts / 1000 == ts / 1000);
        if same_second && quest.reruns == 0 {
            if let Some(s) = quest.steps.last_mut() {
                s.lines += 1;
            }
        }
        if quest.reruns > 0 || same_second || quest.steps.len() >= STEP_CAP {
            return;
        }
        let since = quest.steps.last().map_or(i64::MIN, |s| s.ts);
        let base = Step {
            at: at.to_string(),
            ts,
            kind,
            zone: zone.map(str::to_string),
            lines: 1,
            ..Step::default()
        };
        let step = match chained {
            // The talk, the hand-in and the reward are the chaining step's (`answer_step`).
            Some(from) => {
                quest.chained_from = from_name;
                Step {
                    from: Some(from),
                    ..base
                }
            }
            None => self.gathered(since, base),
        };
        let Some(quest) = self.quests.get_mut(&key) else {
            return;
        };
        quest.steps.push(step);
        self.last = Some((key, quest.steps.len() - 1));
        self.offers.clear();
        self.gives.clear();
    }

    /// What the buffers hold for a step after `since`: the open trade's offers to one NPC, the items
    /// given, the NPC (the trade's, else the one that just spoke) and the lines heard.
    pub(super) fn gathered(&self, since: i64, base: Step) -> Step {
        let offers: Vec<&(i64, String, String)> =
            self.offers.iter().filter(|(t, _, _)| *t > since).collect();
        let took = offers.last().map(|(_, _, n)| n.clone());
        let (offered_ms, offered) = offers
            .iter()
            .filter(|(_, _, n)| Some(n) == took.as_ref())
            .map(|(t, item, _)| (*t, item.clone()))
            .unzip();
        let (given_ms, given) = self
            .gives
            .iter()
            .filter(|(t, _)| *t > since)
            .cloned()
            .unzip();
        let npc = took.or_else(|| {
            let spoke = self
                .heard
                .iter()
                .rev()
                .find(|(t, who, _)| who.is_some() && base.ts - t <= SPOKE_MS);
            spoke.and_then(|(_, who, _)| who.clone())
        });
        let heard = self
            .heard
            .iter()
            .filter(|(t, _, _)| *t > since)
            .cloned()
            .collect();
        let others = self
            .others
            .iter()
            .filter(|(t, _)| *t > since)
            .cloned()
            .collect();
        Step {
            npc,
            offered,
            offered_ms,
            given,
            given_ms,
            heard,
            others,
            ..base
        }
    }

    /// A Quest row's `quest`: the giver, the zone, the steps with their talk, the NPCs met, re-runs.
    pub fn served(&self, key: &str) -> Option<Value> {
        let q = self.quests.get(key)?;
        let steps: Vec<StepOut> = q
            .steps
            .iter()
            .map(|s| StepOut {
                step: s,
                talk: talk_of(s),
            })
            .collect();
        let assigned = q
            .steps
            .first()
            .filter(|s| s.kind == "assigned" && s.from.is_none());
        let giver = assigned.and_then(|s| s.npc.as_deref());
        let mut npcs: Vec<&str> = Vec::new();
        for n in q.steps.iter().filter_map(|s| s.npc.as_deref()) {
            if !npcs.contains(&n) {
                npcs.push(n);
            }
        }
        // Where the task was assigned: a quest first seen mid-way, or chained, has no start of its own.
        let zone = assigned.and_then(|s| s.zone.as_deref());
        let mut v = json!({ "giver": giver, "zone": zone, "npcs": npcs, "steps": steps, "reruns": q.reruns });
        if let Some(from) = &q.chained_from {
            v["chainedFrom"] = json!(from);
        }
        Some(v)
    }
}
