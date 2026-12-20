//! Fork #33 (N3meziz): "When going between an instance and open world pick. It gets confused on which
//! timer to use". The open +4 and your own +4 instance print the same zone line; what else the log says
//! settles which one it is (MEASURED.md, "A pick or a step into the instance"). The owner's real lines
//! (eqlog_Drywrought_oggok, Lake Nerius, 2026-11-08, verbatim), through the real parser.

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::event::Event;
use fold::modules::loot::LootModule;
use fold::modules::respawn::{RespawnModule, RespawnPrefs};
use fold::EqModule;
use serde_json::json;

const OPEN4: &str = "Lake Nerius 4 (Refined)";
const KEDGE: &str = "corrupted kedgespawn";
const EXPERIMENT: &str = "discarded experiment";

fn events(lines: &[String]) -> Vec<String> {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Halifax").unwrap()),
        None,
        Some("Drywrought".to_string()),
    );
    let mut out = Vec::new();
    for (seq, raw) in lines.iter().enumerate() {
        let mut ev = Ev::new();
        if parser.parse_event(raw, seq as i64, &mut ev) {
            out.push(ev.finish().to_string());
        }
    }
    out
}

fn module() -> RespawnModule {
    let prefs = RespawnPrefs::read(&json!({ "watches": [
        { "key": KEDGE, "display": "Corrupted Kedgespawn" },
        { "key": EXPERIMENT, "display": "Discarded Experiment" },
    ] }))
    .expect("prefs");
    RespawnModule::new(0, prefs).with_me(Some("Drywrought"))
}

fn feed(m: &mut RespawnModule, lines: &[String]) {
    for e in events(lines) {
        m.on_event(&Event::from_json(&e).expect("a JSON object"), false);
    }
}

fn nov8(lines: &[&str]) -> Vec<String> {
    lines
        .iter()
        .map(|l| format!("[Sun Nov 08 {} 2026] {}", &l[..8], &l[9..]))
        .collect()
}

/// The clocks of `mob` in Lake Nerius 4 as (place, the kill it counts from, kills).
fn clocks(m: &RespawnModule, mob: &str) -> Vec<(String, String, i64)> {
    let mut rows: Vec<_> = m
        .watch_rows(0)
        .into_iter()
        .filter(|r| r.key == mob && r.zone.starts_with(OPEN4))
        .map(|r| {
            let s = r.base_ts / 1000 - 4 * 3600;
            let at = format!("{:02}:{:02}:{:02}", s / 3600 % 24, s / 60 % 60, s % 60);
            (r.zone.replace(OPEN4, "+4"), at, r.kills)
        })
        .collect();
    rows.sort();
    rows
}

fn clock(place: &str, at: &str, kills: i64) -> (String, String, i64) {
    (place.to_string(), at.to_string(), kills)
}

fn zone(m: &RespawnModule) -> String {
    m.snapshot()["state"]["zone"]
        .as_str()
        .unwrap_or_default()
        .to_string()
}

/// Instance 81, out, and `/pickzone` to the open +4, which the wait line dates three minutes later.
const DATED: [&str; 12] = [
    "14:02:09 Player Drywrought creating instance Lake Nerius 81.",
    "14:02:17 LOADING, PLEASE WAIT...",
    "14:02:32 You have entered Lake Nerius 4 (Refined).",
    "14:06:15 You have slain Discarded Experiment!",
    "14:08:42 You have slain Corrupted Kedgespawn!",
    "14:09:03 LOADING, PLEASE WAIT...",
    "14:09:11 You have entered Lake Nerius.",
    "14:10:04 LOADING, PLEASE WAIT...",
    "14:10:13 You have entered Lake Nerius 4 (Refined).",
    "14:11:01 You have slain Discarded Experiment!",
    "14:13:11 You must wait 5 minutes between switching zones using /pickzone.  Remaining wait: 113 seconds.",
    "14:14:36 Corrupted Kedgespawn has been slain by Genekn!",
];

#[test]
fn the_wait_line_dates_the_pick_and_moves_the_kill_to_the_open_clock() {
    let lines = nov8(&DATED);
    let mut m = module();
    feed(&mut m, &lines[..10]);
    assert_eq!(
        clocks(&m, EXPERIMENT),
        [clock("+4 [instance 81]", "14:11:01", 2)],
        "as the zone line reads"
    );
    feed(&mut m, &lines[10..]);
    assert_eq!(zone(&m), OPEN4);
    assert_eq!(
        clocks(&m, EXPERIMENT),
        [
            clock("+4", "14:11:01", 1),
            clock("+4 [instance 81]", "14:06:15", 1)
        ]
    );
    assert_eq!(
        clocks(&m, KEDGE),
        [
            clock("+4", "14:14:36", 1),
            clock("+4 [instance 81]", "14:08:42", 1)
        ]
    );
    // Out of the instance since 14:09:03's zone line, and still out.
    let inst = m
        .watch_rows(0)
        .into_iter()
        .find(|r| r.key == KEDGE && r.zone != OPEN4 && r.zone.starts_with(OPEN4));
    let inst = inst.expect("the instance's clock");
    assert_eq!(inst.away_since.map(|t| t - inst.base_ts), Some(29_000));
}

/// Instance 87: a pick refused in combat and tried again, then the same tier's line once more, which
/// only the open tier gives (out of an instance you land in the zone without a tier).
const REFUSED: [&str; 17] = [
    "17:13:16 Player Drywrought creating instance Lake Nerius 87.",
    "17:13:25 LOADING, PLEASE WAIT...",
    "17:13:38 You have entered Lake Nerius 4 (Refined).",
    "17:14:33 You have slain Discarded Experiment!",
    "17:16:39 You have slain Corrupted Kedgespawn!",
    "17:19:42 LOADING, PLEASE WAIT...",
    "17:19:51 You have entered Lake Nerius.",
    "17:23:24 You cannot use /pickzone while in combat.",
    "17:23:34 LOADING, PLEASE WAIT...",
    "17:23:43 You have entered Lake Nerius 4 (Refined).",
    "17:26:01 Discarded Experiment has been slain by Genekn!",
    "17:28:03 You have slain Corrupted Kedgespawn!",
    "17:28:48 LOADING, PLEASE WAIT...",
    "17:28:56 You have entered Lake Nerius 4 (Refined).",
    "17:29:47 You have slain Discarded Experiment!",
    "17:33:28 You have slain Corrupted Kedgespawn!",
    "17:33:38 LOADING, PLEASE WAIT...",
];

#[test]
fn a_refused_pick_tried_again_is_a_pick() {
    let mut m = module();
    feed(&mut m, &nov8(&REFUSED));
    assert_eq!(zone(&m), "Lake Nerius 4 (Refined) [instance 87]");
    assert_eq!(
        clocks(&m, EXPERIMENT),
        [
            clock("+4", "17:26:01", 1),
            clock("+4 [instance 87]", "17:29:47", 2)
        ]
    );
    assert_eq!(
        clocks(&m, KEDGE),
        [
            clock("+4", "17:28:03", 1),
            clock("+4 [instance 87]", "17:33:28", 2)
        ]
    );
}

/// The same without the refused line: the second +4 line alone proves the stay before it was open.
#[test]
fn the_same_tiers_line_again_is_the_step_into_the_instance() {
    let lines: Vec<String> = nov8(&REFUSED)
        .into_iter()
        .filter(|l| !l.contains("in combat"))
        .collect();
    let mut m = module();
    feed(&mut m, &lines);
    assert_eq!(zone(&m), "Lake Nerius 4 (Refined) [instance 87]");
    assert_eq!(
        clocks(&m, KEDGE),
        [
            clock("+4", "17:28:03", 1),
            clock("+4 [instance 87]", "17:33:28", 2)
        ]
    );
}

/// Four kills in one stay, 12:10 apart (made up, the owner's own gap): what the module needs to know
/// before a mob can prove a side.
const LEARNED: [&str; 5] = [
    "15:00:00 You have entered Lake Nerius 3 (Fused).",
    "15:01:00 You have slain Corrupted Kedgespawn!",
    "15:13:10 You have slain Corrupted Kedgespawn!",
    "15:25:20 You have slain Corrupted Kedgespawn!",
    "15:37:30 You have slain Corrupted Kedgespawn!",
];

/// Instance 88: nothing but the mobs says the +4 of 18:10:52 is the open one.
const MOB: [&str; 11] = [
    "18:05:19 Player Drywrought creating instance Lake Nerius 88.",
    "18:05:28 LOADING, PLEASE WAIT...",
    "18:05:43 You have entered Lake Nerius 4 (Refined).",
    "18:06:30 You have slain Discarded Experiment!",
    "18:08:37 You have slain Corrupted Kedgespawn!",
    "18:08:49 LOADING, PLEASE WAIT...",
    "18:08:57 You have entered Lake Nerius.",
    "18:10:43 LOADING, PLEASE WAIT...",
    "18:10:52 You have entered Lake Nerius 4 (Refined).",
    "18:11:56 You have slain Discarded Experiment!",
    "18:12:43 Ebonezer pierces Corrupted Kedgespawn for 171 points of damage.",
];

#[test]
fn a_mob_up_before_it_can_be_is_the_open_worlds_and_so_is_the_stay() {
    let mut m = module();
    feed(&mut m, &nov8(&LEARNED));
    let lines = nov8(&MOB);
    feed(&mut m, &lines[..10]);
    assert_eq!(
        zone(&m),
        "Lake Nerius 4 (Refined) [instance 88]",
        "the Experiment has taught nothing yet"
    );
    feed(&mut m, &lines[10..]);
    assert_eq!(zone(&m), OPEN4);
    // The kill before the proof moves too, and the instance's Kedgespawn still counts from 18:08:37.
    assert_eq!(
        clocks(&m, EXPERIMENT),
        [
            clock("+4", "18:11:56", 1),
            clock("+4 [instance 88]", "18:06:30", 1)
        ]
    );
    assert_eq!(
        clocks(&m, KEDGE),
        [clock("+4 [instance 88]", "18:08:37", 1)]
    );
}

/// Without what it learned, the mob proves nothing and the zone line's reading stands.
#[test]
fn a_mob_whose_respawn_is_not_known_proves_nothing() {
    let mut m = module();
    feed(&mut m, &nov8(&MOB));
    assert_eq!(zone(&m), "Lake Nerius 4 (Refined) [instance 88]");
}

/// Instance 88 made from the unsure +4 of 17:54:49: its zone line is the same one again and proves
/// nothing about the stay before it, and the old instance's clocks stay closed.
#[test]
fn creating_the_next_instance_proves_nothing_about_the_stay_before() {
    let mut m = module();
    feed(
        &mut m,
        &nov8(&[
            "17:13:16 Player Drywrought creating instance Lake Nerius 87.",
            "17:13:38 You have entered Lake Nerius 4 (Refined).",
            "17:43:50 You have slain Discarded Experiment!",
            "17:49:32 LOADING, PLEASE WAIT...",
            "17:49:41 You have entered Lake Nerius.",
            "17:54:40 LOADING, PLEASE WAIT...",
            "17:54:49 You have entered Lake Nerius 4 (Refined).",
            "17:55:50 You have slain Discarded Experiment!",
            "18:05:19 Player Drywrought creating instance Lake Nerius 88.",
            "18:05:28 LOADING, PLEASE WAIT...",
            "18:05:43 You have entered Lake Nerius 4 (Refined).",
            "18:06:30 You have slain Discarded Experiment!",
        ]),
    );
    assert_eq!(
        clocks(&m, EXPERIMENT),
        [clock("+4 [instance 88]", "18:06:30", 1)]
    );
}

/// Less than five minutes after a pick there is no other: the +4 of 18:18:40 is the instance, whatever
/// is up in it. The +3 of 18:16:11 can only be a pick.
#[test]
fn a_zone_line_too_soon_after_a_pick_is_the_step_into_the_instance() {
    let mut m = module();
    feed(&mut m, &nov8(&LEARNED));
    feed(&mut m, &nov8(&MOB));
    feed(
        &mut m,
        &nov8(&[
            "18:16:02 LOADING, PLEASE WAIT...",
            "18:16:11 You have entered Lake Nerius 3 (Fused).",
            "18:18:31 LOADING, PLEASE WAIT...",
            "18:18:40 You have entered Lake Nerius 4 (Refined).",
            "18:20:00 You have slain Corrupted Kedgespawn!",
        ]),
    );
    assert_eq!(zone(&m), "Lake Nerius 4 (Refined) [instance 88]");
}

/// The owner's Sebilis, 2026-12-08: a group mate's evacuation inside the instance is no step out.
#[test]
fn an_evacuation_inside_the_instance_stays_in_it() {
    let mut m = module();
    let lines: Vec<String> = [
        "[Tue Dec 08 17:00:15 2026] Player Drywrought creating instance The Ruins of Sebilis 272.",
        "[Tue Dec 08 17:00:33 2026] You have entered The Ruins of Sebilis.",
        "[Tue Dec 08 17:48:52 2026] Malkil begins casting Lesser Evacuate.",
        "[Tue Dec 08 17:48:54 2026] LOADING, PLEASE WAIT...",
        "[Tue Dec 08 17:49:03 2026] You have entered The Ruins of Sebilis.",
    ]
    .map(str::to_string)
    .to_vec();
    feed(&mut m, &lines);
    assert_eq!(zone(&m), "The Ruins of Sebilis [instance 272]");
}

/// A restart resumes from the saved state at any line, the unsure stay included.
#[test]
fn a_saved_state_goes_on_as_if_it_had_run_live() {
    for script in [
        nov8(&DATED),
        nov8(&REFUSED),
        [nov8(&LEARNED), nov8(&MOB)].concat(),
    ] {
        let mut live = module();
        feed(&mut live, &script);
        for at in 1..script.len() {
            let mut before = module();
            feed(&mut before, &script[..at]);
            let mut saved = Vec::new();
            before.save_state(&mut saved).expect("saved");
            let mut resumed = module();
            resumed.restore_state(&saved).expect("restored");
            feed(&mut resumed, &script[at..]);
            assert_eq!(resumed.snapshot(), live.snapshot(), "cut at line {at}");
        }
    }
}

/// Loot after the proof is the open world's; a row already folded is never rewritten.
#[test]
fn loot_after_the_proof_is_the_open_worlds() {
    let mut lines = nov8(&DATED);
    lines.insert(
        10,
        nov8(&["14:11:04 --You have looted a Bone Chips from Discarded Experiment's corpse.--"])
            .remove(0),
    );
    lines.extend(nov8(&[
        "14:14:38 --You have looted a Cobalt Boots from Corrupted Kedgespawn's corpse.--",
    ]));
    let mut loot = LootModule::with_me(Some("Drywrought"));
    for e in events(&lines) {
        loot.on_event(&Event::from_json(&e).expect("a JSON object"), false);
    }
    let rows = loot.snapshot()["state"].clone();
    let place = |item: &str| {
        let row = rows
            .as_array()
            .unwrap()
            .iter()
            .find(|r| r["item"] == item)
            .unwrap()
            .clone();
        row["place"].as_str().unwrap_or_default().to_string()
    };
    assert_eq!(place("Bone Chips"), "instance");
    assert_eq!(place("Cobalt Boots"), "open");
}
