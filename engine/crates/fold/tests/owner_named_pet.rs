//! A pet the game names after its owner (`Brindle`s warder`) is credited to that owner by its name
//! (EQLogParser review, 2026-12-13; EQLogParser `DamageLineParser.CheckOwner`). Somebody else's
//! became an ally pet row under them, a group mate's or a stranger's alike; yours is your pet from
//! its first line. Before, a stranger's was on no meter at all (2026-12-12: 815 lines, 10,708
//! damage) and yours waited for its first claim. The shapes are the owner's log's; the names are
//! made up.

use eqlog::event::Ev;
use eqlog::names::owner_named_by_pet;
use eqlog::{Clock, Parser, Tz};
use fold::combat::{CombatEngine, RosterSnap, RosterSource, SnapshotOpts};
use fold::event::Event;
use fold::modules::roster::RosterModule;
use fold::EqModule;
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

/// (kind, name, total) of every row in the zone stay, with `group` on the roster.
fn fold(lines: &[&str], group: &[&str]) -> Vec<(String, String, i64)> {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Tarvok".to_string()),
    );
    let roster = Group(group.iter().map(|s| s.to_string()).collect());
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

const I_ENGAGE: &str = "[Sat Dec 12 20:10:00 2026] You slash a gnoll for 50 points of damage.";
const WARDER_HITS: &str =
    "[Sat Dec 12 20:10:01 2026] Brindle`s warder slashes a gnoll for 120 points of damage.";
const WARDER_MISSES: &str =
    "[Sat Dec 12 20:10:02 2026] Brindle`s warder tries to bite a gnoll, but misses!";
const WARDER_KICKS: &str =
    "[Sat Dec 12 20:10:03 2026] Brindle`s warder kicks a gnoll for 30 points of damage.";

#[test]
fn the_name_states_the_owner() {
    assert_eq!(owner_named_by_pet("Brindle`s warder"), Some("Brindle"));
    assert_eq!(owner_named_by_pet("Brindle`s familiar"), Some("Brindle"));
    assert_eq!(owner_named_by_pet("Brindle`s ward"), Some("Brindle"));
    assert_eq!(owner_named_by_pet("Brindle`s pet"), Some("Brindle"));
    // Not an owner-named pet: a mob's possessive, another word, a plain name.
    assert_eq!(owner_named_by_pet("a gnoll`s warder"), None);
    assert_eq!(owner_named_by_pet("Brindle`s contraption"), None);
    assert_eq!(owner_named_by_pet("Jeber"), None);
}

#[test]
fn a_strangers_warder_is_credited_to_its_owner() {
    let rows = fold(&[I_ENGAGE, WARDER_HITS, WARDER_MISSES, WARDER_KICKS], &[]);
    assert!(
        rows.contains(&row("allyPet", "Pet (Brindle`s warder) - Brindle", 150)),
        "{rows:?}"
    );
}

#[test]
fn a_group_mates_warder_is_credited_to_them() {
    let rows = fold(&[I_ENGAGE, WARDER_HITS, WARDER_KICKS], &["brindle"]);
    assert!(
        rows.contains(&row("allyPet", "Pet (Brindle`s warder) - Brindle", 150)),
        "{rows:?}"
    );
}

#[test]
fn a_leader_line_to_someone_else_is_not_overruled() {
    let leader = "[Sat Dec 12 20:09:59 2026] Brindle`s warder says, 'My leader is Orrinth.'";
    let rows = fold(&[leader, I_ENGAGE, WARDER_HITS], &[]);
    assert!(rows.iter().all(|r| !r.1.ends_with("- Brindle")), "{rows:?}");
}

#[test]
fn your_own_warder_is_your_pet_from_its_first_line() {
    let rows = fold(
        &[
            I_ENGAGE,
            "[Sat Dec 12 20:10:01 2026] Tarvok`s warder slashes a gnoll for 80 points of damage.",
        ],
        &[],
    );
    assert!(
        rows.iter()
            .any(|r| r.0 == "pet" && r.1.contains("Tarvok`s warder") && r.2 == 80),
        "{rows:?}"
    );
    assert!(rows.iter().all(|r| r.0 != "allyPet"), "{rows:?}");
}

/// A buff burst of yours that reaches a group mate and their warder lists the group mate only, so
/// the warder's swings go to its owner's pet row and not to a member row of its own (on the
/// owner's logs, one group mate's warder was a member with 547,874 damage).
#[test]
fn a_burst_does_not_make_a_warder_a_group_member() {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Tarvok".to_string()),
    );
    let mut roster = RosterModule::new(Some("Tarvok"));
    let mut engine = CombatEngine::new();
    engine.set_player_name("Tarvok");
    let lines = [
        "[Sat Dec 12 20:09:50 2026] You gain party experience! (3%)",
        "[Sat Dec 12 20:09:55 2026] You healed Brindle for 120 hit points by Light Healing.",
        "[Sat Dec 12 20:09:55 2026] You healed Brindle`s warder for 120 hit points by Light Healing.",
        I_ENGAGE,
        WARDER_HITS,
    ];
    for (seq, raw) in lines.iter().enumerate() {
        let mut ev = Ev::new();
        assert!(parser.parse_event(raw, seq as i64, &mut ev), "{raw}");
        let ev = Event::from_json(ev.finish()).expect("a JSON object");
        roster.on_event(&ev, false);
        engine.on_event(&ev, false, Some(&roster));
    }
    let opts = SnapshotOpts {
        selected_id: Some("zone".to_string()),
        ..SnapshotOpts::full()
    };
    let snap = engine.snapshot(0, &opts, Some(&roster));
    let members: Vec<&str> = (snap["roster"]["members"].as_array().expect("members"))
        .iter()
        .map(|m| m["name"].as_str().unwrap())
        .collect();
    assert_eq!(members, ["Brindle"], "{}", snap["roster"]);
    let pet = snap["selected"]["entities"]
        .as_array()
        .expect("entities")
        .iter()
        .find(|r| r["name"] == "Pet (Brindle`s warder) - Brindle")
        .unwrap_or_else(|| panic!("{}", snap["selected"]["entities"]));
    assert_eq!(
        (pet["kind"].as_str(), pet["total"].as_i64()),
        (Some("allyPet"), Some(120))
    );
}
