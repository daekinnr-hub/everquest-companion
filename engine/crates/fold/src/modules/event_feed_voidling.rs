//! The Event log's voidling hail (owner, 2026-12-12: "if a user hails a voidling, and we don't have the
//! data for it, we should put a note in the event log for them to /loc hail /loc after"): the player's
//! own `You say, 'Hail, voidling'` on the live tail appends a `voidling` row, and nothing more. Whether
//! the spot is known, which visit the hail belongs to and what the row says are the overlay's
//! (`shared/voidlingHail.ts`), read from the `voidlings` module: its visits carry neither "live" nor
//! whose hail it was (a voidling answering another player in earshot files one too), and this does.
//!
//! One row per burst of hails ([`HAIL_DEDUPE_MS`] from the hail before, not from the row, so hailing on
//! and on is still one burst); the overlay keeps one per visit.

use super::{EventFeedModule, FeedEvent};
use crate::event::Event;
use crate::message_overlay::message_text_of;
use crate::modules::gaps_players::hail_of;
use crate::modules::voidlings::is_voidling;

/// Hails this near the last one are the same key pressed again.
const HAIL_DEDUPE_MS: i64 = 10_000;

impl EventFeedModule {
    /// An unparsed line that is the player's hail of a voidling: a `voidling` row.
    pub(super) fn note_voidling_hail(&mut self, ev: &Event) {
        if !hail_of(message_text_of(ev.raw())).is_some_and(is_voidling) {
            return;
        }
        let ts = ev.ts();
        let last = self.last_voidling_hail.replace(ts);
        if last.is_some_and(|at| (ts - at).abs() < HAIL_DEDUPE_MS) {
            return;
        }
        self.append(FeedEvent {
            id: String::new(),
            kind: "voidling",
            ts,
            title: "Voidling".to_owned(),
            detail: None,
            page: None,
            con: None,
            marks: super::FeedMarks::default(),
        });
    }
}

#[cfg(test)]
mod tests {
    use super::HAIL_DEDUPE_MS;
    use crate::event::Event;
    use crate::modules::event_feed::EventFeedModule;
    use crate::EqModule;
    use serde_json::{json, Value};

    const T0: i64 = 1_796_000_000_000;
    const HAIL: &str = "[Sat Dec 12 14:00:00 2026] You say, 'Hail, voidling'";

    fn feed(m: &mut EventFeedModule, ts: i64, raw: &str, live: bool) {
        let line = json!({ "kind": "unknown", "seq": 1, "ts": ts, "raw": raw }).to_string();
        m.on_event(&Event::from_json(&line).expect("an event"), live);
    }

    fn shown(m: &EventFeedModule) -> Value {
        let rows = m.snapshot()["state"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        rows.iter()
            .map(|r| json!([r["kind"], r["title"], r["ts"]]))
            .collect()
    }

    #[test]
    fn a_live_hail_is_one_row_and_a_replayed_one_is_none() {
        let mut m = EventFeedModule::new();
        feed(&mut m, T0 - 60_000, HAIL, false);
        assert_eq!(shown(&m), json!([]), "history admits nothing");
        feed(&mut m, T0, HAIL, true);
        feed(&mut m, T0 + 1_000, HAIL, true);
        assert_eq!(
            shown(&m),
            json!([["voidling", "Voidling", T0]]),
            "the key pressed twice is one row"
        );
        // The window runs from the last hail, not from the row.
        feed(&mut m, T0 + 1_000 + HAIL_DEDUPE_MS, HAIL, true);
        assert_eq!(shown(&m).as_array().map(Vec::len), Some(2));
    }

    /// Hailing on and on (a hail every five seconds while the voidling is slow to answer) is one
    /// burst: a row only once the hails stop for the dedupe window.
    #[test]
    fn hailing_on_and_on_is_one_row() {
        let mut m = EventFeedModule::new();
        for i in 0..8 {
            feed(&mut m, T0 + i * 5_000, HAIL, true);
        }
        assert_eq!(shown(&m), json!([["voidling", "Voidling", T0]]));
        feed(&mut m, T0 + 7 * 5_000 + HAIL_DEDUPE_MS, HAIL, true);
        assert_eq!(
            shown(&m).as_array().map(Vec::len),
            Some(2),
            "a pause, then a new burst"
        );
    }

    #[test]
    fn a_voidlings_words_chat_and_another_players_hail_are_no_row() {
        let mut m = EventFeedModule::new();
        for raw in [
            "[Sat Dec 12 14:00:00 2026] Voidling says, 'Your hubris risks our very reality itself.'",
            "[Sat Dec 12 14:00:00 2026] Someone says, 'Hail, voidling'",
            "[Sat Dec 12 14:00:00 2026] Someone tells General:1, 'Hail, voidling'",
            "[Sat Dec 12 14:00:00 2026] You tell your party, 'Hail, voidling'",
            "[Sat Dec 12 14:00:00 2026] You say, 'where is the voidling'",
            "[Sat Dec 12 14:00:00 2026] You say, 'Hail, a gnoll'",
        ] {
            feed(&mut m, T0, raw, true);
        }
        assert_eq!(shown(&m), json!([]));
    }
}
