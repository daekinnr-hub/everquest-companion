//! `chat`: every chat message the log holds, for the Chat tab (owner, 2026-12-06, after upstream
//! PR #42's idea). Which lines count is [`super::chat_parse`]'s call.
//!
//! - One row per message, oldest first, with the line's `seq` as its id and its `ts`.
//! - BOUNDED: the newest `CHAT_KEEP` messages; the oldest falls off the front. The owner's largest
//!   archive (Aug 12 to Oct 6, 2026) holds about 55k chat lines, so one log's worth is kept whole.
//! - Short keys on the wire (`shared/chat.ts ChatRow` names them), since a General channel says a
//!   great deal.
//! - A rebirth (epoch) clears it, as every log-scoped module does.
//! - Chat never leaves the machine: this is a served module like any other, read by the app's own
//!   windows only.

use super::chat_parse::{chat_of, Channel};
use crate::event::{Event, Kind};
use crate::message_overlay::message_text_of;
use crate::EqModule;
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::VecDeque;

/// How many messages are kept. `shared/chat.ts CHAT_KEEP` is the same number.
pub const CHAT_KEEP: usize = 200_000;

#[derive(Debug, Clone, Serialize, serde::Deserialize, PartialEq)]
pub struct ChatRow {
    /// The line's sequence number: the row's id.
    i: i64,
    t: i64,
    c: Channel,
    /// A numbered channel's name, `General`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    n: Option<String>,
    /// The speaker; `You` for the player's own line.
    w: String,
    /// A tell the player sent: to whom.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    to: Option<String>,
    m: String,
}

#[derive(Default, serde::Serialize, serde::Deserialize)]
pub struct ChatModule {
    rows: VecDeque<ChatRow>,
    seq: i64,
    announce: crate::announce::Announce,
}

impl ChatModule {
    pub fn new() -> Self {
        Self::default()
    }

    /// A line that may be chat: true when a row was filed.
    fn line(&mut self, ev: &Event) -> bool {
        let Some(c) = chat_of(message_text_of(ev.raw())) else {
            return false;
        };
        if self.rows.len() == CHAT_KEEP {
            self.rows.pop_front();
        }
        self.rows.push_back(ChatRow {
            i: ev.seq(),
            t: ev.ts(),
            c: c.ch,
            n: c.chan.map(str::to_string),
            w: c.who.to_string(),
            to: c.to.map(str::to_string),
            m: c.msg.to_string(),
        });
        true
    }
}

impl EqModule for ChatModule {
    crate::persist_state!(keep: [], shared: []);

    fn id(&self) -> &'static str {
        "chat"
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
                self.rows.clear();
                true
            }
            // `X tells the group, '…'` is also the group parser's "confirm" (eqlog group.rs).
            Kind::Unknown | Kind::Group => self.line(ev),
            _ => false,
        };
        if changed {
            self.announce.changed(self.seq);
        }
    }

    /// Moves on every message and on a rebirth. See [`crate::announce`].
    fn published_seq(&self) -> Option<i64> {
        Some(self.announce.cursor())
    }

    /// `{ rows: [{ i, t, c, n?, w, to?, m }] }`, oldest first.
    fn snapshot(&self) -> Value {
        json!({ "seq": self.seq, "state": { "rows": self.rows } })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::EqModule;

    fn feed(m: &mut ChatModule, seq: i64, kind: &str, raw: &str) {
        let line = json!({ "kind": kind, "seq": seq, "ts": seq * 1000, "raw": raw }).to_string();
        m.on_event(&Event::from_json(&line).expect("an event"), false);
    }

    #[test]
    fn files_chat_from_unknown_and_group_lines_only() {
        let mut m = ChatModule::new();
        feed(
            &mut m,
            1,
            "unknown",
            "[Sun Dec 06 15:01:28 2026] Choppa tells General1:1, 'hi all'",
        );
        feed(
            &mut m,
            2,
            "group",
            "[Sun Dec 06 15:01:29 2026] Malkil tells the group, 'Yo'",
        );
        feed(
            &mut m,
            3,
            "unknown",
            "[Sun Dec 06 15:01:30 2026] Holwin says, 'Ah, the test.'",
        );
        feed(
            &mut m,
            4,
            "damage",
            "[Sun Dec 06 15:01:31 2026] Kamas tells the guild, 'x'",
        );
        let s = m.snapshot();
        let rows = s["state"]["rows"].as_array().expect("rows");
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0]["c"], "channel");
        assert_eq!(rows[0]["n"], "General1");
        assert_eq!(rows[0]["w"], "Choppa");
        assert_eq!(rows[0]["m"], "hi all");
        assert_eq!(rows[1]["c"], "group");
        assert_eq!(rows[1]["t"], 2000);
        assert!(rows[1].get("n").is_none());
    }

    #[test]
    fn keeps_the_newest_and_a_rebirth_clears() {
        let mut m = ChatModule::new();
        for i in 0..(CHAT_KEEP as i64 + 3) {
            feed(
                &mut m,
                i,
                "unknown",
                "[Sun Dec 06 15:01:28 2026] Kamas tells the guild, 'x'",
            );
        }
        assert_eq!(m.rows.len(), CHAT_KEEP);
        assert_eq!(m.rows.front().map(|r| r.i), Some(3));
        feed(&mut m, CHAT_KEEP as i64 + 10, "epoch", "");
        assert!(m.rows.is_empty());
    }

    #[test]
    fn a_tell_sent_names_who_it_went_to() {
        let mut m = ChatModule::new();
        feed(
            &mut m,
            1,
            "unknown",
            "[Sun Dec 06 15:01:28 2026] You told Batal, 'yep'",
        );
        let s = m.snapshot();
        assert_eq!(s["state"]["rows"][0]["c"], "tell");
        assert_eq!(s["state"]["rows"][0]["w"], "You");
        assert_eq!(s["state"]["rows"][0]["to"], "Batal");
    }
}
