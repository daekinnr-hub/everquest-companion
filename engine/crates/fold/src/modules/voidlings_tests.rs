//! The owner's own lines (2026-08-17 to 2026-12-08), only the voidling's, his own and the game's.

use super::{instance_of, raid_of, voidling_sighting, VoidlingsModule, VOIDLINGS_CAP};
use crate::event::Event;
use crate::EqModule;
use serde_json::{json, Value};

fn feed(m: &mut VoidlingsModule, seq: i64, ts: i64, raw: &str) {
    let line = json!({ "kind": "unknown", "seq": seq, "ts": ts, "raw": raw });
    m.on_event(&Event::from_json(&line.to_string()).expect("object"), false);
}

fn zone(m: &mut VoidlingsModule, seq: i64, ts: i64, zone: &str) {
    let line = json!({ "kind": "zone", "seq": seq, "ts": ts, "raw": format!("[Tue Dec 08 13:30:00 2026] You have entered {zone}."), "zone": zone });
    m.on_event(&Event::from_json(&line.to_string()).expect("object"), false);
}

fn rows(m: &VoidlingsModule) -> Value {
    m.snapshot()["state"].clone()
}

const HAIL: &str = "[Sun Aug 17 20:11:02 2026] You say, 'Hail, voidling'";
const GREET: &str = "[Sun Aug 17 20:11:02 2026] Voidling says, 'Ah, another who thinks themselves a Legend. Do you truly believe you are immune to the possibility of fracturing space and time and unleashing the Void? Only you can accept the risk and the [danger]...'";
const HUBRIS: &str = "[Sun Aug 17 20:11:04 2026] Voidling says, 'Your hubris risks our very reality itself.'";
const TASK: &str = "[Sun Aug 17 20:11:05 2026] You have been assigned the task 'Potential of the Void - Master Yael - Weekly'.";
const AVAILABLE: &str = "[Sun Aug 17 20:11:05 2026] The Ruins of Old Paineel - Group is now available to you.";

#[test]
fn the_lines_that_are_sightings() {
    assert!(voidling_sighting("You say, 'Hail, voidling'"));
    assert!(voidling_sighting("You say, 'Hail, Voidling'"));
    assert!(voidling_sighting(
        "Voidling says, 'Your hubris risks our very reality itself.'"
    ));
    assert!(voidling_sighting(
        "Voidling regards you indifferently -- what would you like your tombstone to say? (Lvl: 99)"
    ));
    // Chat naming a voidling is never one (owner: no app data from chat), nor another player's hail.
    assert!(!voidling_sighting(
        "Fennix tells General:1, 'Found a voidling in the middle of TD. I assume that's for Fayd?'"
    ));
    assert!(!voidling_sighting("Malkil says, 'Hail, voidling'"));
    assert!(!voidling_sighting("You tell your party, 'voidling is here'"));
    assert!(!voidling_sighting("You say, 'danger'"));
}

#[test]
fn the_raid_and_the_instance_lines() {
    assert_eq!(raid_of("You have been assigned the task 'Potential of the Void - Lord Nagafen - Weekly'."), Some("Lord Nagafen"));
    assert_eq!(raid_of("You have been assigned the task 'Hunt for the Grimling'."), None);
    // Kunark raids, real lines from the owner's log (2026-12-09/10).
    assert_eq!(raid_of("You have been assigned the task 'Fragment of the Void - Drusella Sathir - Weekly'."), Some("Drusella Sathir"));
    assert_eq!(raid_of("You have been assigned the task 'Fragment of the Void - Guardians of the Peak - Weekly'."), Some("Guardians of the Peak"));
    assert_eq!(raid_of("You have been assigned the task 'Fragment of the Void - Trakanon - Weekly'."), Some("Trakanon"));
    assert_eq!(
        instance_of("The Plane of Hate - Group is now available to you."),
        Some("The Plane of Hate - Group")
    );
    assert_eq!(instance_of("You are now available to you"), None);
}

/// Paineel, 2026-08-17: hail, greeting, danger, the task and the instance, one visit.
#[test]
fn a_hail_and_danger_file_one_visit_with_its_raid() {
    let mut m = VoidlingsModule::new();
    zone(&mut m, 0, 1_000, "Paineel");
    feed(&mut m, 1, 10_000, HAIL);
    feed(&mut m, 2, 10_000, GREET);
    feed(&mut m, 3, 11_000, "[Sun Aug 17 20:11:03 2026] You say, 'danger'");
    feed(&mut m, 4, 12_000, HUBRIS);
    feed(&mut m, 5, 13_000, TASK);
    feed(&mut m, 6, 13_000, AVAILABLE);
    assert_eq!(
        rows(&m),
        json!([{ "zone": "Paineel", "ts": 10_000, "last": 12_000, "n": 3, "raid": "Master Yael", "instance": "The Ruins of Old Paineel - Group" }])
    );
    assert_eq!(m.published_seq(), Some(7));
}

/// The nearest `/loc` within two minutes places the visit, before or after; a later one far off does not.
#[test]
fn the_nearest_loc_within_two_minutes_places_it() {
    let mut m = VoidlingsModule::new();
    zone(&mut m, 0, 0, "Nagafen's Lair");
    feed(&mut m, 1, 1_000, "[Sat Aug 22 21:00:01 2026] Your Location is -100.00, 200.00, 3.50");
    feed(&mut m, 2, 100_000, HAIL);
    feed(&mut m, 3, 130_000, "[Sat Aug 22 21:02:10 2026] Your Location is 1497.82, -235.19, -68.35");
    feed(&mut m, 4, 400_000, "[Sat Aug 22 21:06:40 2026] Your Location is 9.00, 9.00, 9.00");
    let r = rows(&m);
    assert_eq!(r[0]["loc"], json!([1497.82, -235.19, -68.35]));
    assert_eq!(r[0]["locTs"], json!(130_000));
}

/// A `/loc` more than two minutes before is not this voidling's spot.
#[test]
fn a_stale_loc_is_not_taken() {
    let mut m = VoidlingsModule::new();
    zone(&mut m, 0, 0, "The Feerrott");
    feed(&mut m, 1, 1_000, "[Wed Aug 20 19:00:01 2026] Your Location is 1.00, 2.00, 3.00");
    feed(&mut m, 2, 200_000, HAIL);
    assert_eq!(rows(&m)[0].get("loc"), None);
}

/// Another zone, or the same zone over ten minutes later, is a new visit; a task long after is no raid.
#[test]
fn zones_and_gaps_split_visits() {
    let mut m = VoidlingsModule::new();
    zone(&mut m, 0, 0, "The Oasis of Marr");
    feed(&mut m, 1, 1_000, HAIL);
    zone(&mut m, 2, 2_000, "The Feerrott");
    feed(&mut m, 3, 3_000, HAIL);
    feed(&mut m, 4, 3_000 + 11 * 60_000, HAIL);
    feed(&mut m, 5, 3_000 + 20 * 60_000, TASK);
    let r = rows(&m);
    let zones: Vec<&str> = r.as_array().unwrap().iter().map(|v| v["zone"].as_str().unwrap()).collect();
    assert_eq!(zones, vec!["The Oasis of Marr", "The Feerrott", "The Feerrott"]);
    assert_eq!(r[2].get("raid"), None);
}

/// The voidling inside the instance asks `[leave]`: that visit is `inside`.
#[test]
fn the_voidling_inside_the_raid_is_marked() {
    let mut m = VoidlingsModule::new();
    zone(&mut m, 0, 0, "Nagafen's Lair - Group 4 (Refined)");
    feed(&mut m, 1, 1_000, "[Tue Nov 24 21:40:00 2026] Voidling says, 'Ah, time to [leave]?'");
    assert_eq!(rows(&m)[0]["inside"], json!(true));
}

/// No zone line yet: nowhere to file it. A rebirth keeps the rows.
#[test]
fn no_zone_no_row_and_a_rebirth_keeps_rows() {
    let mut m = VoidlingsModule::new();
    feed(&mut m, 1, 1_000, HAIL);
    assert_eq!(rows(&m), json!([]));
    zone(&mut m, 2, 2_000, "The Field of Bone");
    feed(&mut m, 3, 3_000, HAIL);
    let epoch = json!({ "kind": "epoch", "seq": 4, "ts": 4_000, "raw": "e" });
    m.on_event(&Event::from_json(&epoch.to_string()).expect("object"), false);
    assert_eq!(rows(&m).as_array().unwrap().len(), 1);
}

#[test]
fn bounded_to_the_newest_visits() {
    let mut m = VoidlingsModule::new();
    zone(&mut m, 0, 0, "Paineel");
    for i in 0..(VOIDLINGS_CAP as i64 + 3) {
        feed(&mut m, i + 1, (i + 1) * 20 * 60_000, HAIL);
    }
    let r = rows(&m);
    assert_eq!(r.as_array().unwrap().len(), VOIDLINGS_CAP);
    assert_eq!(r[0]["ts"], json!(4 * 20 * 60_000));
}

/// Veeshan's Peak, 2026-12-11 (the owner's log): a hail and the greeting, no `danger`, then the key on the key ring
/// and the instance. The voidling did not open it, so the visit names no instance.
#[test]
fn an_instance_the_voidling_did_not_take_is_not_its_own() {
    let mut m = VoidlingsModule::new();
    zone(&mut m, 0, 0, "The Skyfire Mountains");
    feed(&mut m, 1, 1_000, "[Fri Dec 11 00:14:03 2026] You say, 'Hail, voidling'");
    feed(&mut m, 2, 1_000, GREET);
    feed(&mut m, 3, 7_000, "[Fri Dec 11 00:14:09 2026] Defiled Key to the Peak has been added to your key ring.");
    feed(&mut m, 4, 27_000, "[Fri Dec 11 00:14:29 2026] Veeshan's Peak - Group is now available to you.");
    assert_eq!(rows(&m)[0].get("instance"), None);
    // the next visit's danger is taken, and its instance is that visit's
    feed(&mut m, 5, 3_000_000, GREET);
    feed(&mut m, 6, 3_002_000, HUBRIS);
    feed(&mut m, 7, 3_005_000, "[Fri Dec 11 22:56:11 2026] The Skyfire Mountains - Group is now available to you.");
    assert_eq!(rows(&m)[1]["instance"], json!("The Skyfire Mountains - Group"));
}
