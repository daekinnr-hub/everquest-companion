//! `(Riposte Strikethrough)` on your hit is a strikethrough of the MOB's riposte: your own landed
//! swing, not a riposte of yours (EQLogParser review, 2026-12-13). It counts in your attack rounds
//! and on the swing timer, and never in the riposte figures. The shapes are the owner's log's; the
//! names are made up.

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::combat::{CombatEngine, SnapshotOpts};
use fold::event::Event;
use serde_json::Value;

const LINES: [&str; 5] = [
    "[Fri Oct 16 20:02:05 2026] You punch a sand golem for 103 points of damage.",
    "[Fri Oct 16 20:02:07 2026] A sand golem tries to hit YOU, but YOU riposte!",
    "[Fri Oct 16 20:02:07 2026] You punch a sand golem for 40 points of damage. (Riposte)",
    "[Fri Oct 16 20:02:09 2026] You punch a sand golem for 64 points of damage. (Riposte Strikethrough)",
    "[Fri Oct 16 20:02:11 2026] You punch a sand golem for 70 points of damage.",
];

fn snapshot() -> Value {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Tarvok".to_string()),
    );
    let mut engine = CombatEngine::new();
    engine.set_player_name("Tarvok");
    for (seq, raw) in LINES.iter().enumerate() {
        let mut ev = Ev::new();
        assert!(parser.parse_event(raw, seq as i64, &mut ev), "{raw}");
        let ev = Event::from_json(ev.finish()).expect("a JSON object");
        engine.on_event(&ev, false, None);
    }
    engine.snapshot(0, &SnapshotOpts::full(), None)
}

#[test]
fn a_struck_through_riposte_is_your_round_swing_not_your_riposte() {
    let snap = snapshot();
    let view = &snap["selected"];
    let you = view["entities"]
        .as_array()
        .expect("entities")
        .iter()
        .find(|e| e["id"] == "you")
        .expect("your row");
    let rs = &you["roundStats"];
    assert_eq!(rs["ripostesGiven"], 1, "{rs}");
    assert_eq!(rs["riposteLanded"], 1, "{rs}");
    assert_eq!(rs["riposteDamage"], 40, "{rs}");
    assert_eq!(rs["excluded"]["riposte"], 1, "{rs}");
    // Three punches are round swings: the two plain ones and the strikethrough.
    assert_eq!(rs["primaryRounds"], 3, "{rs}");
    let riposte = &view["defense"]["riposte"];
    assert_eq!(riposte["swings"], 1, "{riposte}");
    assert_eq!(riposte["damage"], 40, "{riposte}");
    // The swing timer keeps the strikethrough's second and drops the riposte's.
    let secs: Vec<i64> = snap["swingRounds"]
        .as_array()
        .expect("swingRounds")
        .iter()
        .map(|s| s.as_i64().unwrap() % 60_000 / 1000)
        .collect();
    assert_eq!(secs, [5, 9, 11], "{secs:?}");
}
