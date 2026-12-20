//! `npcTalk`: what NPCs said back to the player, keyed by the NPC (owner, 2026-12-06, asked whether quest
//! talk steps should tick from the NPC's reply line, Malkil's `Vira says, 'I will construct a replica of
//! the broom of Trilon for you'`: "Yes"). The Quests tab reads it (`shared/npcTalk.ts`,
//! `quests/questTalk.ts`): a talk step, an optional talk and the Start card's say lines tick from it.
//!
//! - THE LINE. `<NPC> says, '<reply>'` within ANSWER_MS after the player's own `You say, '<words>'`:
//!   the NPC answered the player. Quest NPCs answer by `says` (measured 2026-12-06 on the owner's log
//!   and archives and Malkil's: NPC tells were two `*Inte Akera tells you, 'I'm busy right now.'`,
//!   NPC whispers one emote), so only `says` is read. Every line that answers in the window is
//!   filed (Vira's hand-in answers print three lines in one second). A corpse's last words, another
//!   speaker's (`X's warder`) and a known player's line are not.
//! - THE ROW: `{ key, npc, said, text, ts, zone? }`: the NPC (`consider.rs mob_key`, its spelling), the
//!   player's say it answered, the reply, when, the zone the log last stated. One row per NPC, say
//!   and reply, newest last: the same exchange again (a farmed turn-in, a macro) moves the row to the
//!   end with its new time. Measured over the whole history: Malkil 3,415 answered lines in 302
//!   rows, the owner 1,370 in 580.
//! - A FACTION'S STOCK REPLY (`gaps_players.rs faction_reply`: `Oh look, a talking lump of refuse.`)
//!   is the player's standing, never a conversation, and is not filed.
//! - BOUNDED: the newest NPC_TALK_CAP rows; text clipped to TEXT_CAP and the say to SAID_CAP bytes
//!   (the longest line in both histories is 749).
//! - A rebirth clears the rows, the players and the waiting say, as `hails` does.

use super::consider::mob_key;
use super::gaps_players::{faction_reply, speaker_of, Players};
use super::gaps_speaker::said_by_speaker;
use crate::event::{Event, Kind};
use crate::message_overlay::message_text_of;
use crate::EqModule;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

/// How many rows are kept. `shared/npcTalk.ts NPC_TALK_CAP` is the same number.
pub const NPC_TALK_CAP: usize = 2_000;
/// An answer prints in the say's second or the next (`gaps_dialogue.rs` ANSWER_MS: 123 of 124).
const ANSWER_MS: i64 = 3_000;
/// The longest reply and say kept, in bytes.
const TEXT_CAP: usize = 1_024;
const SAID_CAP: usize = 256;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
struct TalkRow {
    key: String,
    npc: String,
    said: String,
    text: String,
    ts: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    zone: Option<String>,
}

#[derive(Default, Serialize, Deserialize)]
pub struct NpcTalkModule {
    /// Oldest exchange first.
    rows: Vec<TalkRow>,
    players: Players,
    zone: Option<String>,
    /// The player's last say and when: an NPC's line within ANSWER_MS answers it.
    asked: Option<(String, i64)>,
    seq: i64,
    announce: crate::announce::Announce,
}

/// `text` cut to at most `cap` bytes, at a character boundary.
fn clip(text: &str, cap: usize) -> String {
    if text.len() <= cap {
        return text.to_string();
    }
    let mut end = cap;
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    text[..end].to_string()
}

/// `You say, 'broom of Trilon'` → `broom of Trilon`.
fn you_said(text: &str) -> Option<&str> {
    text.strip_prefix("You say, '")?.strip_suffix('\'')
}

/// `Vira says, 'I will ...'` from `Vira` → `I will ...`; None for a corpse (`Vira's corpse says`). An
/// emote run into the say is the NPC's reply too (`Bondl Felligan suddenly becomes completely sober and
/// says, 'Very well, shaman, please come with me.'`, owner 2026-12-08: the Shaman Epic's talk step).
fn reply_of<'a>(text: &'a str, npc: &str) -> Option<&'a str> {
    said_by_speaker(text, npc)
}

impl NpcTalkModule {
    pub fn new() -> Self {
        Self::default()
    }

    fn clear(&mut self) {
        self.rows.clear();
        self.players.clear();
        self.asked = None;
    }

    /// `npc` said `text` at `ts`: filed when it answers the player's say. True when a row moved.
    fn npc_said(&mut self, npc: &str, text: &str, ts: i64) -> bool {
        let Some((said, at)) = self.asked.as_ref() else {
            return false;
        };
        let key = mob_key(npc);
        if ts - at > ANSWER_MS || key.is_empty() || self.players.is_player(npc) {
            return false;
        }
        let Some(reply) = reply_of(text, npc).filter(|r| !r.is_empty() && !faction_reply(r)) else {
            return false;
        };
        let row = TalkRow {
            key,
            npc: npc.to_string(),
            said: said.clone(),
            text: clip(reply, TEXT_CAP),
            ts,
            zone: self.zone.clone(),
        };
        self.rows
            .retain(|r| !(r.key == row.key && r.said == row.said && r.text == row.text));
        self.rows.push(row);
        if self.rows.len() > NPC_TALK_CAP {
            self.rows.remove(0);
        }
        true
    }

    /// An unparsed line: the player's say, an NPC's line, or a line naming a player (its rows go).
    fn line(&mut self, ev: &Event) -> bool {
        let text = message_text_of(ev.raw());
        if let Some(said) = you_said(text) {
            self.asked = Some((clip(said, SAID_CAP), ev.ts()));
            return false;
        }
        if let Some(npc) = speaker_of(text) {
            return self.npc_said(npc, text, ev.ts());
        }
        let Some(player) = self.players.line(text, ev.ts()) else {
            return false;
        };
        let key = mob_key(&player);
        let before = self.rows.len();
        self.rows.retain(|r| r.key != key);
        self.rows.len() != before
    }
}

impl EqModule for NpcTalkModule {
    crate::persist_state!(keep: [], shared: []);

    fn id(&self) -> &'static str {
        "npcTalk"
    }

    fn reset(&mut self) {
        self.clear();
        self.zone = None;
        self.seq = 0;
        self.announce.reset();
    }

    fn on_event(&mut self, ev: &Event, _live: bool) {
        self.seq = ev.seq();
        let changed = match ev.kind_of() {
            Kind::Epoch => {
                self.clear();
                true
            }
            Kind::Zone => {
                self.zone = ev.str("zone").map(str::to_string);
                false
            }
            // The player's own `/who` row names a player like any other (`hails.rs`).
            Kind::Unknown | Kind::SelfWho => self.line(ev),
            _ => false,
        };
        if changed {
            self.announce.changed(self.seq);
        }
    }

    /// Moves on a filed or moved exchange, a withdrawn row or a rebirth. See [`crate::announce`].
    fn published_seq(&self) -> Option<i64> {
        Some(self.announce.cursor())
    }

    /// `[{ key, npc, said, text, ts, zone? }]`, oldest exchange first.
    fn snapshot(&self) -> Value {
        json!({ "seq": self.seq, "state": self.rows })
    }
}

#[cfg(test)]
#[path = "npc_talk_tests.rs"]
mod tests;
