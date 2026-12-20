//! `collectionLog` and `loot` over the owner's real Auto-collect lines, through the real parser
//! (eqlog_Drywrought_oggok.txt, 2026-12-08, verbatim). The piece files in the collection ledger by
//! base name, and stays a loot row (a real drop) with the `collection` disposition.

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::event::Event;
use fold::modules::collection_log::CollectionLogModule;
use fold::modules::loot::LootModule;
use fold::EqModule;
use serde_json::Value;

const LINES: [&str; 5] = [
    "[Tue Dec 08 17:05:23 2026] You looted a Deepwater Bracer from frenzied pox scarab's corpse and stored it in your collections",
    "[Tue Dec 08 17:32:25 2026] You looted a Singing Steel Vambraces from froglok repairer's corpse and stored it in your collections",
    "[Tue Dec 08 17:40:00 2026] --You have looted a Bone Chips from a decaying skeleton's corpse.--",
    "[Tue Dec 08 17:50:09 2026] You looted a Coif of Wrath from Reward Chest and stored it in your collections",
    "[Tue Dec 08 17:50:10 2026] You looted an Elder Spiritist's Bracer +1 from Reward Chest and stored it in your collections",
];

fn fold(lines: &[&str]) -> (Value, Value) {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Drywrought".to_string()),
    );
    let mut collected = CollectionLogModule::new();
    let mut loot = LootModule::new();
    for (seq, raw) in lines.iter().enumerate() {
        let mut ev = Ev::new();
        if parser.parse_event(raw, seq as i64, &mut ev) {
            let ev = Event::from_json(ev.finish()).expect("a JSON object");
            collected.on_event(&ev, false);
            loot.on_event(&ev, false);
        }
    }
    (
        collected.snapshot()["state"].clone(),
        loot.snapshot()["state"].clone(),
    )
}

#[test]
fn the_owners_auto_collect_lines_file_each_piece_by_base_name() {
    let (collected, _) = fold(&LINES);
    let items: Vec<&str> = (collected.as_array().expect("rows").iter())
        .map(|r| r["item"].as_str().expect("item"))
        .collect();
    assert_eq!(
        items,
        [
            "Deepwater Bracer",
            "Singing Steel Vambraces",
            "Coif of Wrath",
            "Elder Spiritist's Bracer"
        ],
        "the bag loot files nothing; the +1 is stripped"
    );
    assert_eq!(collected[3]["tier"], 1);
    assert!(collected[0].get("tier").is_none());
    let ts = |i: usize| collected[i]["ts"].as_i64().expect("ts");
    assert_eq!(ts(3) - ts(2), 1000);
}

#[test]
fn an_auto_collected_piece_is_still_a_loot_row_from_its_source() {
    let (_, loot) = fold(&LINES);
    let rows = loot.as_array().expect("rows");
    assert_eq!(rows.len(), 5, "every line is a loot row: the drop happened");
    assert_eq!(rows[0]["source"], "frenzied pox scarab");
    assert_eq!(rows[0]["disposition"], "collection");
    assert_eq!(
        rows[2]["disposition"],
        Value::Null,
        "the bag loot keeps no disposition"
    );
    assert_eq!(rows[4]["item"], "Elder Spiritist's Bracer +1");
    assert_eq!(rows[4]["source"], "Reward Chest");
}

/// The owner's merge lines (2026-12-08 21:42-22:32): each piece files at the created tier, from the
/// corpse, and a second merge of the vambraces moves its row to +2.
#[test]
fn the_owners_merge_lines_file_each_piece_at_the_tier_created() {
    let lines = [
        "[Tue Dec 08 21:42:00 2026] You looted a Jaundiced Bone Vambraces from a necrosis scarab's corpse and merged it in your collections to create a Jaundiced Bone Vambraces +1",
        "[Tue Dec 08 22:19:01 2026] You looted a Deepwater Bracer from frenzied pox scarab's corpse and merged it in your collections to create a Deepwater Bracer +1",
        "[Tue Dec 08 22:25:37 2026] You looted a Jaundiced Bone Vambraces +1 from a necrosis scarab's corpse and merged it in your collections to create a Jaundiced Bone Vambraces +2",
        "[Tue Dec 08 22:32:18 2026] You looted a Tolan's Darkwood Vambraces from blood of chottal's corpse and merged it in your collections to create a Tolan's Darkwood Vambraces +1",
    ];
    let (collected, loot) = fold(&lines);
    let filed: Vec<(&str, i64)> = (collected.as_array().expect("rows").iter())
        .map(|r| {
            (
                r["item"].as_str().expect("item"),
                r["tier"].as_i64().expect("tier"),
            )
        })
        .collect();
    assert_eq!(
        filed,
        [
            ("Deepwater Bracer", 1),
            ("Jaundiced Bone Vambraces", 2),
            ("Tolan's Darkwood Vambraces", 1)
        ]
    );
    let rows = loot.as_array().expect("rows");
    assert_eq!(rows.len(), 4);
    assert_eq!(rows[0]["source"], "a necrosis scarab");
    assert_eq!(rows[0]["disposition"], "collection");
}
