//! `ownedLog` over the owner's real lines, through the real parser (eqlog_Drywrought_oggok.txt,
//! 2026-12-06 to 2026-12-08, verbatim): each scribe, key ring and depot line reaches the module as an
//! unknown line and files its row; the `Beginning to scribe` line and a chat line quoting one do not.

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::event::Event;
use fold::modules::owned_log::OwnedLogModule;
use fold::EqModule;
use serde_json::Value;

const LINES: [&str; 10] = [
    "[Tue Dec 08 10:06:20 2026] Beginning to scribe Eradicate Disease...",
    "[Tue Dec 08 10:06:25 2026] You have finished scribing Eradicate Disease.",
    "[Tue Dec 08 10:06:27 2026] You have finished scribing Turgur's Insects.",
    "[Tue Dec 08 10:10:00 2026] You already have scribed the Spell: Savagery in your book.",
    "[Tue Dec 08 11:00:00 2026] A Stone Key has been added to your key ring.",
    "[Tue Dec 08 12:00:00 2026] Trakanon Idol has been added to your key ring.",
    "[Mon Dec 07 00:23:32 2026] You have taken 385 Fresh Fish from your personal depot.",
    "[Mon Dec 07 17:44:26 2026] You have deposited 367 Fresh Fish to your personal depot.",
    "[Tue Dec 08 13:00:00 2026] You have deposited 300 Bat Wing to your personal depot.",
    "[Tue Dec 08 13:00:01 2026] Jinan tells General:1, 'Trakanon Idol has been added to your key ring.'",
];

fn fold(lines: &[&str]) -> Value {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Drywrought".to_string()),
    );
    let mut m = OwnedLogModule::new();
    for (seq, raw) in lines.iter().enumerate() {
        let mut ev = Ev::new();
        if parser.parse_event(raw, seq as i64, &mut ev) {
            m.on_event(
                &Event::from_json(ev.finish()).expect("a JSON object"),
                false,
            );
        }
    }
    m.snapshot()["state"].clone()
}

fn names(rows: &Value) -> Vec<&str> {
    (rows.as_array().expect("rows").iter())
        .map(|r| r["name"].as_str().expect("name"))
        .collect()
}

#[test]
fn the_owners_lines_file_spells_keys_and_depot_moves() {
    let s = fold(&LINES);
    assert_eq!(
        names(&s["scribed"]),
        ["Eradicate Disease", "Turgur's Insects", "Savagery"]
    );
    assert_eq!(names(&s["keyRing"]), ["A Stone Key", "Trakanon Idol"]);
    let moves: Vec<(&str, i64)> = (s["depot"].as_array().expect("moves").iter())
        .map(|r| {
            (
                r["item"].as_str().expect("item"),
                r["n"].as_i64().expect("n"),
            )
        })
        .collect();
    assert_eq!(
        moves,
        [("Fresh Fish", -385), ("Fresh Fish", 367), ("Bat Wing", 300)]
    );
}
