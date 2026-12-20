//! A fight's length covers every damage line its rows count (dps-check, 2026-12-13).
//!
//! A group mate's pet and a stranger are booked into the open fight aggregate-only (`routing.rs
//! route_ally_pet_damage`, `route_other_damage`): their rows count the damage, but the line did not
//! move the fight's clock, so the fight's length stopped at the last ATTRIBUTED line. On the owner's
//! log (Dec 11 22:54:47, a chromadrac) a mate's pet hit for 629 over 3 s inside a fight 1 s long: the
//! Fight DPS mode, which divides every row by the fight's length, rated it 629 DPS, twice its own
//! clock's 315, and the headline overstated the fight the same way. The length now runs to the last
//! line booked (`Encounter::span_end_ts`). The closure clock (`last_ts`) is a separate field that
//! such a line still does not move, so it cannot hold a fight open.

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::combat::{CombatEngine, SnapshotOpts};
use fold::event::Event;
use serde_json::Value;

fn fold(lines: &[&str]) -> CombatEngine {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        None,
    );
    let mut engine = CombatEngine::new();
    engine.set_player_name("Primitive");
    for (seq, raw) in lines.iter().enumerate() {
        let mut ev = Ev::new();
        assert!(parser.parse_event(raw, seq as i64, &mut ev), "{raw}");
        let ev = Event::from_json(ev.finish()).expect("a JSON object");
        engine.on_event(&ev, false, None);
    }
    engine
}

/// The fight segments (open and finished), newest first, the zone row left out.
fn fights(e: &CombatEngine, now: i64) -> Vec<Value> {
    let snap = e.snapshot(now, &SnapshotOpts::full(), None);
    let all = snap["segments"].as_array().expect("segments");
    all.iter()
        .filter(|s| s["kind"] != "zone")
        .cloned()
        .collect()
}

const MINE: &str = "[Tue Nov 17 12:00:00 2026] You slash a gnoll for 100 points of damage.";
const STRANGER: &str =
    "[Tue Nov 17 12:00:03 2026] Scooba slashes a gnoll for 900 points of damage.";

/// 12:00:03 in epoch ms, Los Angeles time (PST, UTC-8).
const AT_03: i64 = 1_794_945_603_000;

#[test]
fn a_strangers_later_hit_lengthens_the_open_fight() {
    let e = fold(&[MINE, STRANGER]);
    let open = fights(&e, AT_03);
    assert_eq!(open.len(), 1, "{open:?}");
    assert_eq!(open[0]["kind"], "current");
    assert_eq!(open[0]["total"], 1000);
    // Before: 1 (the span stopped at your own hit, floored at a second), so 1000 DPS.
    assert_eq!(open[0]["durationSec"], 3.0);
    let snap = e.snapshot(AT_03, &SnapshotOpts::full(), None);
    let sel = &snap["selected"];
    assert_eq!(sel["durationSec"], 3.0);
    assert_eq!(sel["outDps"].as_f64(), Some(1000.0 / 3.0));
    for row in sel["entities"].as_array().expect("entities") {
        let own = row["ownSec"].as_f64().unwrap_or_default();
        assert!(
            own <= 3.0,
            "a row's own clock inside the fight's length: {row}"
        );
    }
}

#[test]
fn a_finished_fight_keeps_the_strangers_hit_in_its_length() {
    let killed = "[Tue Nov 17 12:00:00 2026] You have slain a gnoll!";
    let after = "[Tue Nov 17 12:00:06 2026] You have entered The Plane of Hate.";
    let e = fold(&[MINE, killed, STRANGER, after]);
    let done = fights(&e, AT_03 + 3_000);
    assert_eq!(done.len(), 1, "{done:?}");
    assert_eq!(done[0]["kind"], "fight");
    assert_eq!(done[0]["total"], 1000);
    assert_eq!(done[0]["durationSec"], 3.0);
}
