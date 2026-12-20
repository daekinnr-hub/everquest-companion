//! Fork #33 (N3meziz): "When going between an instance and open world pick. It gets confused on which
//! timer to use ... Particularly when fighting the crypt caretaker". The clocks of the instance and of
//! the open world, over the owner's real lines (eqlog_Drywrought_oggok.txt, 2026-12-14, verbatim),
//! through the real parser.

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::event::Event;
use fold::modules::respawn::{RespawnModule, RespawnPrefs};
use fold::EqModule;
use serde_json::json;

/// Instance 3956 and a caretaker kill in it, out to the open version of the zone for 27 seconds, back
/// in, the next kill 21m 53s after the first, and the removal that proves he was inside.
const CARETAKER: [&str; 8] = [
    "[Mon Dec 14 21:39:17 2026] Player Drywrought creating instance The Ruins of Sebilis 3956.",
    "[Mon Dec 14 21:39:38 2026] You have entered The Ruins of Sebilis.",
    "[Mon Dec 14 21:43:15 2026] You have slain crypt caretaker!",
    "[Mon Dec 14 21:53:05 2026] You have entered The Ruins of Sebilis.",
    "[Mon Dec 14 21:53:32 2026] You have entered The Ruins of Sebilis.",
    "[Mon Dec 14 22:05:08 2026] You have slain crypt caretaker!",
    "[Mon Dec 14 22:05:26 2026] Drywrought has been removed from The Ruins of Sebilis.",
    "[Mon Dec 14 22:05:40 2026] You have entered The Ruins of Sebilis.",
];

const INST: &str = "The Ruins of Sebilis [instance 3956]";
const OPEN: &str = "The Ruins of Sebilis";

/// After every line: where the module stands, and each caretaker clock as (zone, kills).
fn stands(lines: &[&str]) -> Vec<(String, Vec<(String, i64)>)> {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Halifax").unwrap()),
        None,
        Some("Drywrought".to_string()),
    );
    let prefs = RespawnPrefs::read(&json!({
        "watches": [{ "key": "crypt caretaker", "display": "crypt caretaker" }]
    }))
    .expect("prefs");
    let mut m = RespawnModule::new(0, prefs).with_me(Some("Drywrought"));
    let mut out = Vec::new();
    for (seq, raw) in lines.iter().enumerate() {
        let mut ev = Ev::new();
        if parser.parse_event(raw, seq as i64, &mut ev) {
            m.on_event(&Event::from_json(ev.finish()).expect("a JSON object"), false);
        }
        let zone = m.snapshot()["state"]["zone"].as_str().unwrap_or_default().to_string();
        let mut rows: Vec<(String, i64)> =
            m.watch_rows(0).into_iter().map(|r| (r.zone, r.kills)).collect();
        rows.sort();
        out.push((zone, rows));
    }
    out
}

#[test]
fn stepping_out_and_back_in_keeps_the_kill_on_the_instances_own_clock() {
    let at = stands(&CARETAKER);
    assert_eq!(at[1].0, INST);
    assert_eq!(at[3].0, OPEN, "stepped out");
    assert_eq!(at[4].0, INST, "and back into the same instance");
    assert_eq!(at[5].1, vec![(INST.to_string(), 2)], "both kills are the instance's, none the open world's");
    assert_eq!(at[7].0, OPEN, "removed, so the same line is the open world");
}

#[test]
fn an_open_world_kill_between_them_keeps_its_own_clock() {
    let mut lines = CARETAKER.to_vec();
    lines.insert(4, "[Mon Dec 14 21:53:20 2026] You have slain crypt caretaker!");
    let at = stands(&lines);
    assert_eq!(
        at[6].1,
        vec![(OPEN.to_string(), 1), (INST.to_string(), 2)],
        "one clock each, never mixed"
    );
}

#[test]
fn a_group_mates_instance_is_an_instance() {
    let at = stands(&[
        "[Mon Dec 14 21:00:00 2026] You have entered The Ruins of Sebilis.",
        "[Mon Dec 14 21:01:00 2026] You have slain crypt caretaker!",
        "[Mon Dec 14 21:02:00 2026] Malkil has asked you to join the instance: The Ruins of Sebilis 0 (Normal).        Would you like to join? Type /yes to join or /no to decline.",
        "[Mon Dec 14 21:02:30 2026] You have entered The Ruins of Sebilis.",
        "[Mon Dec 14 21:10:00 2026] You have slain crypt caretaker!",
    ]);
    assert!(at[3].0.starts_with("The Ruins of Sebilis [instance "), "{}", at[3].0);
    assert_eq!(at[4].1.len(), 2, "the open world's clock and the instance's: {:?}", at[4].1);
}
