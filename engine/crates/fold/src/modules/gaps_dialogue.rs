//! The whole conversation with an NPC, for a new page's description (owner, 2026-11-21, of Malloy the
//! Songbird: "I Hailed this guy, went through his different hail prompts where I said those words back
//! to him ... We should be building up the full interaction chain with these guys"). Quest chains
//! (`gaps_threads.rs`) keep only what leads to a quest; this keeps what an NPC said, per NPC:
//!
//!   * THE HAIL: the NPC's lines in the ANSWER_MS after the player's hail.
//!   * EACH KEYWORD: a say within SAY_MS of the hail or the NPC's last line, answered in ANSWER_MS.
//!     Said again, the longest answer stays, so a song cut short by the next say keeps its full run.
//!   * VERSES: an NPC's timed lines after a keyword's answer, each VERSE_MIN_MS to VERSE_MAX_MS after
//!     the line before. Measured on the owner's logs (2026-11-21, 124 answered says): Malloy's five
//!     verses come 39-41 s apart; every other unprompted line in or below that band was a hand-in's
//!     reply, a shop greeting, or an answer to another player.
//!   * NOT THE PLAYER'S: the NPC's own hail answer after a keyword (a greeting to someone else: Guard
//!     Shilster, Voidling), a further line beside another player's say, a verse with a `[keyword]`,
//!     and anything after that player hails this NPC or after a trade opens.
//!
//! Capped per NPC and in total; a full store refuses new text rather than evicting what it holds.

use super::said_by;
use crate::modules::consider::mob_key;
use crate::modules::gaps_players::{hail_of, speaker_of};
use crate::modules::resist::world::is_player_shaped_name;
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;

use super::super::quests::REFUSAL;

/// An answer prints in the say's second or the next (123 of 124 measured; the other took 5 s).
const ANSWER_MS: i64 = 3_000;
/// A say goes to the NPC hailed or heard last within this long.
const SAY_MS: i64 = 60_000;
/// The spacing of an NPC's timed lines (module header).
const VERSE_MIN_MS: i64 = 30_000;
const VERSE_MAX_MS: i64 = 45_000;
/// Another player's line and the NPC's answer to it, either order (`gaps_quest_log.rs` OTHER_MS).
const OTHER_MS: i64 = 2_000;
const TURN_CAP: usize = 40;
const LINE_CAP: usize = 12;
const BYTES_CAP: usize = 4 * 1024 * 1024;

/// A keyword the player said and what the NPC answered.
#[derive(Debug, Clone, Serialize, PartialEq, Eq, serde::Deserialize)]
struct Asked {
    said: String,
    lines: Vec<String>,
}

/// One NPC's conversation as served: `{ hail, asked }`.
#[derive(Debug, Default, Serialize, serde::Deserialize)]
struct Talked {
    hail: Vec<String>,
    asked: Vec<Asked>,
}

/// The exchange in progress: a hail (`said` none) or a keyword, and the lines answering it.
#[derive(serde::Serialize, serde::Deserialize)]
struct Open {
    key: String,
    npc: String,
    said: Option<String>,
    at: i64,
    last: i64,
    lines: Vec<String>,
    /// The newest line is a keyword's further line, so another player's line just after may take it back.
    loose: bool,
}

impl Open {
    fn new(npc: &str, said: Option<String>, at: i64) -> Self {
        Self {
            key: mob_key(npc),
            npc: npc.to_string(),
            said,
            at,
            last: at,
            lines: Vec::new(),
            loose: false,
        }
    }
}

#[derive(Default, serde::Serialize, serde::Deserialize)]
pub struct Dialogues {
    by: HashMap<String, Talked>,
    bytes: usize,
    /// The NPC hailed, and when it was hailed or last spoke.
    talking: Option<(String, i64)>,
    /// The player's say waiting for its answer.
    asked: Option<(String, i64)>,
    open: Option<Open>,
    other_at: Option<i64>,
}

fn text_size(lines: &[String]) -> usize {
    lines.iter().map(String::len).sum()
}

impl Dialogues {
    /// An unparsed line. True when what a row serves changed.
    pub fn line(&mut self, text: &str, ts: i64) -> bool {
        if let Some(said) = text
            .strip_prefix("You say, '")
            .and_then(|r| r.strip_suffix('\''))
        {
            self.you_said(text, said, ts);
            return false;
        }
        let Some(name) = speaker_of(text) else {
            return false;
        };
        let Some(npc) = self.talking.as_ref().map(|(n, _)| n.clone()) else {
            return false;
        };
        if !name.eq_ignore_ascii_case(&npc) {
            return self.other_said(name, text, ts);
        }
        let Some(said) = said_by(text, name).filter(|s| !s.contains(REFUSAL)) else {
            return false;
        };
        self.talking = Some((npc.clone(), ts));
        self.npc_said(&npc, said, ts)
    }

    /// A trade opened: what the NPC says next answers the trade.
    pub fn traded(&mut self) {
        self.open = None;
        self.asked = None;
    }

    fn you_said(&mut self, text: &str, said: &str, ts: i64) {
        self.asked = None;
        self.open = None;
        if let Some(npc) = hail_of(text) {
            self.talking = Some((npc.to_string(), ts));
            self.open = Some(Open::new(npc, None, ts));
        } else if self
            .talking
            .as_ref()
            .is_some_and(|(_, at)| ts - at <= SAY_MS)
        {
            self.asked = Some((said.to_string(), ts));
        }
    }

    fn npc_said(&mut self, npc: &str, said: &str, ts: i64) -> bool {
        if let Some((asked, at)) = self.asked.take() {
            if ts - at > ANSWER_MS {
                return false;
            }
            self.open = Some(Open::new(npc, Some(asked), at));
        }
        let Some(open) = self.open.as_ref() else {
            return false;
        };
        let answer = ts - open.at <= ANSWER_MS;
        if !self.belongs(open, said, ts, answer) {
            // Timed lines come alone: anything else from it ends the run.
            if !answer {
                self.open = None;
            }
            return false;
        }
        let Some(open) = self.open.as_mut() else {
            return false;
        };
        open.loose = open.said.is_some() && !open.lines.is_empty();
        open.lines.push(said.to_string());
        open.last = ts;
        self.commit()
    }

    /// Whether an NPC line continues this exchange. Its own hail answer is a greeting to someone else
    /// (Voidling, Guard Shilster), and a further line beside another player's may answer them.
    fn belongs(&self, open: &Open, said: &str, ts: i64, answer: bool) -> bool {
        let asked = open.said.is_some();
        let more = !open.lines.is_empty();
        let greeting = asked
            && self
                .by
                .get(&open.key)
                .is_some_and(|t| t.hail.iter().any(|l| l == said));
        let beside_other = more && self.other_at.is_some_and(|at| ts - at <= OTHER_MS);
        if greeting
            || beside_other
            || open.lines.len() >= LINE_CAP
            || open.lines.iter().any(|l| l == said)
        {
            return false;
        }
        answer
            || (asked
                && more
                && !said.contains('[')
                && (VERSE_MIN_MS..=VERSE_MAX_MS).contains(&(ts - open.last)))
    }

    /// Another speaker. A player's line beside a further line takes it back, as it may answer them;
    /// their hail of this NPC ends the exchange.
    fn other_said(&mut self, name: &str, text: &str, ts: i64) -> bool {
        if !is_player_shaped_name(name) {
            return false;
        }
        self.other_at = Some(ts);
        let hailed = text
            .split_once(" says, 'Hail, ")
            .and_then(|(_, n)| n.strip_suffix('\''));
        let Some(open) = self.open.as_ref() else {
            return false;
        };
        let aimed = hailed.is_some_and(|n| n.eq_ignore_ascii_case(&open.npc));
        let changed = open.loose && ts - open.last <= OTHER_MS && self.take_back();
        if aimed {
            self.open = None;
        }
        changed
    }

    /// The newest verse leaves the exchange, and the store when the store holds this run.
    fn take_back(&mut self) -> bool {
        let Some(open) = self.open.as_mut() else {
            return false;
        };
        let held = self.by.get_mut(&open.key).and_then(|n| {
            n.asked.iter_mut().find(|a| {
                open.said
                    .as_ref()
                    .is_some_and(|s| a.said.eq_ignore_ascii_case(s))
            })
        });
        let stored = held.filter(|a| a.lines == open.lines);
        let line = open.lines.pop();
        open.loose = false;
        match (stored, line) {
            (Some(a), Some(l)) => {
                a.lines.pop();
                self.bytes -= l.len();
                true
            }
            _ => false,
        }
    }

    /// The open exchange into the store: the longest answer stays, the newer of two as long.
    fn commit(&mut self) -> bool {
        let Some(open) = self.open.as_ref() else {
            return false;
        };
        let talked = self.by.entry(open.key.clone()).or_default();
        let turn = open.said.as_ref().map(|said| {
            talked
                .asked
                .iter()
                .position(|a| a.said.eq_ignore_ascii_case(said))
        });
        let held: &[String] = match turn {
            None => &talked.hail,
            Some(Some(i)) => &talked.asked[i].lines,
            Some(None) => &[],
        };
        if open.lines.len() < held.len() || held == open.lines.as_slice() {
            return false;
        }
        let (had, now) = (text_size(held), text_size(&open.lines));
        let no_room = turn == Some(None) && talked.asked.len() >= TURN_CAP;
        if no_room || (self.bytes + now).saturating_sub(had) > BYTES_CAP {
            return false;
        }
        self.bytes = self.bytes + now - had;
        match (turn, &open.said) {
            (Some(Some(i)), _) => talked.asked[i].lines.clone_from(&open.lines),
            (Some(None), Some(said)) => talked.asked.push(Asked {
                said: said.clone(),
                lines: open.lines.clone(),
            }),
            _ => talked.hail.clone_from(&open.lines),
        }
        true
    }

    /// `dialogue` on the row, when the log holds more than a one-line hail answer (`greeting`).
    pub fn serve(&self, key: &str, v: &mut Value) {
        if let Some(t) = self
            .by
            .get(key)
            .filter(|t| !t.asked.is_empty() || t.hail.len() > 1)
        {
            v["dialogue"] = json!(t);
        }
    }
}

#[cfg(test)]
#[path = "gaps_dialogue_tests.rs"]
mod tests;
