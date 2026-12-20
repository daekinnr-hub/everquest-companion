//! The Event log's KEEP row (owner, 2026-10-20: "the moment i click the item and he offers it to
//! me, the event log pop up a row showing it"): a merchant's offer for an item the wiki data lacks
//! (the Gaps tab's Items row, by the tab's own test) appends a `keep` row on the live tail, so the
//! item is kept for its screenshot rather than sold. Short, by the owner's word ("just simply KEEP -
//! Needed on wiki"): the item and the mark, never the price or the merchant, which the Gaps row's
//! details carry. A row the player marked Done is the overlay's to hide (`doneMarksStore.ts`).
//!
//! Only an Items gap: a Drops row is fixed on the mob's page and an Images row is a mob's picture,
//! so neither needs the item in hand.
//!
//! THE BUY QUOTE TOO (owner, 2026-12-06: "an item a vendor offers me should be checked also, i
//! shouldn't have to BUY IT and then ATTEMPT to sell it, see that it's missing from the wiki"). The
//! game prints `X told you, 'That'll be <coin> for the <item>.'` the moment an item in a merchant's
//! list is clicked (`gaps_stock.rs quote_of`); before, only the sell offer (`I'll give you`) raised the
//! row, so Doctrine of Wizardry showed at 15:15:34, after the buy. ONE ROW PER ITEM within
//! KEEP_DEDUPE_MS: he clicked it 8 times in a second, then bought and offered it back, and the ring
//! already holding that KEEP row is the whole dedupe (no state of its own to save).

use super::{EventFeedModule, FeedEvent};
use crate::event::Event;
use crate::jsfn::item_base_name;
use crate::message_overlay::message_text_of;
use crate::modules::gaps_offers::{offer_of, quote_of};

/// One KEEP row per item inside this window: a burst of clicks, the buy, and the sell offer after it.
const KEEP_DEDUPE_MS: i64 = 10 * 60 * 1000;

impl EventFeedModule {
    /// An unparsed line that is a merchant's sell offer or buy quote for a gap item: a `keep` row.
    pub(super) fn note_offer(&mut self, ev: &Event) {
        // No knowledge, no test: the parity construction installs none and must see no row.
        if self.knowledge.is_none() {
            return;
        }
        let text = message_text_of(ev.raw());
        let Some(item) = offer_of(text)
            .map(|o| o.item)
            .or_else(|| quote_of(text).map(|(_, item, _)| item))
        else {
            return;
        };
        if self.items.known(item) {
            return;
        }
        // The Gaps row's name, tier stripped, so its Done mark (`item:<name>`) matches.
        let title = item_base_name(item);
        let ts = ev.ts();
        if self
            .ring
            .iter()
            .any(|r| r.kind == "keep" && r.title == title && (ts - r.ts).abs() < KEEP_DEDUPE_MS)
        {
            return;
        }
        self.append(FeedEvent {
            id: String::new(),
            kind: "keep",
            ts,
            title,
            detail: None,
            page: None,
            con: None,
            marks: super::FeedMarks::default(),
        });
    }
}

#[cfg(test)]
mod tests {
    use super::KEEP_DEDUPE_MS;
    use crate::event::Event;
    use crate::knowledge::{Answer, GapIndex, Knowledge, Miss, OwnLoot};
    use crate::modules::event_feed::EventFeedModule;
    use crate::EqModule;
    use serde_json::{json, Value};
    use std::sync::Arc;

    /// Knows one item; a lookup that would ask the wiki panics, since a KEEP row asks none.
    struct Corpus;

    impl Knowledge for Corpus {
        fn item(&self, _name: &str) -> Answer {
            panic!("a merchant offer must never ask a lookup that notes a miss")
        }
        fn identity_keys(&self, mob: &str) -> Vec<String> {
            vec![mob.to_lowercase()]
        }
        fn mob(&self, _name: &str, _loot: &dyn OwnLoot) -> Answer {
            panic!("a merchant offer must never ask a lookup that notes a miss")
        }
        fn known_mob(&self, _name: &str) -> bool {
            false
        }
        fn take_misses(&self) -> Vec<Miss> {
            Vec::new()
        }
        fn gap_index(&self) -> GapIndex {
            GapIndex {
                item_pages: vec![("bone chips".into(), "Bone Chips".into())],
                ..GapIndex::default()
            }
        }
    }

    fn offer(seq: i64, text: &str) -> String {
        let raw = format!("[Tue Oct 20 22:27:39 2026] Klok Koglin told you, 'I'll give you {text}");
        json!({ "kind": "unknown", "seq": seq, "ts": 1_792_000_000_000_i64 + seq, "raw": raw })
            .to_string()
    }

    fn rows(feed: &EventFeedModule) -> Vec<Value> {
        feed.snapshot()["state"]
            .as_array()
            .cloned()
            .unwrap_or_default()
    }

    #[test]
    fn an_offer_for_a_gap_item_is_a_keep_row_at_once_and_a_known_item_or_a_repeat_is_none() {
        let mut feed = EventFeedModule::new();
        feed.install_knowledge(&(Arc::new(Corpus) as Arc<dyn Knowledge>));
        let lines = [
            offer(1, "1 platinum 1 gold 4 silver 3 copper for the Fungus Spores.'"),
            offer(2, "2 silver per Bone Chips'"),
            offer(3, "absolutely nothing for the Noble's Robes +4.'"),
            json!({ "kind": "unknown", "seq": 4, "ts": 1_792_000_000_004_i64, "raw": "[Tue Oct 20 22:14:15 2026] Outrider Zarulm told you, 'That'll be 2 platinum for the Fungus Spores.'" }).to_string(),
        ];
        for line in &lines {
            feed.on_event(&Event::from_json(line).expect("an event"), true);
        }
        let shown: Vec<Value> = rows(&feed)
            .iter()
            .map(|r| json!([r["kind"], r["title"], r["detail"]]))
            .collect();
        assert_eq!(
            Value::Array(shown),
            json!([["keep", "Fungus Spores", null], ["keep", "Noble's Robes", null]]),
            "the item and the mark only, tier stripped; the later Fungus Spores quote is inside the window"
        );
    }

    /// One unparsed line at a log-clock instant.
    fn at(seq: i64, ts: i64, raw: &str) -> String {
        json!({ "kind": "unknown", "seq": seq, "ts": ts, "raw": raw }).to_string()
    }

    /// The owner's live log, 2026-12-06, Islan Hetston in Toxxulia Forest (lines verbatim).
    const QUOTE: &str = "[Sun Dec 06 15:15:32 2026] Islan Hetston told you, 'That'll be 4 platinum 1 gold 9 silver 9 copper for the Doctrine of Wizardry.'";
    const SELL: &str = "[Sun Dec 06 15:15:34 2026] Islan Hetston told you, 'I'll give you 3 platinum 8 gold 1 silver for the Doctrine of Wizardry.'";
    const CLICK: &str = "[Sun Dec 06 15:15:51 2026] Islan Hetston told you, 'That'll be 4 platinum 1 gold 9 silver 9 copper for the Doctrine of Wizardry.'";

    #[test]
    fn a_buy_quote_for_a_gap_item_is_the_keep_row_before_the_buy_and_clicks_or_the_sell_offer_add_none(
    ) {
        let mut feed = EventFeedModule::new();
        feed.install_knowledge(&(Arc::new(Corpus) as Arc<dyn Knowledge>));
        let t0 = 1_796_000_000_000_i64;
        feed.on_event(
            &Event::from_json(&at(1, t0, QUOTE)).expect("an event"),
            true,
        );
        let shown: Vec<Value> = rows(&feed)
            .iter()
            .map(|r| json!([r["kind"], r["title"], r["ts"]]))
            .collect();
        assert_eq!(
            Value::Array(shown),
            json!([["keep", "Doctrine of Wizardry", t0]]),
            "at the click, before any purchase"
        );
        feed.on_event(
            &Event::from_json(&at(2, t0 + 2_000, SELL)).expect("an event"),
            true,
        );
        for i in 0..8 {
            feed.on_event(
                &Event::from_json(&at(3 + i, t0 + 19_000 + i * 100, CLICK)).expect("an event"),
                true,
            );
        }
        assert_eq!(
            rows(&feed).len(),
            1,
            "the sell offer two seconds later and eight clicks in a second: one row"
        );
        feed.on_event(
            &Event::from_json(&at(20, t0 + KEEP_DEDUPE_MS, CLICK)).expect("an event"),
            true,
        );
        assert_eq!(
            rows(&feed).len(),
            2,
            "back at the merchant past the window: a row again"
        );
    }

    #[test]
    fn a_buy_quote_for_an_item_the_wiki_has_or_a_mangled_quote_is_no_row() {
        let mut feed = EventFeedModule::new();
        feed.install_knowledge(&(Arc::new(Corpus) as Arc<dyn Knowledge>));
        let lines = [
            "[Sun Dec 06 15:20:00 2026] Islan Hetston told you, 'That'll be 2 copper per Bone Chips.'",
            "[Sun Dec 06 15:20:01 2026] Islan Hetston told you, 'That'll be a bargain for the Doctrine of Wizardry.'",
            "[Sun Dec 06 15:20:02 2026] Islan Hetston says, 'That'll be 4 platinum for the Doctrine of Wizardry.'",
        ];
        for (i, raw) in lines.iter().enumerate() {
            feed.on_event(
                &Event::from_json(&at(i as i64, 1_796_000_000_000 + i as i64, raw))
                    .expect("an event"),
                true,
            );
        }
        assert!(
            rows(&feed).is_empty(),
            "a known item, a price that is not coin, a say (not a tell)"
        );
    }

    #[test]
    fn a_historical_offer_or_one_with_no_knowledge_installed_is_no_row() {
        let mut feed = EventFeedModule::new();
        let line = offer(1, "3 copper per Rat Ear'");
        feed.on_event(&Event::from_json(&line).expect("an event"), true);
        assert!(rows(&feed).is_empty(), "no knowledge, no test");
        feed.install_knowledge(&(Arc::new(Corpus) as Arc<dyn Knowledge>));
        feed.on_event(&Event::from_json(&line).expect("an event"), false);
        assert!(rows(&feed).is_empty(), "the feed admits only the live tail");
    }
}
