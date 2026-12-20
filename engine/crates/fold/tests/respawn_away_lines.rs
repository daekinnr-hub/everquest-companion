//! Fork #33: "the timer is more like 28 minutes ... instead of the 21 mins and 30 seconds". A zone with
//! nobody in it runs its respawns slower (MEASURED.md, "A zone nobody is in runs its respawns
//! slower"), so a clock carries how long you were out of its place. The owner's real lines
//! (eqlog_Drywrought_oggok, verbatim), through the real parser.

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::event::Event;
use fold::modules::respawn::{RespawnModule, RespawnPrefs};
use fold::EqModule;
use serde_json::json;

const MIN: i64 = 60_000;

/// The module after these lines, watching `mob`.
fn after(lines: &[&str], mob: &str) -> RespawnModule {
    let prefs = RespawnPrefs::read(&json!({ "watches": [{ "key": mob, "display": mob }] }))
        .expect("prefs");
    let mut m = RespawnModule::new(0, prefs).with_me(Some("Drywrought"));
    feed(&mut m, lines);
    m
}

fn feed(m: &mut RespawnModule, lines: &[&str]) {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Halifax").unwrap()),
        None,
        Some("Drywrought".to_string()),
    );
    for (seq, raw) in lines.iter().enumerate() {
        let mut ev = Ev::new();
        if parser.parse_event(raw, seq as i64, &mut ev) {
            m.on_event(&Event::from_json(ev.finish()).expect("a JSON object"), false);
        }
    }
}

/// (how long out since the kill, since when out now) of the row in `zone`, both from the kill.
fn away(m: &RespawnModule, zone: &str) -> (i64, Option<i64>) {
    let row = m
        .watch_rows(0)
        .into_iter()
        .find(|r| r.zone == zone)
        .expect("a clock there");
    (row.away_ms.unwrap_or(0), row.away_since.map(|t| t - row.base_ts))
}

/// Killed in the open +4, out for three other tiers, back before it was due, named again 15:06 after
/// the kill where one stay gives 12:10.
const KEDGESPAWN: [&str; 6] = [
    "[Sun Nov 08 14:24:55 2026] You have entered Lake Nerius 4 (Refined).",
    "[Sun Nov 08 14:29:54 2026] You have slain Corrupted Kedgespawn!",
    "[Sun Nov 08 14:30:20 2026] You have entered Lake Nerius 3 (Fused).",
    "[Sun Nov 08 14:35:59 2026] You have entered Lake Nerius 2 (Adaptive).",
    "[Sun Nov 08 14:41:06 2026] You have entered Lake Nerius 4 (Refined).",
    "[Sun Nov 08 14:45:50 2026] You have slain Corrupted Kedgespawn!",
];
const OPEN4: &str = "Lake Nerius 4 (Refined)";

#[test]
fn a_clock_carries_the_time_out_of_its_own_place() {
    let out = after(&KEDGESPAWN[..3], "corrupted kedgespawn");
    assert_eq!(away(&out, OPEN4), (0, Some(26_000)), "left 26 s after the kill, still out");
    let back = after(&KEDGESPAWN[..5], "corrupted kedgespawn");
    let (ms, since) = away(&back, OPEN4);
    assert_eq!((ms, since), (10 * MIN + 46_000, None));
    // 12:10 and 0.27 of that is 15:04: it was named at 15:06.
    let latest = (12 * MIN + 10_000) + ms * 27 / 100;
    assert!((latest - (15 * MIN + 6_000)).abs() <= 6_000, "{latest}");
}

#[test]
fn the_next_kill_starts_with_no_time_out() {
    let m = after(&KEDGESPAWN, "corrupted kedgespawn");
    assert_eq!(away(&m, OPEN4), (0, None));
}

/// Stepping out of an instance is time out of the instance, not of the open world beside it.
#[test]
fn an_instance_has_its_own_time_out() {
    let lines = [
        "[Mon Dec 14 21:39:17 2026] Player Drywrought creating instance The Ruins of Sebilis 3956.",
        "[Mon Dec 14 21:39:38 2026] You have entered The Ruins of Sebilis.",
        "[Mon Dec 14 21:43:15 2026] You have slain crypt caretaker!",
        "[Mon Dec 14 21:53:05 2026] You have entered The Ruins of Sebilis.",
        "[Mon Dec 14 21:53:32 2026] You have entered The Ruins of Sebilis.",
    ];
    let inst = "The Ruins of Sebilis [instance 3956]";
    let out = after(&lines[..4], "crypt caretaker");
    assert_eq!(away(&out, inst), (0, Some(9 * MIN + 50_000)));
    assert_eq!(away(&after(&lines, "crypt caretaker"), inst), (27_000, None));
}

/// Logged out in the zone (the shape of the owner's logins, the times made short): the zone line at the login is the same place, and the time between the last
/// line before it and that zone line is time out.
#[test]
fn a_logout_is_time_out() {
    let lines = [
        "[Sun Nov 08 14:24:55 2026] You have entered Lake Nerius 4 (Refined).",
        "[Sun Nov 08 14:29:54 2026] You have slain Corrupted Kedgespawn!",
        "[Sun Nov 08 14:30:54 2026] It will take about 5 more seconds to prepare your camp.",
        "[Sun Nov 08 14:35:45 2026] You are not currently assigned to an adventure.",
        "[Sun Nov 08 14:35:52 2026] Welcome to EverQuest Legends!",
        "[Sun Nov 08 14:35:54 2026] You have entered Lake Nerius 4 (Refined).",
    ];
    assert_eq!(away(&after(&lines, "corrupted kedgespawn"), OPEN4), (5 * MIN, None));
}

/// A restart resumes from the saved state at any line: the clocks are the ones a live run has.
#[test]
fn a_saved_state_goes_on_as_if_it_had_run_live() {
    for at in 1..KEDGESPAWN.len() - 1 {
        let before = after(&KEDGESPAWN[..at], "corrupted kedgespawn");
        let mut saved = Vec::new();
        before.save_state(&mut saved).expect("saved");
        let mut resumed = after(&[], "corrupted kedgespawn");
        resumed.restore_state(&saved).expect("restored");
        feed(&mut resumed, &KEDGESPAWN[at..5]);
        let live = after(&KEDGESPAWN[..5], "corrupted kedgespawn");
        assert_eq!(resumed.snapshot(), live.snapshot(), "cut at line {at}");
    }
}
