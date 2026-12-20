//! `progression`'s Leveling guide columns (owner, 2026-11-28): crawl completions and token task
//! lines, the XP event bonus bit, and every credited kill's name and joined experience.

use fold::event::Event;
use fold::modules::progression::ProgressionModule;
use fold::EqModule;
use serde_json::{json, Value};

fn fold(lines: &[&str]) -> Value {
    let mut m = ProgressionModule::new();
    for line in lines {
        m.on_event(&Event::from_json(line).expect("object"), false);
    }
    m.snapshot()["state"].clone()
}

#[test]
fn crawl_completions_and_token_steps_are_columns() {
    let s = fold(&[
        r#"{"kind":"zone","seq":0,"ts":1000,"raw":"[x] You have entered Kedge Keep.","zone":"Kedge Keep"}"#,
        r#"{"kind":"crawlToken","seq":1,"ts":2000,"raw":"[x] You have been assigned the task 'Dungeon Crawler's Reincarnation Token'.","step":"assigned"}"#,
        r#"{"kind":"crawlDone","seq":2,"ts":9000,"raw":"[x] You have completed the Dungeon Crawl and earned reward loot!"}"#,
        r#"{"kind":"crawlToken","seq":3,"ts":9000,"raw":"[x] Your task 'Dungeon Crawler's Reincarnation Token' has been updated.","step":"updated"}"#,
        r#"{"kind":"itemReceived","seq":4,"ts":9000,"raw":"[x] You have been given: Dungeon Crawlers Reincarnation Token","item":"Dungeon Crawlers Reincarnation Token","via":"given"}"#,
        r#"{"kind":"itemReceived","seq":5,"ts":9500,"raw":"[x] You have been given: Encoded Missive","item":"Encoded Missive","via":"given"}"#,
    ]);
    assert_eq!(s["crawlTs"], json!([9000]));
    assert_eq!(s["tokenTs"], json!([2000, 9000, 9000]));
    assert_eq!(s["tokenStep"], json!(["assigned", "updated", "given"]));
    assert!(s.get("voidTs").is_none(), "no void mote given: no column");
}

#[test]
fn each_void_mote_given_is_a_row() {
    let s = fold(&[
        r#"{"kind":"itemReceived","seq":1,"ts":4000,"raw":"[x] You have been given: Void-Touched Potential","item":"Void-Touched Potential","via":"given"}"#,
        r#"{"kind":"itemReceived","seq":2,"ts":5000,"raw":"[x] You have been given: Encoded Missive","item":"Encoded Missive","via":"given"}"#,
        r#"{"kind":"itemReceived","seq":3,"ts":7000,"raw":"[x] You have been given: Void-Touched Potential","item":"Void-Touched Potential","via":"given"}"#,
    ]);
    assert_eq!(s["voidTs"], json!([4000, 7000]));
}

/// The owner's lines of Dec 1 (an old raid: the given line in the same second) and Dec 15, 2026 (Kunark: no given line,
/// and Veeshan's Peak's task updated once a dragon).
#[test]
fn the_weekly_raid_tasks_lines_are_columns() {
    let s = fold(&[
        r#"{"kind":"unknown","seq":1,"ts":1000,"raw":"[Tue Dec 01 20:30:25 2026] You have been assigned the task 'Potential of the Void - Master Yael - Weekly'."}"#,
        r#"{"kind":"unknown","seq":2,"ts":2000,"raw":"[Tue Dec 01 20:34:34 2026] Your task 'Potential of the Void - Master Yael - Weekly' has been updated."}"#,
        r#"{"kind":"itemReceived","seq":3,"ts":2000,"raw":"[Tue Dec 01 20:34:34 2026] You have been given: Void-Touched Potential","item":"Void-Touched Potential","via":"given"}"#,
        r#"{"kind":"unknown","seq":4,"ts":3000,"raw":"[Tue Dec 15 18:25:01 2026] You have been assigned the task 'Fragment of the Void - Veeshans Guardians - Weekly'."}"#,
        r#"{"kind":"unknown","seq":5,"ts":4000,"raw":"[Tue Dec 15 18:44:35 2026] Your task 'Fragment of the Void - Veeshans Guardians - Weekly' has been updated."}"#,
        r#"{"kind":"unknown","seq":6,"ts":5000,"raw":"[Tue Dec 15 18:49:12 2026] Your task 'Fragment of the Void - Veeshans Guardians - Weekly' has been updated."}"#,
        r#"{"kind":"unknown","seq":7,"ts":6000,"raw":"[Sun Dec 13 12:00:00 2026] Your task 'Alchemical Solution' has been updated."}"#,
    ]);
    let yael = "Potential of the Void - Master Yael - Weekly";
    let peak = "Fragment of the Void - Veeshans Guardians - Weekly";
    assert_eq!(s["raidTs"], json!([1000, 2000, 3000, 4000, 5000]));
    assert_eq!(s["raidTask"], json!([yael, yael, peak, peak, peak]));
    assert_eq!(
        s["raidStep"],
        json!(["assigned", "updated", "assigned", "updated", "updated"])
    );
    assert_eq!(s["voidTs"], json!([2000]));
}

#[test]
fn a_bonus_line_sets_bit_4_and_the_old_bits_keep_their_meaning() {
    let s = fold(&[
        r#"{"kind":"expGain","seq":0,"ts":1000,"raw":"[x] You gain experience (with a bonus)! (2.5%)","party":false,"pct":2.5,"bonus":true}"#,
        r#"{"kind":"expGain","seq":1,"ts":2000,"raw":"[x] You gain party experience (with a bonus)!","party":true,"bonus":true}"#,
        r#"{"kind":"expGain","seq":2,"ts":3000,"raw":"[x] You gain experience! (1.5%)","party":false,"pct":1.5}"#,
    ]);
    assert_eq!(s["expFlag"], json!([4, 7, 0]));
}

#[test]
fn every_credited_kill_keeps_its_name_by_index_and_its_joined_experience() {
    let s = fold(&[
        r#"{"kind":"zone","seq":0,"ts":500,"raw":"[x] You have entered Befallen.","zone":"Befallen"}"#,
        r#"{"kind":"expGain","seq":1,"ts":1000,"raw":"[x] You gain experience! (2.5%)","party":false,"pct":2.5}"#,
        r#"{"kind":"death","seq":2,"ts":1000,"raw":"[x] You have slain a skeleton!","name":"a skeleton","bySelf":true}"#,
        r#"{"kind":"death","seq":3,"ts":5000,"raw":"[x] You have slain a ghoul!","name":"a ghoul","bySelf":true}"#,
        r#"{"kind":"expGain","seq":4,"ts":9000,"raw":"[x] You gain party experience (with a bonus)! (1.25%)","party":true,"pct":1.25,"bonus":true}"#,
        r#"{"kind":"death","seq":5,"ts":9000,"raw":"[x] You have slain a skeleton!","name":"a skeleton","bySelf":true}"#,
        r#"{"kind":"death","seq":6,"ts":9500,"raw":"[x] a rat has been slain by Bob!","name":"a rat","killer":"Bob"}"#,
    ]);
    assert_eq!(s["killNames"], json!(["a skeleton", "a ghoul"]));
    assert_eq!(s["killName"], json!([0, 1, 0]));
    assert_eq!(s["killExpPct"], json!([2.5, -1.0, 1.25]));
    assert_eq!(s["killExpFlag"], json!([0, -1, 6]));
    assert!(s.get("killNameAt").is_none());
}

/// R3 (owner, 2026-12-05: "match by the mob's level from /con"): a kill takes the level of the
/// latest con of that mob (any case) in the same zone stay, within five minutes, else -1.
#[test]
fn a_kill_takes_the_level_of_its_mobs_latest_con_in_the_zone_stay() {
    let con = |seq: u32, ts: i64, mob: &str, level: u32| {
        format!(
            r#"{{"kind":"consider","seq":{seq},"ts":{ts},"raw":"x","mob":"{mob}","rare":false,"level":{level},"faction":"scowls","difficulty":"looks like an even fight."}}"#
        )
    };
    let slain = |seq: u32, ts: i64, name: &str| {
        format!(
            r#"{{"kind":"death","seq":{seq},"ts":{ts},"raw":"x","name":"{name}","bySelf":true}}"#
        )
    };
    let zone = |seq: u32, ts: i64| {
        format!(
            r#"{{"kind":"zone","seq":{seq},"ts":{ts},"raw":"x","zone":"The Lair of the Splitpaw"}}"#
        )
    };
    let lines = [
        zone(0, 0),
        con(1, 1_000, "A gnoll prisoner", 25),
        con(2, 2_000, "a Tesch Mas Gnoll", 30),
        slain(3, 60_000, "a gnoll prisoner"), // its own con: 25
        con(4, 61_000, "a Tesch Mas Gnoll", 31),
        slain(5, 90_000, "a Tesch Mas Gnoll"), // the latest con of that name: 31
        slain(6, 500_000, "a gnoll prisoner"), // the con is over five minutes old
        slain(7, 500_001, "a Rosch Mas Gnoll"), // never conned
        con(8, 600_000, "a gnoll prisoner", 26),
        zone(9, 601_000),
        slain(10, 602_000, "a gnoll prisoner"), // a zone line in between
    ];
    let refs: Vec<&str> = lines.iter().map(String::as_str).collect();
    let s = fold(&refs);
    assert_eq!(s["killConLevel"], json!([25, 31, -1, -1, -1]));
}

#[test]
fn every_item_arrival_without_a_corpse_is_a_got_row_and_a_currency_buy_a_spend_row() {
    let s = fold(&[
        r#"{"kind":"itemReceived","seq":1,"ts":1000,"raw":"[x] You have been given: Void-Touched Potential","item":"Void-Touched Potential","via":"given"}"#,
        r#"{"kind":"itemReceived","seq":2,"ts":2000,"raw":"[x] Token of Reclamation has been placed in your inventory!","item":"Token of Reclamation","via":"inventory"}"#,
        r#"{"kind":"itemReceived","seq":3,"ts":3000,"raw":"[x] You have fashioned the items together to create something new: Silver Malachite Ring.","item":"Silver Malachite Ring","via":"fashioned"}"#,
        r#"{"kind":"itemReceived","seq":4,"ts":4000,"raw":"[x] You have received a new parcel delivery containing 2 Bone Chips from Rokky!","item":"Bone Chips","via":"parcel","count":2,"npc":"Rokky"}"#,
        r#"{"kind":"itemReceived","seq":5,"ts":5000,"raw":"[x] You receive Bixie Stinger from Klok Lagnoz for the 1 Token of Reclamation.","item":"Bixie Stinger","via":"bought","npc":"Klok Lagnoz","source":"Token of Reclamation","amount":1}"#,
    ]);
    assert_eq!(
        s["gotTs"],
        json!([1000, 2000, 4000, 5000]),
        "a combine is the crafting module's"
    );
    assert_eq!(
        s["gotItem"],
        json!([
            "Void-Touched Potential",
            "Token of Reclamation",
            "Bone Chips",
            "Bixie Stinger"
        ])
    );
    assert_eq!(
        s["gotVia"],
        json!(["given", "inventory", "parcel", "bought"])
    );
    assert_eq!(s["gotCount"], json!([1, 1, 2, 1]));
    assert_eq!(s["spendTs"], json!([5000]));
    assert_eq!(s["spendCurrency"], json!(["Token of Reclamation"]));
    assert_eq!(s["spendAmount"], json!([1]));
    assert_eq!(s["voidTs"], json!([1000]), "the void column is unchanged");
}
