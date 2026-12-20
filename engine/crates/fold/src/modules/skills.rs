//! Skill levels: one row per skill the log has seen go up, at the newest level it stated, with
//! the raises of the current session (since the newest offline gap).
//!
//! Two measured traps. The game can repeat the level it already stated (a capped skill printed
//! the same line 37 times in 7 minutes), so a line is a raise only when the level differs. And a
//! level can go down between lines, so the level kept is the newest stated, never the maximum.
//!
//! `best` is the maximum this module ever saw stated (owner, 2026-12-12: "it should just keep the
//! largest and never re-read to figure it out"), kept beside `value` as lines come in. The Best in
//! slot planner reads it for Dual Wield, Double Attack, Triple Attack and the weapon skills. State
//! saved before the field existed reads `best` as 0 and is published as the larger of `value` and
//! `first_value`, the most it can still tell; nothing is re-read for it.

use crate::event::{Event, Key, Kind};
use crate::EqModule;
use serde::Serialize;
use serde_json::{json, Value};

/// One skill, as the client spells it.
#[derive(Debug, Clone, PartialEq, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillRow {
    pub skill: String,
    pub value: i64,
    /// The largest level stated for the skill; 0 in state saved before it existed (see the header).
    #[serde(default)]
    pub best: i64,
    pub last_ts: i64,
    pub session_ups: i64,
    /// This session's first raise; absent when the session has none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub session_first_ts: Option<i64>,
    /// This log's first line for the skill: only a join with an older log can tell it repeated.
    pub first_value: i64,
    pub first_ts: i64,
}

#[derive(Default, serde::Serialize, serde::Deserialize)]
pub struct SkillsModule {
    /// In the order the log first raised them.
    rows: Vec<SkillRow>,
    seq: i64,
    announce: crate::announce::Announce,
}

impl SkillsModule {
    pub fn new() -> Self {
        Self::default()
    }

    /// File a skill-up line. False when it repeats the stored level, which changes nothing.
    fn raised(&mut self, skill: &str, value: i64, ts: i64) -> bool {
        let Some(row) = self.rows.iter_mut().find(|r| r.skill == skill) else {
            self.rows.push(SkillRow {
                skill: skill.to_string(),
                value,
                best: value,
                last_ts: ts,
                session_ups: 1,
                session_first_ts: Some(ts),
                first_value: value,
                first_ts: ts,
            });
            return true;
        };
        row.best = row.best.max(row.value).max(row.first_value).max(value);
        if row.value == value {
            return false;
        }
        row.value = value;
        row.last_ts = ts;
        row.session_ups += 1;
        row.session_first_ts.get_or_insert(ts);
        true
    }

    /// Zero the session columns. True when any row had some.
    fn end_session(&mut self) -> bool {
        let mut changed = false;
        for row in &mut self.rows {
            if row.session_ups != 0 || row.session_first_ts.is_some() {
                row.session_ups = 0;
                row.session_first_ts = None;
                changed = true;
            }
        }
        changed
    }
}

/// The rows as published: a `best` from state saved before the field existed is lifted to what the
/// row itself still shows (its newest and its first level).
fn published(rows: &[SkillRow]) -> Vec<SkillRow> {
    rows.iter()
        .map(|r| SkillRow {
            best: r.best.max(r.value).max(r.first_value),
            ..r.clone()
        })
        .collect()
}

impl EqModule for SkillsModule {
    crate::persist_state!(keep: [], shared: []);

    fn id(&self) -> &'static str {
        "skills"
    }

    fn reset(&mut self) {
        self.rows.clear();
        self.seq = 0;
        self.announce.reset();
    }

    fn on_event(&mut self, ev: &Event, _live: bool) {
        self.seq = ev.seq();
        let changed = match ev.kind_of() {
            Kind::Epoch => {
                let had = !self.rows.is_empty();
                self.rows.clear();
                had
            }
            Kind::OfflineGap => self.end_session(),
            Kind::SkillUp => match (ev.str(Key::Skill), ev.int(Key::Value)) {
                (Some(skill), Some(value)) => self.raised(skill, value, ev.ts()),
                _ => false,
            },
            _ => false,
        };
        if changed {
            self.announce.changed(self.seq);
        }
    }

    /// Moves only on a raise, a session end that zeroed something, or an epoch that emptied rows.
    fn published_seq(&self) -> Option<i64> {
        Some(self.announce.cursor())
    }

    fn snapshot(&self) -> Value {
        json!({ "seq": self.seq, "state": { "rows": published(&self.rows) } })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn event(v: Value) -> Event<'static> {
        Event::from_json(&v.to_string()).expect("a JSON event")
    }

    fn up(ts: i64, skill: &str, value: i64) -> Event<'static> {
        event(json!({ "kind": "skillUp", "seq": ts, "ts": ts, "skill": skill, "value": value }))
    }

    fn bare(kind: &str, ts: i64) -> Event<'static> {
        event(json!({ "kind": kind, "seq": ts, "ts": ts }))
    }

    fn fold(events: &[Event<'static>]) -> SkillsModule {
        let mut m = SkillsModule::new();
        for ev in events {
            m.on_event(ev, false);
        }
        m
    }

    fn rows(m: &SkillsModule) -> Value {
        m.snapshot()["state"]["rows"].clone()
    }

    #[test]
    fn a_first_skill_up_files_the_skill_at_its_level() {
        let m = fold(&[up(10, "Fishing", 127)]);
        assert_eq!(
            rows(&m),
            json!([{ "skill": "Fishing", "value": 127, "best": 127, "lastTs": 10,
                     "sessionUps": 1, "sessionFirstTs": 10, "firstValue": 127, "firstTs": 10 }])
        );
        assert_eq!(m.snapshot()["seq"], json!(10));
    }

    #[test]
    fn a_second_raise_keeps_the_first_session_stamp() {
        let m = fold(&[
            up(10, "Fishing", 127),
            up(20, "Baking", 4),
            up(30, "Fishing", 128),
        ]);
        assert_eq!(
            rows(&m),
            json!([
                { "skill": "Fishing", "value": 128, "best": 128, "lastTs": 30,
                  "sessionUps": 2, "sessionFirstTs": 10, "firstValue": 127, "firstTs": 10 },
                { "skill": "Baking", "value": 4, "best": 4, "lastTs": 20,
                  "sessionUps": 1, "sessionFirstTs": 20, "firstValue": 4, "firstTs": 20 }
            ])
        );
    }

    #[test]
    fn a_line_repeating_the_stored_level_changes_nothing_and_does_not_announce() {
        let mut m = fold(&[up(10, "Specialize Evocation", 50)]);
        let (before, cursor) = (rows(&m), m.published_seq());
        m.on_event(&up(20, "Specialize Evocation", 50), false);
        assert_eq!(rows(&m), before);
        assert_eq!(m.published_seq(), cursor);
    }

    #[test]
    fn a_lower_level_replaces_the_stored_one() {
        let m = fold(&[up(10, "Forage", 52), up(20, "Forage", 50)]);
        assert_eq!(
            rows(&m),
            json!([{ "skill": "Forage", "value": 50, "best": 52, "lastTs": 20,
                     "sessionUps": 2, "sessionFirstTs": 10, "firstValue": 52, "firstTs": 10 }])
        );
    }

    #[test]
    fn best_keeps_the_largest_level_ever_stated() {
        let m = fold(&[
            up(10, "Dual Wield", 240),
            up(20, "Dual Wield", 252),
            up(30, "Dual Wield", 230),
        ]);
        let r = rows(&m);
        assert_eq!(
            (r[0]["value"].clone(), r[0]["best"].clone()),
            (json!(230), json!(252))
        );
    }

    /// State saved before `best` existed loads without a re-read: `best` reads 0 and is published
    /// as the larger of the row's newest and first level, and the next line keeps it from there.
    #[test]
    fn state_saved_before_best_existed_loads_and_publishes_the_most_it_can_tell() {
        let old = json!({ "rows": [{ "skill": "Forage", "value": 50, "lastTs": 20, "sessionUps": 0,
                                    "firstValue": 52, "firstTs": 10 }],
                          "seq": 20, "announce": SkillsModule::new().announce });
        let mut m = SkillsModule::new();
        m.restore_state(old.to_string().as_bytes())
            .expect("old state reads");
        assert_eq!(rows(&m)[0]["best"], json!(52));
        m.on_event(&up(30, "Forage", 51), false);
        assert_eq!(
            (rows(&m)[0]["value"].clone(), rows(&m)[0]["best"].clone()),
            (json!(51), json!(52))
        );
    }

    #[test]
    fn an_offline_gap_zeroes_the_session_columns_and_keeps_the_level() {
        let mut m = fold(&[up(10, "Fishing", 127), bare("offlineGap", 500)]);
        assert_eq!(
            rows(&m),
            json!([{ "skill": "Fishing", "value": 127, "best": 127, "lastTs": 10, "sessionUps": 0,
                     "firstValue": 127, "firstTs": 10 }])
        );
        assert_eq!(m.published_seq(), Some(501));
        // A second gap has nothing left to zero.
        m.on_event(&bare("offlineGap", 600), false);
        assert_eq!(m.published_seq(), Some(501));
        m.on_event(&up(700, "Fishing", 128), false);
        assert_eq!(
            rows(&m),
            json!([{ "skill": "Fishing", "value": 128, "best": 128, "lastTs": 700,
                     "sessionUps": 1, "sessionFirstTs": 700, "firstValue": 127, "firstTs": 10 }])
        );
    }

    #[test]
    fn an_epoch_empties_the_rows() {
        let m = fold(&[up(10, "Fishing", 127), bare("epoch", 20)]);
        assert_eq!(rows(&m), json!([]));
        assert_eq!(m.published_seq(), Some(21));
        assert_eq!(fold(&[bare("epoch", 20)]).published_seq(), Some(0));
    }

    #[test]
    fn a_skill_up_with_no_value_is_ignored() {
        let m = fold(&[event(
            json!({ "kind": "skillUp", "seq": 1, "ts": 1, "skill": "Fishing" }),
        )]);
        assert_eq!(rows(&m), json!([]));
        assert_eq!(m.published_seq(), Some(0));
    }

    /// The real parser, on the game's line: the skill and its level arrive as the module reads them.
    #[test]
    fn the_real_parser_hands_the_line_over_with_its_level() {
        use eqlog::event::Ev;
        let parser = eqlog::parser_for("Drywrought", eqlog::Tz::UTC);
        let mut ev = Ev::new();
        let line = "[Sat Aug 15 00:15:14 2026] You have become better at Fishing! (127)";
        assert!(parser.parse_event(line, 1, &mut ev));
        assert_eq!(ev.payload().kind(), Kind::SkillUp);
        let mut m = SkillsModule::new();
        m.on_event(&Event::typed(ev.payload()), false);
        let r = rows(&m);
        assert_eq!(
            (r[0]["skill"].clone(), r[0]["value"].clone()),
            (json!("Fishing"), json!(127))
        );
    }
}
