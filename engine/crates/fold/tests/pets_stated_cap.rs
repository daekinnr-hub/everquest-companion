//! Your own pet-limit line sets your summoned-pet cap (Rulers of Kunark, 2026-12-08). The lines are
//! the game client's own text (`eqstr_us.txt` 15790-15794, 15644, 15788) with the blanks filled,
//! built before any was logged (owner, 2026-12-08: "if we can get real data from eqstr_us.txt why
//! not?"). They are printed to you alone, so `allowed` is YOUR allowance; a group mate's guessed
//! pets keep the date's cap (`petcap.rs`). A stance, invocation or Arte line hands your cap back to
//! the date until the next limit line.
//!
//! Every name here is invented; the pet names come from the game's own pet-name table.

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::combat::{CombatEngine, RosterSnap, RosterSource, SnapshotOpts};
use fold::event::Event;
use serde_json::Value;

struct Group(Vec<String>);

impl RosterSource for Group {
    fn snap(&self) -> RosterSnap {
        RosterSnap::empty()
    }
    fn members(&self) -> Vec<String> {
        self.0.clone()
    }
    fn admitted(&self) -> Vec<String> {
        self.0.clone()
    }
}

const ME: &str = "Thornvale";

/// Fold `body` on launch day from noon Los Angeles time (past the 06:00 launch), one line a second,
/// with Orrinth in your group; the zone's rows as (kind, name, total), sorted.
fn rows(body: &[String]) -> Vec<(String, String, i64)> {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some(ME.to_string()),
    );
    let roster = Group(vec!["orrinth".to_string()]);
    let mut engine = CombatEngine::new();
    engine.set_player_name(ME);
    for (i, text) in body.iter().enumerate() {
        let raw = format!("[Tue Dec 08 12:{:02}:{:02} 2026] {text}", i / 60, i % 60);
        let mut ev = Ev::new();
        assert!(parser.parse_event(&raw, i as i64, &mut ev), "{raw}");
        let ev = Event::from_json(ev.finish()).expect("a JSON object");
        engine.on_event(&ev, false, Some(&roster));
    }
    let opts = SnapshotOpts {
        selected_id: Some("zone".to_string()),
        ..SnapshotOpts::full()
    };
    let snap: Value = engine.snapshot(0, &opts, Some(&roster));
    let mut out: Vec<(String, String, i64)> = (snap["selected"]["entities"].as_array())
        .expect("entities")
        .iter()
        .map(|r| {
            (
                r["kind"].as_str().unwrap().to_string(),
                r["name"].as_str().unwrap().to_string(),
                r["total"].as_i64().unwrap(),
            )
        })
        .collect();
    out.sort();
    out
}

fn claims(pet: &str) -> String {
    format!("{pet} says, 'My leader is {ME}.'")
}

fn hits(pet: &str, amount: i64) -> String {
    format!("{pet} bites a gnoll for {amount} points of damage.")
}

const I_ENGAGE: &str = "You slash a gnoll for 50 points of damage.";
const NAMES: [&str; 4] = ["Kabantik", "Lonekn", "Vasarer", "Zibobab"];

/// `lead` lines, then the four pets claimed in order, then each swings once (10, 20, 30, 40).
fn four_claims(lead: &[&str]) -> Vec<String> {
    let mut lines: Vec<String> = lead.iter().map(|l| l.to_string()).collect();
    lines.push(I_ENGAGE.to_string());
    lines.extend(NAMES.iter().map(|n| claims(n)));
    lines.extend((NAMES.iter().zip(1..)).map(|(n, i)| hits(n, 10 * i)));
    lines
}

/// Your pets' names in the zone's rows, sorted.
fn my_pets(rows: &[(String, String, i64)]) -> Vec<&str> {
    (rows.iter())
        .filter(|(kind, _, _)| kind == "pet")
        .map(|(_, name, _)| name.as_str())
        .collect()
}

#[test]
fn without_a_limit_line_the_dates_three_hold() {
    let rows = rows(&four_claims(&[]));
    assert_eq!(my_pets(&rows), ["Lonekn", "Vasarer", "Zibobab"], "{rows:?}");
}

#[test]
fn a_stated_two_keeps_two() {
    // 15790
    let lead = ["You cannot have more pets: you have 2, and the Summoner Arte allows 2."];
    let rows = rows(&four_claims(&lead));
    assert_eq!(my_pets(&rows), ["Vasarer", "Zibobab"], "{rows:?}");
    assert!(
        rows.contains(&(
            "other".to_string(),
            "Pet (Lonekn) - owner unknown".to_string(),
            20
        )),
        "{rows:?}"
    );
}

#[test]
fn a_stated_four_keeps_four() {
    // 15793
    let lead = ["You cannot have more pets: you have 4, and you can have 4 (3 from the Summoner Arte, 1 from your spells and abilities)."];
    let rows = rows(&four_claims(&lead));
    assert_eq!(
        my_pets(&rows),
        ["Kabantik", "Lonekn", "Vasarer", "Zibobab"],
        "{rows:?}"
    );
}

#[test]
fn a_stated_one_is_one_pet_at_a_time() {
    // 15792
    let lead = ["You cannot have more pets: you have 1, and your spells and abilities allow 1."];
    let rows = rows(&four_claims(&lead));
    assert_eq!(my_pets(&rows), ["Zibobab"], "{rows:?}");
}

#[test]
fn an_arte_or_invocation_line_hands_the_cap_back_to_the_date() {
    for change in [
        "You enact the summoner arte.",                   // 15644
        "You cease the arte.",                            // 15638
        "You begin reciting the bifurcation invocation.", // 15788
    ] {
        let lead = [
            "You cannot have more pets: you have 1, and Bifurcation allows 1.",
            change,
        ];
        let rows = rows(&four_claims(&lead));
        assert_eq!(
            my_pets(&rows),
            ["Lonekn", "Vasarer", "Zibobab"],
            "{change}: {rows:?}"
        );
    }
}

#[test]
fn your_limit_line_is_not_a_group_mates_cap() {
    // You are told one; Orrinth's three summons still explain three pets (the date's cap).
    let mut lines = vec![
        "You cannot have more pets: you have 1, and your spells and abilities allow 1.".to_string(),
    ];
    lines.extend((0..3).map(|_| "Orrinth begins casting Kintaz's Animation.".to_string()));
    lines.extend([I_ENGAGE, I_ENGAGE, I_ENGAGE].map(str::to_string));
    lines.extend(["Gonab", "Jenn", "Xibn"].map(|n| hits(n, 10)));
    let rows = rows(&lines);
    for pet in ["Gonab", "Jenn", "Xibn"] {
        let label = format!("Pet ({pet}) - Orrinth (guessed)");
        assert!(
            rows.contains(&("allyPet".to_string(), label, 10)),
            "{rows:?}"
        );
    }
}
