//! `achievementLog` over the owner's real lines, through the real parser (2026-12-07: Race Unlock -
//! Gnome read "to earn" on the Factions tab though the log had completed it). The lines are the
//! owner's log of 2026-12-06 23:31:39, verbatim; the class unlock line is the shape `who.rs` reads.

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::event::Event;
use fold::modules::achievement_log::AchievementLogModule;
use fold::EqModule;
use serde_json::Value;

const LINES: [&str; 5] = [
    "[Sun Dec 06 23:31:39 2026] Your faction standing with Eldritch Collective could not possibly get any better.",
    "[Sun Dec 06 23:31:39 2026] You have completed achievement: Eldritch Collective",
    "[Sun Dec 06 23:31:39 2026] You have completed achievement: Race Unlock - Gnome",
    "[Sun Dec 06 23:42:15 2026] You have completed achievement: Primary Class Unlock - Paladin",
    "[Sun Dec 06 23:59:06 2026] Soandso has completed achievement: Race Unlock - Halfling",
];

fn fold(lines: &[&str]) -> (Value, Vec<String>) {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Primitive".to_string()),
    );
    let mut m = AchievementLogModule::new();
    let mut kinds = Vec::new();
    for (seq, raw) in lines.iter().enumerate() {
        let mut ev = Ev::new();
        if parser.parse_event(raw, seq as i64, &mut ev) {
            let ev = Event::from_json(ev.finish()).expect("a JSON object");
            kinds.push(ev.kind_of().as_str().to_string());
            m.on_event(&ev, false);
        }
    }
    (m.snapshot()["state"].clone(), kinds)
}

#[test]
fn the_owners_completion_lines_file_each_achievement_once() {
    let (state, kinds) = fold(&LINES);
    assert_eq!(
        kinds[1..4],
        ["unknown", "unknown", "classUnlock"],
        "the race unlock line is a line no parser family claims; the class unlock is who.rs's"
    );
    let names: Vec<&str> = state
        .as_array()
        .expect("rows")
        .iter()
        .map(|r| r["name"].as_str().expect("name"))
        .collect();
    assert_eq!(
        names,
        [
            "Eldritch Collective",
            "Race Unlock - Gnome",
            "Primary Class Unlock - Paladin"
        ],
        "a faction line and another player's completion file nothing"
    );
    let ts: Vec<i64> = state
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["ts"].as_i64().expect("ts"))
        .collect();
    assert_eq!(
        ts[0], ts[1],
        "both completions of 23:31:39 carry its instant"
    );
    assert_eq!(ts[2] - ts[1], (10 * 60 + 36) * 1000);
}

/// A collection chapter's completion line (the client's text, `eqstr_us.txt` 15871; no logged line
/// yet) is a line no parser family claims, and files the chapter's achievement.
#[test]
fn a_collection_chapter_line_files_its_achievement() {
    let (state, kinds) = fold(&[
        "[Tue Dec 08 11:02:03 2026] You have completed the collection chapter Kunark Class Armor.",
    ]);
    assert_eq!(kinds, ["unknown"]);
    assert_eq!(state[0]["name"], "Collections: Kunark Class Armor");
}
