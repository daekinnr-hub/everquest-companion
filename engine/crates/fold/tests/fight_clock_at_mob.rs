//! The Fight DPS clock runs from the first to the last attack aimed AT the fight's mobs, landed or
//! not (owner, 2026-12-13, "yes like EQL Parser"; `docs/community/requirements/meter-dps-clock.md`).
//!
//! The fight's outgoing headline (`outDps`, the summary's `dps`) divides by it, and the Fight DPS
//! mode reads its divisor back off that headline (`shared/meterDpsMode.ts fightClockSec`). Before,
//! the clock was the fight's whole span, first to last damage line of anyone: a mob hitting the
//! puller for five seconds before anyone hit it put five seconds of nobody's damage into every row's
//! divisor (dps-check difference E, `audits/2026-12-13-dps-mode-check.md`). The end follows the same
//! rule as EQLogParser's raid time: the mob's hits on you after the last attack on it are not in it.
//! A miss (or a resist) at the mob counts, as EQLogParser counts misses: the clock is then the union
//! of the outgoing rows' own clocks, so no row's Fight DPS beats its Active DPS.
//!
//! The fight's LENGTH is unchanged (`durationSec`, first to last damage line of anyone): the incoming
//! rate, the busy time and the timeline still run on it. A zone stay's Fight clock is its fights'
//! Fight clocks plus the loose time; a fight where only the mob hit you adds none.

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

fn snap(e: &CombatEngine, now: i64, id: Option<&str>) -> Value {
    let opts = SnapshotOpts {
        selected_id: id.map(str::to_string),
        ..SnapshotOpts::full()
    };
    e.snapshot(now, &opts, None)
}

/// The fight segments (open and finished), newest first, the zone row left out.
fn fights(s: &Value) -> Vec<Value> {
    let all = s["segments"].as_array().expect("segments");
    all.iter()
        .filter(|x| x["kind"] != "zone")
        .cloned()
        .collect()
}

fn zone_row(s: &Value) -> Value {
    let all = s["segments"].as_array().expect("segments");
    all.iter()
        .find(|x| x["id"] == "zone")
        .expect("zone row")
        .clone()
}

fn close(a: &Value, want: f64) {
    let got = a.as_f64().expect("a number");
    assert!((got - want).abs() < 1e-9, "got {got}, want {want}");
}

/// 12:00:00 Tue Nov 17 2026 in epoch ms, Los Angeles time (PST, UTC-8).
const T0: i64 = 1_794_945_600_000;

const ENTER: &str = "[Tue Nov 17 11:59:00 2026] You have entered The Plane of Hate.";
/// The mob hits the puller at t0 and t0+3, before anyone has hit it.
const MOB_0: &str = "[Tue Nov 17 12:00:00 2026] A gnoll hits YOU for 50 points of damage.";
const MOB_3: &str = "[Tue Nov 17 12:00:03 2026] A gnoll hits YOU for 50 points of damage.";
/// The first and last attack on the mob (both land), five seconds apart.
const MINE_5: &str = "[Tue Nov 17 12:00:05 2026] You slash a gnoll for 600 points of damage.";
const MINE_10: &str = "[Tue Nov 17 12:00:10 2026] You slash a gnoll for 400 points of damage.";
/// The mob keeps hitting you after the last hit on it.
const MOB_14: &str = "[Tue Nov 17 12:00:14 2026] A gnoll hits YOU for 50 points of damage.";

#[test]
fn the_mobs_hits_before_the_first_damage_on_it_do_not_start_the_clock() {
    let e = fold(&[ENTER, MOB_0, MOB_3, MINE_5, MINE_10]);
    let s = snap(&e, T0 + 10_000, None);
    let open = fights(&s);
    assert_eq!(open.len(), 1, "{open:?}");
    assert_eq!(open[0]["kind"], "current");
    assert_eq!(open[0]["total"], 1000);
    // The fight's length is still first to last damage line of anyone: 0 to 10.
    assert_eq!(open[0]["durationSec"], 10.0);
    // Its headline is over t0+5 to t0+10. Before: 1000 / 10 = 100.
    close(&open[0]["dps"], 1000.0 / 5.0);
    let sel = &s["selected"];
    close(&sel["outDps"], 1000.0 / 5.0);
    assert_eq!(sel["durationSec"], 10.0);
    // The incoming side divides by the fight's length, as before: 100 over 10 s.
    close(&sel["inDps"], 100.0 / 10.0);
}

#[test]
fn the_mobs_hits_after_the_last_damage_on_it_do_not_run_the_clock_on() {
    let e = fold(&[ENTER, MOB_0, MOB_3, MINE_5, MINE_10, MOB_14]);
    let s = snap(&e, T0 + 14_000, None);
    let open = fights(&s);
    assert_eq!(open.len(), 1, "{open:?}");
    assert_eq!(open[0]["durationSec"], 14.0);
    // Still t0+5 to t0+10. Before: 1000 / 14.
    close(&open[0]["dps"], 1000.0 / 5.0);
    let sel = &s["selected"];
    close(&sel["outDps"], 1000.0 / 5.0);
    close(&sel["inDps"], 150.0 / 14.0);
    // Your own clock (Active) is untouched: your first to last swing, 5 s.
    let you = sel["entities"]
        .as_array()
        .expect("entities")
        .iter()
        .find(|r| r["id"] == "you")
        .expect("your row")
        .clone();
    close(&you["ownSec"], 5.0);
    close(&you["dps"], 1000.0 / 5.0);
}

#[test]
fn a_finished_fight_and_its_stay_keep_the_clock_at_the_mob() {
    let slain = "[Tue Nov 17 12:00:14 2026] You have slain a gnoll!";
    let leave = "[Tue Nov 17 12:01:00 2026] You have entered The Feerrott.";
    let e = fold(&[ENTER, MOB_0, MOB_3, MINE_5, MINE_10, MOB_14, slain, leave]);
    let s = snap(&e, T0 + 60_000, None);
    let done = fights(&s);
    assert_eq!(done.len(), 1, "{done:?}");
    assert_eq!(done[0]["kind"], "fight");
    assert_eq!(done[0]["durationSec"], 14.0);
    close(&done[0]["dps"], 1000.0 / 5.0);
    let id = done[0]["id"].as_str().expect("id").to_string();
    close(
        &snap(&e, T0 + 60_000, Some(&id))["selected"]["outDps"],
        200.0,
    );
    // The finished stay: its fights' Fight clocks (5 s), its length still 14 s.
    let stays = s["zoneSessions"].as_array().expect("zoneSessions");
    let stay = stays
        .iter()
        .find(|z| z["live"] == false)
        .expect("finished stay");
    close(&stay["dps"], 200.0);
    let sid = stay["id"].as_str().expect("id").to_string();
    let view = &snap(&e, T0 + 60_000, Some(&sid))["selected"];
    close(&view["outDps"], 200.0);
    close(&view["durationSec"], 14.0);
}

#[test]
fn a_strangers_hit_on_the_mob_starts_the_clock() {
    // Damage TO the mob by anyone the rows count: a stranger's hit at t0+2 is the first.
    let theirs = "[Tue Nov 17 12:00:02 2026] Scooba slashes a gnoll for 1000 points of damage.";
    let e = fold(&[ENTER, MOB_0, theirs, MINE_5, MINE_10]);
    let s = snap(&e, T0 + 10_000, None);
    let open = fights(&s);
    assert_eq!(open[0]["total"], 2000);
    close(&open[0]["dps"], 2000.0 / 8.0);
    close(&s["selected"]["outDps"], 2000.0 / 8.0);
}

#[test]
fn a_one_hit_fight_is_floored_at_a_second() {
    let e = fold(&[ENTER, MOB_0, MOB_3, MINE_5]);
    let s = snap(&e, T0 + 5_000, None);
    let open = fights(&s);
    assert_eq!(open[0]["durationSec"], 5.0);
    // No +1 s: a single instant is floored at one second.
    close(&open[0]["dps"], 600.0);
}

#[test]
fn a_fight_where_only_the_mob_hit_you_has_no_fight_figure_and_adds_no_stay_time() {
    let slain = "[Tue Nov 17 12:00:10 2026] You have slain a gnoll!";
    // A second mob beats on you for 8 s and nobody hits it.
    let bat_1 = "[Tue Nov 17 12:01:00 2026] A bat bites YOU for 20 points of damage.";
    let bat_2 = "[Tue Nov 17 12:01:08 2026] A bat bites YOU for 20 points of damage.";
    let e = fold(&[ENTER, MINE_5, MINE_10, slain, bat_1, bat_2]);
    let s = snap(&e, T0 + 68_000, None);
    let all = fights(&s);
    assert_eq!(all.len(), 2, "{all:?}");
    let bat = &all[0];
    assert_eq!(bat["total"], 0);
    close(&bat["dps"], 0.0);
    // It keeps its length, for its incoming rate.
    assert_eq!(bat["durationSec"], 8.0);
    close(&s["selected"]["inDps"], 40.0 / 8.0);
    // The stay's Fight clock is the gnoll fight's 5 s alone. Before: 1000 / (5 + 8).
    close(&zone_row(&s)["dps"], 1000.0 / 5.0);
    let zone = &snap(&e, T0 + 68_000, Some("zone"))["selected"];
    close(&zone["outDps"], 1000.0 / 5.0);
    // The stay's length still holds both fights.
    close(&zone["durationSec"], 13.0);
}

#[test]
fn a_miss_at_the_mob_is_an_attack_and_starts_the_clock() {
    // A runed mob absorbs your first swing at t0+2: you were attacking it from then on. Your own
    // clock (Active) starts there too, so the Fight clock covers it and Fight DPS stays at or below
    // Active DPS.
    let miss = "[Tue Nov 17 12:00:02 2026] You try to slash a gnoll, but miss!";
    let e = fold(&[ENTER, MOB_0, miss, MINE_5, MINE_10, MOB_14]);
    let s = snap(&e, T0 + 14_000, None);
    let open = fights(&s);
    assert_eq!(open[0]["durationSec"], 14.0);
    close(&open[0]["dps"], 1000.0 / 8.0);
    let sel = &s["selected"];
    close(&sel["outDps"], 1000.0 / 8.0);
    let you = sel["entities"]
        .as_array()
        .expect("entities")
        .iter()
        .find(|r| r["id"] == "you")
        .expect("your row")
        .clone();
    close(&you["ownSec"], 8.0);
}
