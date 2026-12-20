//! Several summoned pets per player from Rulers of Kunark (2026-12-08 14:00 UTC), a best guess built before
//! any multi-pet line was seen (owner, relayed 2026-12-02: "make your best guess. We'll fix it on
//! go-live day."; Kunark readiness plan item 17; requirements/pet-rules.md).
//!
//! The switch is each line's own time (`petcap.rs`). Before launch a claim retires your earlier
//! summoned pet, as it always has. From launch it retires nothing until you would hold more
//! than `KUNARK_SUMMONED_PET_CAP`; then the pet seen least lately goes. A pet's death still retires
//! that pet alone. A group mate's guessed summons follow the same rule.
//!
//! Every name here is invented. The pet names are built from the game's own pet-name table
//! (`eqlog::names::is_summoned_pet_name`); the line shapes are the ones the parser already reads.

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::combat::petcap::KUNARK_SUMMONED_PET_CAP;
use fold::combat::{CombatEngine, RosterSnap, RosterSource, SnapshotOpts};
use fold::event::Event;
use serde_json::Value;

/// A roster that admitted the names it holds.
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

/// Fold `body` (lines without their stamp) on `day` (`Mon Dec 07` or `Tue Dec 08`), one line a
/// second from noon Los Angeles time (Dec 8 noon PST is past the 06:00 PST launch), with Orrinth
/// and Quessa in your group. Returns the zone's rows as (kind, name, total), sorted.
fn rows_on(day: &str, body: &[&str]) -> Vec<(String, String, i64)> {
    let lines: Vec<String> = body
        .iter()
        .enumerate()
        .map(|(i, text)| format!("[{day} 12:{:02}:{:02} 2026] {text}", i / 60, i % 60))
        .collect();
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some(ME.to_string()),
    );
    let roster = Group(vec!["orrinth".to_string(), "quessa".to_string()]);
    let mut engine = CombatEngine::new();
    engine.set_player_name(ME);
    for (seq, raw) in lines.iter().enumerate() {
        let mut ev = Ev::new();
        assert!(parser.parse_event(raw, seq as i64, &mut ev), "{raw}");
        let ev = Event::from_json(ev.finish()).expect("a JSON object");
        engine.on_event(&ev, false, Some(&roster));
    }
    let opts = SnapshotOpts {
        selected_id: Some("zone".to_string()),
        ..SnapshotOpts::full()
    };
    let snap: Value = engine.snapshot(0, &opts, Some(&roster));
    let mut rows: Vec<(String, String, i64)> = (snap["selected"]["entities"].as_array())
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
    rows.sort();
    rows
}

const EVE: &str = "Mon Dec 07";
const LAUNCH: &str = "Tue Dec 08";

fn row(kind: &str, name: &str, total: i64) -> (String, String, i64) {
    (kind.to_string(), name.to_string(), total)
}

fn claims(pet: &str) -> String {
    format!("{pet} says, 'My leader is {ME}.'")
}

fn hits(pet: &str, amount: i64) -> String {
    format!("{pet} bites a gnoll for {amount} points of damage.")
}

const I_ENGAGE: &str = "You slash a gnoll for 50 points of damage.";

/// Your pets in the zone's rows: (name, total), sorted.
fn my_pets(rows: &[(String, String, i64)]) -> Vec<(String, i64)> {
    (rows.iter())
        .filter(|(kind, _, _)| kind == "pet")
        .map(|(_, name, total)| (name.clone(), *total))
        .collect()
}

fn pets(list: &[(&str, i64)]) -> Vec<(String, i64)> {
    list.iter().map(|(n, t)| (n.to_string(), *t)).collect()
}

/// Two pets claimed, each swings, then the first swings again.
fn two_pets() -> Vec<String> {
    vec![
        I_ENGAGE.to_string(),
        claims("Kabantik"),
        hits("Kabantik", 10),
        claims("Lonekn"),
        hits("Lonekn", 20),
        hits("Kabantik", 30),
    ]
}

fn strs(lines: &[String]) -> Vec<&str> {
    lines.iter().map(String::as_str).collect()
}

#[test]
fn before_launch_a_second_claim_retires_the_first_as_it_always_has() {
    let rows = rows_on(EVE, &strs(&two_pets()));
    assert_eq!(
        my_pets(&rows),
        pets(&[("Kabantik", 10), ("Lonekn", 20)]),
        "{rows:?}"
    );
    // The retired pet's later swing is no longer yours: it lands on a row of its own.
    assert!(
        rows.contains(&row("other", "Pet (Kabantik) - owner unknown", 30)),
        "{rows:?}"
    );
}

#[test]
fn from_launch_two_pets_are_both_yours() {
    let rows = rows_on(LAUNCH, &strs(&two_pets()));
    assert_eq!(
        my_pets(&rows),
        pets(&[("Kabantik", 40), ("Lonekn", 20)]),
        "{rows:?}"
    );
    assert!(rows.iter().all(|(kind, _, _)| kind != "other"), "{rows:?}");
}

#[test]
fn from_launch_three_pets_are_all_yours() {
    let mut lines = two_pets();
    lines.extend([claims("Vasarer"), hits("Vasarer", 5), hits("Lonekn", 1)]);
    let rows = rows_on(LAUNCH, &strs(&lines));
    assert_eq!(
        my_pets(&rows),
        pets(&[("Kabantik", 40), ("Lonekn", 21), ("Vasarer", 5)]),
        "{rows:?}"
    );
}

#[test]
fn from_launch_a_pets_death_retires_that_pet_alone() {
    let mut lines = two_pets();
    lines.extend([
        "Kabantik has been slain by a gnoll!".to_string(),
        hits("Lonekn", 7),
        // A later pet of the dead one's name is nobody's until it says whose.
        hits("Kabantik", 9),
    ]);
    let rows = rows_on(LAUNCH, &strs(&lines));
    assert_eq!(
        my_pets(&rows),
        pets(&[("Kabantik", 40), ("Lonekn", 27)]),
        "{rows:?}"
    );
    assert!(
        rows.contains(&row("other", "Pet (Kabantik) - owner unknown", 9)),
        "{rows:?}"
    );
}

#[test]
fn from_launch_a_claim_past_the_cap_retires_the_pet_seen_least_lately() {
    assert_eq!(KUNARK_SUMMONED_PET_CAP, 3);
    let lines = [
        I_ENGAGE.to_string(),
        claims("Kabantik"),
        claims("Lonekn"),
        claims("Vasarer"),
        // Kabantik swings: Lonekn is now the one seen least lately.
        hits("Kabantik", 1),
        claims("Zibobab"),
        hits("Lonekn", 2),
        hits("Vasarer", 3),
        hits("Zibobab", 4),
        hits("Kabantik", 5),
    ];
    let rows = rows_on(LAUNCH, &strs(&lines));
    assert_eq!(
        my_pets(&rows),
        pets(&[("Kabantik", 6), ("Vasarer", 3), ("Zibobab", 4)]),
        "{rows:?}"
    );
    assert!(
        rows.contains(&row("other", "Pet (Lonekn) - owner unknown", 2)),
        "{rows:?}"
    );
}

#[test]
fn from_launch_the_same_name_claimed_again_is_the_same_pet_and_counts_as_seen() {
    let lines = [
        I_ENGAGE.to_string(),
        claims("Kabantik"),
        claims("Lonekn"),
        claims("Kabantik"),
        claims("Vasarer"),
        claims("Zibobab"),
        hits("Kabantik", 1),
        hits("Lonekn", 2),
    ];
    let rows = rows_on(LAUNCH, &strs(&lines));
    // One Kabantik row (no "Kabantik (2)"), kept; Lonekn, seen least lately, made room.
    assert_eq!(my_pets(&rows), pets(&[("Kabantik", 1)]), "{rows:?}");
    assert!(
        rows.contains(&row("other", "Pet (Lonekn) - owner unknown", 2)),
        "{rows:?}"
    );
}

#[test]
fn from_launch_a_zone_line_keeps_every_summoned_pet() {
    let mut lines = two_pets();
    lines.extend([
        "LOADING, PLEASE WAIT...".to_string(),
        "You have entered The Overthere.".to_string(),
        I_ENGAGE.to_string(),
        hits("Kabantik", 3),
        hits("Lonekn", 4),
    ]);
    let rows = rows_on(LAUNCH, &strs(&lines));
    assert_eq!(
        my_pets(&rows),
        pets(&[("Kabantik", 3), ("Lonekn", 4)]),
        "{rows:?}"
    );
}

const ORRINTH_SUMMONS: &str = "Orrinth begins casting Kintaz's Animation.";

/// Orrinth summons, the pet fights, then a second summon and a second pet, then the first again.
fn guessed_two() -> Vec<String> {
    vec![
        ORRINTH_SUMMONS.to_string(),
        I_ENGAGE.to_string(),
        I_ENGAGE.to_string(),
        I_ENGAGE.to_string(),
        hits("Gonab", 10),
        ORRINTH_SUMMONS.to_string(),
        I_ENGAGE.to_string(),
        I_ENGAGE.to_string(),
        I_ENGAGE.to_string(),
        hits("Jenn", 20),
        hits("Gonab", 30),
    ]
}

#[test]
fn before_launch_a_group_mates_second_guessed_pet_ends_the_first_guess() {
    let rows = rows_on(EVE, &strs(&guessed_two()));
    assert!(
        rows.contains(&row("allyPet", "Pet (Jenn) - Orrinth (guessed)", 20)),
        "{rows:?}"
    );
    assert!(
        rows.contains(&row("allyPet", "Pet (Gonab) - Orrinth (guessed)", 10)),
        "{rows:?}"
    );
    assert!(
        rows.contains(&row("other", "Pet (Gonab) - owner unknown", 30)),
        "{rows:?}"
    );
}

#[test]
fn from_launch_a_group_mates_second_guessed_pet_is_added() {
    let rows = rows_on(LAUNCH, &strs(&guessed_two()));
    assert!(
        rows.contains(&row("allyPet", "Pet (Jenn) - Orrinth (guessed)", 20)),
        "{rows:?}"
    );
    assert!(
        rows.contains(&row("allyPet", "Pet (Gonab) - Orrinth (guessed)", 40)),
        "{rows:?}"
    );
    assert!(rows.iter().all(|(kind, _, _)| kind != "other"), "{rows:?}");
}

/// Summons cast back to back at camp, then the pets join the fight one after another.
fn camp_summons(count: usize, names: &[&str]) -> Vec<String> {
    let mut lines: Vec<String> = (0..count).map(|_| ORRINTH_SUMMONS.to_string()).collect();
    lines.extend([I_ENGAGE, I_ENGAGE, I_ENGAGE].map(str::to_string));
    lines.extend(names.iter().map(|n| hits(n, 10)));
    lines
}

#[test]
fn before_launch_summons_back_to_back_explain_one_pet() {
    let rows = rows_on(EVE, &strs(&camp_summons(3, &["Gonab", "Jenn", "Xibn"])));
    assert!(
        rows.contains(&row("allyPet", "Pet (Gonab) - Orrinth (guessed)", 10)),
        "{rows:?}"
    );
    assert!(
        rows.contains(&row("other", "Pet (Jenn) - owner unknown", 10)),
        "{rows:?}"
    );
}

#[test]
fn from_launch_summons_back_to_back_explain_a_pet_each() {
    let rows = rows_on(LAUNCH, &strs(&camp_summons(3, &["Gonab", "Jenn", "Xibn"])));
    for pet in ["Gonab", "Jenn", "Xibn"] {
        let label = format!("Pet ({pet}) - Orrinth (guessed)");
        assert!(rows.contains(&row("allyPet", &label, 10)), "{rows:?}");
    }
}

#[test]
fn from_launch_a_group_mates_guesses_stop_at_the_cap() {
    // Four summons wait as three (the cap); four pets act: the fourth finds no summon left.
    let rows = rows_on(
        LAUNCH,
        &strs(&camp_summons(4, &["Gonab", "Jenn", "Xibn", "Zarn"])),
    );
    let guessed = (rows.iter())
        .filter(|(kind, name, _)| kind == "allyPet" && name.ends_with("Orrinth (guessed)"))
        .count();
    assert_eq!(guessed, KUNARK_SUMMONED_PET_CAP, "{rows:?}");
    assert!(
        rows.contains(&row("other", "Pet (Zarn) - owner unknown", 10)),
        "{rows:?}"
    );
    // A fifth summon and pet: the oldest guess makes room, so Orrinth keeps three.
    let mut lines = camp_summons(3, &["Gonab", "Jenn", "Xibn"]);
    lines.extend([
        ORRINTH_SUMMONS.to_string(),
        I_ENGAGE.to_string(),
        I_ENGAGE.to_string(),
        I_ENGAGE.to_string(),
        hits("Zarn", 10),
        hits("Gonab", 5),
    ]);
    let rows = rows_on(LAUNCH, &strs(&lines));
    assert!(
        rows.contains(&row("allyPet", "Pet (Zarn) - Orrinth (guessed)", 10)),
        "{rows:?}"
    );
    assert!(
        rows.contains(&row("other", "Pet (Gonab) - owner unknown", 5)),
        "{rows:?}"
    );
}
