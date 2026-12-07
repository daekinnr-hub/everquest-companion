//! Your spells that met another effect: a cast that did not take hold (with what blocked it, when
//! the game says) and a buff of yours on someone that was overwritten.
//!
//! The parser has no kind for these lines, so they arrive as `unknown` and are read here, anchored
//! at the start of the message so chat quoting one is never a row.
//!
//! The rows are the current session only: a login or an epoch clears them. At most `CAPACITY`
//! rows, the least recently seen evicted first.
//!
//! The PAIRS are the whole log (fork #13, owner 2026-11-30: "make sure that the tool reads spell
//! blocked messages and keeps a local conflict mapping"): every (spell, blocker) a "did not take
//! hold ... (Blocked by Y.)" line named, on you or on someone, counted, never cleared by a login.
//! `since` is the log clock of the first line this fold read, so the app can file the pairs under
//! the log they came from (`src/main/ipc/buffConflictsSeen.ts`): the engine reads the whole log
//! from byte 0 every start, so the next fold of the same log replaces its pairs rather than adding
//! to them. A line with no blocker is no pair. At most `PAIR_CAPACITY`, the least recently seen
//! evicted first.

use crate::event::{Event, Kind};
use crate::message_overlay::message_text_of;
use crate::EqModule;
use eqlog::names::id_key;
use regex::Regex;
use serde::Serialize;
use serde_json::{json, Value};

const CAPACITY: usize = 64;
const PAIR_CAPACITY: usize = 256;

/// One (spell, blocker) over the whole log, counted. Names as the log printed them first.
#[derive(Debug, Clone, PartialEq, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BlockedPair {
    pub spell: String,
    pub blocked_by: String,
    pub count: i64,
    pub last_ts: i64,
    #[serde(skip_serializing_if = "crate::persist::output_only", default)]
    key: String,
}

/// One (what happened, spell, blocker, target), counted.
#[derive(Debug, Clone, PartialEq, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictRow {
    /// `blocked` (did not take hold) or `overwritten`.
    #[serde(with = "crate::persist::static_str")]
    pub kind: crate::persist::Static,
    pub spell: String,
    /// What the game named as the blocker; absent when the line names none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub blocked_by: Option<String>,
    /// Who the spell was cast on; absent when it was you.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target: Option<String>,
    pub count: i64,
    pub first_ts: i64,
    pub last_ts: i64,
    #[serde(skip_serializing_if = "crate::persist::output_only", default)]
    key: String,
}

#[derive(serde::Serialize, serde::Deserialize)]
pub struct BuffConflictsModule {
    #[serde(with = "crate::persist::regex")]
    overwritten: Regex,
    #[serde(with = "crate::persist::regex")]
    blocked: Regex,
    /// Most recently seen first.
    rows: Vec<ConflictRow>,
    /// Most recently seen first.
    pairs: Vec<BlockedPair>,
    /// The log clock of the first line this fold read.
    since: Option<i64>,
    seq: i64,
    announce: crate::announce::Announce,
}

impl Default for BuffConflictsModule {
    fn default() -> Self {
        BuffConflictsModule {
            overwritten: Regex::new(r"^Your (.+?) spell on (.+) has been overwritten\.\s*$").unwrap(),
            blocked: Regex::new(
                r"^Your (.+?) spell did not take hold(?: on (.+?))?\.(?: \(Blocked by (.+)\.\))?\s*$",
            )
            .unwrap(),
            rows: Vec::new(),
            pairs: Vec::new(),
            since: None,
            seq: 0,
            announce: crate::announce::Announce::default(),
        }
    }
}

impl BuffConflictsModule {
    pub fn new() -> Self {
        Self::default()
    }

    /// The row a line states, or `None` for any other line.
    fn read(&self, text: &str, ts: i64) -> Option<ConflictRow> {
        if !text.starts_with("Your ") {
            return None;
        }
        let (kind, m) = match self.overwritten.captures(text) {
            Some(m) => ("overwritten", m),
            None => ("blocked", self.blocked.captures(text)?),
        };
        let spell = m[1].to_string();
        let target = m.get(2).map(|t| t.as_str().to_string());
        let blocked_by = m.get(3).map(|b| b.as_str().to_string());
        let key = format!(
            "{kind}|{}|{}|{}",
            spell.to_lowercase(),
            blocked_by.as_deref().unwrap_or("").to_lowercase(),
            target.as_deref().map(id_key).unwrap_or_default()
        );
        Some(ConflictRow {
            kind,
            spell,
            blocked_by,
            target,
            count: 1,
            first_ts: ts,
            last_ts: ts,
            key,
        })
    }

    fn record(&mut self, mut row: ConflictRow) {
        if let Some(at) = self.rows.iter().position(|r| r.key == row.key) {
            let old = self.rows.remove(at);
            row.count += old.count;
            row.first_ts = old.first_ts;
        }
        self.rows.insert(0, row);
        self.rows.truncate(CAPACITY);
    }

    /// Count a blocked row's (spell, blocker) pair. A row with no blocker is none.
    fn record_pair(&mut self, row: &ConflictRow) {
        let Some(blocker) = row.blocked_by.as_deref() else {
            return;
        };
        let key = format!("{}|{}", row.spell.to_lowercase(), blocker.to_lowercase());
        let mut pair = BlockedPair {
            spell: row.spell.clone(),
            blocked_by: blocker.to_string(),
            count: 1,
            last_ts: row.last_ts,
            key,
        };
        if let Some(at) = self.pairs.iter().position(|p| p.key == pair.key) {
            let old = self.pairs.remove(at);
            pair.count += old.count;
            pair.spell = old.spell;
            pair.blocked_by = old.blocked_by;
        }
        self.pairs.insert(0, pair);
        self.pairs.truncate(PAIR_CAPACITY);
    }

    fn clear(&mut self) {
        if !self.rows.is_empty() {
            self.rows.clear();
            self.announce.changed(self.seq);
        }
    }
}

impl EqModule for BuffConflictsModule {
    crate::persist_state!(keep: [], shared: []);

    fn id(&self) -> &'static str {
        "buffConflicts"
    }

    fn reset(&mut self) {
        self.rows.clear();
        self.pairs.clear();
        self.since = None;
        self.seq = 0;
        self.announce.reset();
    }

    fn on_event(&mut self, ev: &Event, _live: bool) {
        self.seq = ev.seq();
        if self.since.is_none() {
            self.since = Some(ev.ts());
        }
        match ev.kind_of() {
            Kind::Epoch | Kind::SessionStart => self.clear(),
            Kind::Unknown => {
                if let Some(row) = self.read(message_text_of(ev.raw()), ev.ts()) {
                    if row.kind == "blocked" {
                        self.record_pair(&row);
                    }
                    self.record(row);
                    self.announce.changed(self.seq);
                }
            }
            _ => {}
        }
    }

    /// Moves only on a conflict line or a clear that emptied something.
    fn published_seq(&self) -> Option<i64> {
        Some(self.announce.cursor())
    }

    fn snapshot(&self) -> Value {
        json!({ "seq": self.seq, "state": { "rows": self.rows, "pairs": self.pairs, "since": self.since } })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn line(kind: &str, ts: i64, text: &str) -> Event<'static> {
        let raw = format!("[Sat Oct 10 20:00:00 2026] {text}");
        let v = json!({ "kind": kind, "seq": ts, "ts": ts, "raw": raw });
        Event::from_json(&v.to_string()).expect("a JSON event")
    }

    fn fold(texts: &[&str]) -> BuffConflictsModule {
        let mut m = BuffConflictsModule::new();
        for (i, t) in texts.iter().enumerate() {
            m.on_event(&line("unknown", i as i64 + 1, t), false);
        }
        m
    }

    fn rows(m: &BuffConflictsModule) -> Value {
        m.snapshot()["state"]["rows"].clone()
    }

    #[test]
    fn an_overwritten_buff_names_the_spell_and_the_target() {
        let m = fold(&["Your Resist Fire spell on Malkil has been overwritten."]);
        assert_eq!(
            rows(&m),
            json!([{ "kind": "overwritten", "spell": "Resist Fire", "target": "Malkil",
                     "count": 1, "firstTs": 1, "lastTs": 1 }])
        );
    }

    #[test]
    fn a_blocked_cast_on_you_names_the_blocker_and_no_target() {
        let m = fold(&[
            "Your Journeyman Boots spell did not take hold. (Blocked by Illusion Benefit Dena.)",
            "Your Journeyman Boots spell did not take hold. (Blocked by Illusion Benefit Dena.)",
        ]);
        assert_eq!(
            rows(&m),
            json!([{ "kind": "blocked", "spell": "Journeyman Boots",
                     "blockedBy": "Illusion Benefit Dena", "count": 2, "firstTs": 1, "lastTs": 2 }])
        );
    }

    #[test]
    fn a_blocked_cast_on_someone_keeps_names_with_backticks_and_apostrophes() {
        let m = fold(&[
            "Your Spirit of Bih`Li spell did not take hold on Malkil. (Blocked by Form of the Great Wolf.)",
            "Your Talisman of Altuna spell did not take hold on Grynn's warder. (Blocked by Rune IV.)",
        ]);
        let r = rows(&m);
        assert_eq!(r[0]["spell"], "Talisman of Altuna");
        assert_eq!(r[0]["target"], "Grynn's warder");
        assert_eq!(r[0]["blockedBy"], "Rune IV");
        assert_eq!(r[1]["spell"], "Spirit of Bih`Li");
        assert_eq!(r[1]["target"], "Malkil");
        assert_eq!(r[1]["blockedBy"], "Form of the Great Wolf");
    }

    #[test]
    fn a_line_with_no_reason_has_no_blocker() {
        let m = fold(&[
            "Your Alacrity spell did not take hold on Malkil.",
            "Your Rune IV spell did not take hold.",
        ]);
        assert_eq!(
            rows(&m),
            json!([
                { "kind": "blocked", "spell": "Rune IV", "count": 1, "firstTs": 2, "lastTs": 2 },
                { "kind": "blocked", "spell": "Alacrity", "target": "Malkil",
                  "count": 1, "firstTs": 1, "lastTs": 1 }
            ])
        );
    }

    #[test]
    fn chat_that_quotes_the_line_and_other_lines_are_nothing() {
        let m = fold(&[
            "You tell your party, 'you alacrity spell did not take hold on Malkil.'",
            "Malkil tells the group, 'Your Rune IV spell did not take hold.'",
            "Your target is too far away, get closer!",
        ]);
        assert_eq!(rows(&m), json!([]));
        assert_eq!(m.published_seq(), Some(0));
    }

    #[test]
    fn a_parsed_kind_is_never_read_even_with_the_same_words() {
        let mut m = BuffConflictsModule::new();
        m.on_event(
            &line("say", 1, "Your Rune IV spell did not take hold."),
            false,
        );
        assert_eq!(rows(&m), json!([]));
    }

    #[test]
    fn the_newest_row_is_first_and_a_repeat_moves_to_the_front() {
        let m = fold(&[
            "Your Resist Fire spell on Malkil has been overwritten.",
            "Your Alacrity spell did not take hold on Malkil.",
            "Your Resist Fire spell on malkil has been overwritten.",
        ]);
        let r = rows(&m);
        assert_eq!(r[0]["spell"], "Resist Fire");
        assert_eq!(
            (r[0]["count"].clone(), r[0]["firstTs"].clone()),
            (json!(2), json!(1))
        );
        assert_eq!(r[1]["spell"], "Alacrity");
    }

    fn pairs(m: &BuffConflictsModule) -> Value {
        m.snapshot()["state"]["pairs"].clone()
    }

    #[test]
    fn the_pairs_count_each_blocker_on_anyone_and_skip_a_line_with_none() {
        let m = fold(&[
            "Your Strength spell did not take hold. (Blocked by Harnessing of Spirit.)",
            "Your Strength spell did not take hold on Malkil. (Blocked by Harnessing of Spirit.)",
            "Your Dexterous Aura spell did not take hold. (Blocked by Dexterity.)",
            "Your Alacrity spell did not take hold on Malkil.",
            "Your Resist Fire spell on Malkil has been overwritten.",
        ]);
        assert_eq!(
            pairs(&m),
            json!([
                { "spell": "Dexterous Aura", "blockedBy": "Dexterity", "count": 1, "lastTs": 3 },
                { "spell": "Strength", "blockedBy": "Harnessing of Spirit", "count": 2, "lastTs": 2 }
            ])
        );
        assert_eq!(m.snapshot()["state"]["since"], json!(1));
    }

    #[test]
    fn a_login_clears_the_rows_and_keeps_the_pairs() {
        let mut m =
            fold(&["Your Strength spell did not take hold. (Blocked by Harnessing of Spirit.)"]);
        m.on_event(
            &line("sessionStart", 2, "Welcome to EverQuest Legends!"),
            false,
        );
        m.on_event(
            &line(
                "unknown",
                3,
                "Your strength spell did not take hold. (Blocked by harnessing of Spirit.)",
            ),
            false,
        );
        let p = pairs(&m);
        assert_eq!(p.as_array().unwrap().len(), 1);
        assert_eq!(
            (
                p[0]["spell"].clone(),
                p[0]["count"].clone(),
                p[0]["lastTs"].clone()
            ),
            (json!("Strength"), json!(2), json!(3))
        );
        assert_eq!(m.snapshot()["state"]["since"], json!(1));
        m.reset();
        assert_eq!(pairs(&m), json!([]));
        assert_eq!(m.snapshot()["state"]["since"], Value::Null);
    }

    #[test]
    fn a_login_clears_the_session_and_the_rows_stay_bounded() {
        let mut m = BuffConflictsModule::new();
        for i in 0..(CAPACITY as i64 + 10) {
            let text = format!("Your Resist Fire spell on Pet{i} has been overwritten.");
            m.on_event(&line("unknown", i + 1, &text), false);
        }
        assert_eq!(rows(&m).as_array().unwrap().len(), CAPACITY);
        m.on_event(
            &line("sessionStart", 500, "Welcome to EverQuest Legends!"),
            false,
        );
        assert_eq!(rows(&m), json!([]));
        assert_eq!(m.published_seq(), Some(501));
    }
}
