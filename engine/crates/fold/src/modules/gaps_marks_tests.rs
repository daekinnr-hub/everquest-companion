//! The Event log's con marks against the Gaps tab's Mobs rows, on the owner's lines of 2026-10-22/23
//! (eqlog_Drywrought_oggok.txt, Lake Nerius): one decision, so the two always agree.

use super::MarkSlot;
use crate::event::Event;
use crate::knowledge::{Answer, GapIndex, Knowledge, Miss, OwnLoot};
use crate::modules::consider::mob_key;
use crate::modules::event_feed::EventFeedModule;
use crate::modules::gaps::GapsModule;
use crate::EqModule;
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::sync::Arc;

/// Knows two mobs: one with a picture, one without.
struct Corpus;

impl Knowledge for Corpus {
    fn item(&self, _name: &str) -> Answer {
        panic!("a con must never ask a lookup that notes a miss")
    }
    fn identity_keys(&self, mob: &str) -> Vec<String> {
        vec![mob_key(mob)]
    }
    fn mob(&self, _name: &str, _loot: &dyn OwnLoot) -> Answer {
        panic!("a con must never ask a lookup that notes a miss")
    }
    fn known_mob(&self, name: &str) -> bool {
        matches!(
            mob_key(name).as_str(),
            "the great zultor" | "a froglok" | "crisyn"
        )
    }
    fn imageless_mob(&self, name: &str) -> bool {
        matches!(mob_key(name).as_str(), "a froglok" | "crisyn")
    }
    fn take_misses(&self) -> Vec<Miss> {
        Vec::new()
    }
    fn gap_index(&self) -> GapIndex {
        GapIndex {
            mob_names: vec![
                "The Great Zultor".into(),
                "a froglok".into(),
                "a kobold (Warrens)".into(),
            ],
            // The kobold's only page is the Warrens one (owner, 2026-11-10).
            mob_pages: vec![
                "The Great Zultor".into(),
                "A froglok".into(),
                "A kobold (Warrens)".into(),
            ],
            mob_zone_splits: vec![("A kobold (Warrens)".into(), vec!["The Warrens".into()])],
            ..GapIndex::default()
        }
    }
}

/// The two modules as `crate::registered` builds them: one slot, the Gaps module first.
struct Pair {
    gaps: GapsModule,
    feed: EventFeedModule,
    seq: i64,
}

const T0: i64 = 1_792_717_000_000;

impl Pair {
    fn new() -> Self {
        let slot = MarkSlot::default();
        let k: Arc<dyn Knowledge> = Arc::new(Corpus);
        let mut gaps = GapsModule::sharing(slot.clone());
        gaps.install_knowledge(&k);
        let mut feed = EventFeedModule::sharing(slot);
        feed.install_knowledge(&k);
        let mut p = Pair { gaps, feed, seq: 0 };
        p.send(0, json!({ "kind": "zone", "zone": "Lake Nerius" }));
        p
    }

    /// One event at `at` seconds, delivered live to both, in registration order.
    fn send(&mut self, at: i64, mut ev: Value) {
        self.seq += 1;
        ev["seq"] = json!(self.seq);
        ev["ts"] = json!(T0 + at * 1000);
        if ev.get("raw").is_none() {
            ev["raw"] = json!(format!("[Fri Oct 23 01:53:33 2026] line {}", self.seq));
        }
        let ev = Event::from_value(ev);
        self.gaps.on_event(&ev, true);
        self.feed.on_event(&ev, true);
    }

    fn line(&mut self, at: i64, text: &str) {
        self.send(
            at,
            json!({ "kind": "unknown", "raw": format!("[Fri Oct 23 01:53:33 2026] {text}") }),
        );
    }

    fn con(&mut self, at: i64, mob: &str, level: i64) {
        self.send(
            at,
            json!({ "kind": "consider", "mob": mob, "level": level, "faction": "dubiously" }),
        );
    }

    /// The last feed row's mark, as the overlay reads it.
    fn mark(&self) -> &'static str {
        let ring = self.feed.snapshot()["state"].clone();
        let row = ring
            .as_array()
            .and_then(|r| r.last())
            .cloned()
            .unwrap_or(Value::Null);
        match (
            row["unknown"] == true,
            row["maybePlayer"] == true,
            row["needsImage"] == true,
        ) {
            (true, true, _) => "missing, may be a player",
            (true, false, _) => "missing",
            (false, _, true) => "no picture",
            _ => "none",
        }
    }

    /// The Gaps tab's Mobs rows with no page, by mob key → "may be a player".
    fn mob_rows(&self) -> BTreeMap<String, bool> {
        let rows = self.gaps.snapshot()["state"]["rows"].clone();
        rows.as_array()
            .expect("rows")
            .iter()
            // A merchant's con row is served under Merchants (owner, 2026-10-23); it is the same NPC row.
            .filter(|r| {
                (r["domain"] == "mob" || r["domain"] == "merchant")
                    && r.get("viaRedirect").is_none()
            })
            .map(|r| {
                (
                    mob_key(r["name"].as_str().unwrap_or("")),
                    r["maybePlayer"] == true,
                )
            })
            .collect()
    }
}

/// Owner, 2026-11-10: the `a kobold` of Rathe Mountains drops nothing of `A kobold (Warrens)`; a page
/// split by zone answers to the plain name in its zone alone, any tier of it.
#[test]
fn a_page_split_by_zone_knows_the_plain_name_only_in_its_zone() {
    let mut p = Pair::new();
    p.send(
        1,
        json!({ "kind": "zone", "zone": "The Warrens 2 (Adaptive)" }),
    );
    p.send(
        2,
        json!({ "kind": "death", "name": "a kobold", "bySelf": true }),
    );
    assert!(
        !p.mob_rows().contains_key("a kobold"),
        "in the Warrens the Warrens page is its page"
    );
    p.send(3, json!({ "kind": "zone", "zone": "The Rathe Mountains" }));
    p.send(
        4,
        json!({ "kind": "death", "name": "a kobold", "bySelf": true }),
    );
    assert!(
        p.mob_rows().contains_key("a kobold"),
        "elsewhere it is a page to make"
    );
    let rows = p.gaps.snapshot()["state"]["rows"].clone();
    let row = rows
        .as_array()
        .expect("rows")
        .iter()
        .find(|r| r["name"] == "a kobold")
        .expect("the kobold row")
        .clone();
    assert_eq!(
        row["zoneTitled"],
        json!(true),
        "its new page is titled with the zone"
    );
}

#[test]
fn a_one_word_npc_that_answered_the_hail_is_plainly_missing() {
    let mut p = Pair::new();
    p.line(10, "You say, 'Hail, Blergagh'");
    p.line(10, "Blergagh says, 'Blergagh 'n Blargraah have plants. Plants for eatin', for grindin', for mixin' magics, for alchemist.'");
    p.con(14, "Blergagh", 50);
    assert_eq!(p.mark(), "missing");
}

#[test]
fn an_unproven_one_word_name_is_missing_but_may_be_a_player_until_a_target_line_proves_it() {
    let mut p = Pair::new();
    // `Raul glowers at you dubiously -- ... (Lvl: 35)`: no hail, no answer, no revisit yet.
    p.con(0, "Raul", 35);
    assert_eq!(p.mark(), "missing, may be a player");
    // Five hours later the client named him: `Targeted (Merchant): Raul`.
    p.line(100, "Targeted (Merchant): Raul");
    p.con(101, "Raul", 35);
    assert_eq!(p.mark(), "missing");
}

#[test]
fn a_one_word_player_is_never_marked() {
    let mut p = Pair::new();
    p.line(
        0,
        "Malkil tells the guild, 'Yeah, I'll join. I'm almost there.'",
    );
    p.con(1, "Malkil", 50);
    assert_eq!(p.mark(), "none");
    // Conned before any chat, then shown a player: the next con carries no mark.
    p.con(2, "Kamas", 50);
    assert_eq!(p.mark(), "missing, may be a player");
    p.line(3, "Kamas tells you, 'that con was me'");
    p.con(30, "Kamas", 50);
    assert_eq!(p.mark(), "none");
    p.line(31, "Targeted (Player): Xober");
    p.con(32, "Xober", 50);
    assert_eq!(p.mark(), "none");
}

#[test]
fn a_pet_or_a_mount_is_never_marked_and_a_known_mob_keeps_its_picture_mark() {
    let mut p = Pair::new();
    p.send(0, json!({ "kind": "petSay", "name": "Gonekn" }));
    p.con(1, "Gonekn", 48);
    assert_eq!(p.mark(), "none");
    p.con(2, "Malkil`s Mount", 50);
    assert_eq!(p.mark(), "none");
    p.con(3, "Xober's warder", 50);
    assert_eq!(p.mark(), "none");
    p.con(4, "The Great Zultor", 50);
    assert_eq!(p.mark(), "none");
    p.con(5, "a froglok", 20);
    assert_eq!(p.mark(), "no picture");
    p.con(6, "a lizardman forager", 12);
    assert_eq!(p.mark(), "missing");
}

/// Owner, 2026-11-17: Crisyn and Charlotte were Images rows on the Gaps tab and unmarked on the Event
/// log, which skipped every one-word name. A one-word mob the catalog knows is marked like any other.
#[test]
fn a_one_word_mob_with_no_picture_is_marked_unless_the_log_showed_a_player() {
    let mut p = Pair::new();
    p.con(1, "Crisyn", 45);
    assert_eq!(p.mark(), "no picture");
    assert!(
        !p.mob_rows().contains_key("crisyn"),
        "a known mob is no Mobs row"
    );
    // A player who shares the mob's name is not asked for a picture.
    p.line(2, "Targeted (Player): Crisyn");
    p.con(30, "Crisyn", 45);
    assert_eq!(p.mark(), "none");
}

/// The owner's question: every name the Gaps tab files as a Mobs row is marked on the Event log,
/// with the same "may be a player", and no other name is.
#[test]
fn the_names_gaps_files_as_mob_rows_are_exactly_the_names_the_feed_marks() {
    let mut p = Pair::new();
    let names = [
        "Raul",
        "Ukbog",
        "Blergagh",
        "Blargraah",
        "The Great Zultor",
        "Malkil",
        "Gonekn",
        "Kamas",
        "Bordag",
        "Malkil`s Mount",
        "a lizardman forager",
        "a froglok",
    ];
    p.line(
        0,
        "Malkil tells the guild, 'Alt-Z is default hotkey for lockouts'",
    );
    p.send(1, json!({ "kind": "petSay", "name": "Gonekn" }));
    p.line(2, "Targeted (Merchant): Ukbog");
    p.line(3, "You say, 'Hail, Blergagh'");
    p.line(
        4,
        "Blergagh says, 'Dorian our best customer. Buys many plants.'",
    );
    p.line(5, "You say, 'Hail, Blargraah'");
    p.line(30, "Kamas tells you, 'hi'");
    p.con(31, "Bordag", 70);
    let mut marked = BTreeMap::new();
    for (i, name) in names.iter().enumerate() {
        p.con(100 + i64::try_from(i).unwrap_or(0), name, 50);
        let mark = p.mark();
        if mark.starts_with("missing") {
            marked.insert(mob_key(name), mark == "missing, may be a player");
        }
    }
    assert_eq!(marked, p.mob_rows());
    // And what each one is: Blargraah never answered and was never targeted, so it may still be one.
    let expect: BTreeMap<String, bool> = [
        ("raul", true),
        ("ukbog", false),
        ("blergagh", false),
        ("blargraah", true),
        ("bordag", false),
        ("a lizardman forager", false),
    ]
    .iter()
    .map(|(n, m)| ((*n).to_string(), *m))
    .collect();
    assert_eq!(marked, expect);
}

/// The tutorial's mobs `a fragile pet` and `a rambunctious pet` (owner, 2026-10-23: "these 'pets' are
/// actually mobs, there is no 'a fragile'"): mobs by those whole names there. Elsewhere `<mob> pet` is
/// a mob's pet (`a dar ghoul knight pet`, 918 lines on the owner's log), filed under its mob.
#[test]
fn a_pet_shaped_name_is_a_mob_in_the_tutorial_and_a_mobs_pet_elsewhere() {
    let mut p = Pair::new();
    p.send(
        1,
        json!({ "kind": "zone", "zone": "EverQuest Legends Tutorial" }),
    );
    p.con(2, "a fragile pet", 1);
    p.con(3, "a rambunctious pet", 2);
    let rows = p.mob_rows();
    assert!(
        rows.contains_key("a fragile pet") && rows.contains_key("a rambunctious pet"),
        "{rows:?}"
    );
    assert!(
        !rows.contains_key("a fragile") && !rows.contains_key("a rambunctious"),
        "{rows:?}"
    );
    p.send(4, json!({ "kind": "zone", "zone": "Lake Nerius" }));
    p.con(5, "a dar ghoul knight pet", 50);
    let rows = p.mob_rows();
    assert!(
        rows.contains_key("a dar ghoul knight") && !rows.contains_key("a dar ghoul knight pet"),
        "{rows:?}"
    );
}

/// Owner, 2026-11-28: "if I con something we should store details about its level range". Every con
/// is kept per (mob, zone), a known page's NPC as much as a missing one, served as `mobCons`.
#[test]
fn every_con_keeps_its_level_per_zone_known_mob_or_not() {
    let mut p = Pair::new();
    p.con(1, "a froglok", 22);
    p.con(2, "a froglok", 25);
    p.send(3, json!({ "kind": "consider", "mob": "The Great Zultor", "level": 40, "faction": "dubiously", "rare": true }));
    let cons = p.gaps.snapshot()["state"]["mobCons"].clone();
    assert_eq!(
        cons,
        json!([
            { "mob": "The Great Zultor", "zone": "Lake Nerius", "min": 40, "max": 40, "n": 1, "rare": true },
            { "mob": "a froglok", "zone": "Lake Nerius", "min": 22, "max": 25, "n": 2 }
        ])
    );
}
