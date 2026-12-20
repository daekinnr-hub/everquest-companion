//! A group mate's or a stranger's cast that was interrupted or fizzled made nothing (EQLogParser
//! review, 2026-12-13): an interrupted pet summon waits for no pet, so the next new pet is not
//! guessed theirs, and an interrupted charm arms no charm window, so the next caster-less charm
//! broadcast is not bound to them. The shapes are the owner's log's; the names are made up.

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

/// (kind, name, total) of every row in the zone stay, with Brindle in the group.
fn fold(lines: &[&str]) -> Vec<(String, String, i64)> {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Tarvok".to_string()),
    );
    let roster = Group(vec!["brindle".to_string()]);
    let mut engine = CombatEngine::new();
    engine.set_player_name("Tarvok");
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
    (snap["selected"]["entities"].as_array().expect("entities"))
        .iter()
        .map(|r| {
            (
                r["kind"].as_str().unwrap().to_string(),
                r["name"].as_str().unwrap().to_string(),
                r["total"].as_i64().unwrap(),
            )
        })
        .collect()
}

fn row(kind: &str, name: &str, total: i64) -> (String, String, i64) {
    (kind.to_string(), name.to_string(), total)
}

const SUMMONS: &str = "[Sat Oct 10 18:13:30 2026] Brindle begins casting Kintaz's Animation.";
const SUMMON_CUT: &str =
    "[Sat Oct 10 18:13:31 2026] Brindle's Kintaz's Animation spell is interrupted.";
const SUMMON_FIZZLE: &str =
    "[Sat Oct 10 18:13:31 2026] Brindle's Kintaz's Animation spell fizzles!";
const I_ENGAGE: &str = "[Sat Oct 10 18:13:50 2026] You slash a gnoll for 50 points of damage.";
const PET_HITS: &str = "[Sat Oct 10 18:13:52 2026] Jeber bites a gnoll for 70 points of damage.";

#[test]
fn a_summon_that_landed_is_still_guessed() {
    let rows = fold(&[SUMMONS, I_ENGAGE, PET_HITS]);
    assert!(
        rows.contains(&row("allyPet", "Pet (Jeber) - Brindle (guessed)", 70)),
        "{rows:?}"
    );
}

#[test]
fn an_interrupted_or_fizzled_summon_guesses_no_owner() {
    for cut in [SUMMON_CUT, SUMMON_FIZZLE] {
        let rows = fold(&[SUMMONS, cut, I_ENGAGE, PET_HITS]);
        assert!(
            rows.contains(&row("other", "Pet (Jeber) - owner unknown", 70)),
            "{cut}: {rows:?}"
        );
        assert!(rows.iter().all(|r| r.0 != "allyPet"), "{cut}: {rows:?}");
    }
}

const CHARM: &str = "[Sat Oct 10 18:14:00 2026] Brindle begins casting Allure.";
const CHARM_CUT: &str = "[Sat Oct 10 18:14:01 2026] Brindle's Allure spell is interrupted.";
const CHARMED: &str = "[Sat Oct 10 18:14:03 2026] a rock golem has been charmed.";
const GOLEM_HITS: &str =
    "[Sat Oct 10 18:14:05 2026] A rock golem hits a gnoll for 90 points of damage.";

#[test]
fn a_charm_that_landed_binds_the_broadcast() {
    let rows = fold(&[I_ENGAGE, CHARM, CHARMED, GOLEM_HITS]);
    assert!(
        rows.contains(&row("allyPet", "Pet (a rock golem) - Brindle", 90)),
        "{rows:?}"
    );
}

#[test]
fn an_interrupted_charm_arms_no_window() {
    let rows = fold(&[I_ENGAGE, CHARM, CHARM_CUT, CHARMED, GOLEM_HITS]);
    assert!(rows.iter().all(|r| r.0 != "allyPet"), "{rows:?}");
}
