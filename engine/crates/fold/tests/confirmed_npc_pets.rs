//! Verify pet attribution through the production parser, the actual spell DB, and the meter.
use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::combat::{CombatEngine, SnapshotOpts};
use fold::event::Event;
use serde_json::Value;

fn snapshot(character: &str, lines: &[&str]) -> Value {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        Some(eqlog::spelldb::shared()),
        Some(character.to_owned()),
    );
    let mut engine = CombatEngine::new();
    engine.set_player_name(character);
    for (seq, line) in lines.iter().enumerate() {
        let raw = format!("[Mon Dec 07 12:00:{seq:02} 2026] {line}");
        let mut ev = Ev::new();
        assert!(parser.parse_event(&raw, seq as i64, &mut ev), "{line}");
        engine.on_event(&Event::from_json(ev.finish()).unwrap(), false, None);
    }
    engine.snapshot(
        0,
        &SnapshotOpts {
            selected_id: Some("zone".into()),
            ..SnapshotOpts::full()
        },
        None,
    )
}

fn rows(s: &Value) -> &[Value] {
    s["selected"]["entities"].as_array().unwrap()
}

const SWING: &str = "Bullets`s warder crushes a gnoll for 81 points of damage.";
const MISS: &str = "Bullets`s warder tries to bash a gnoll, but misses!";
const CHARM: &[&str] = &[
    "You slash a gnoll for 50 points of damage.",
    "You begin casting Charm.",
    "a Teir`Dal ranger has been charmed.",
    "a Teir`Dal ranger hits a gnoll for 21 points of damage.",
    "a Teir`Dal ranger tries to hit a gnoll, but misses!",
];
const FADE: &str = "Your Charm spell has worn off of a Teir`Dal ranger.";

#[test]
fn warder_name_proves_the_correct_owner_even_before_the_first_command() {
    for (character, kind) in [("Bullets", "pet"), ("Krieg", "allyPet")] {
        let s = snapshot(character, &[MISS, SWING]);
        let row = rows(&s).iter().find(|r| r["kind"] == kind).unwrap();
        assert_eq!(row["total"], 81);
        assert_eq!(row["misses"], 1);
        if character == "Krieg" {
            assert!(row["name"].as_str().unwrap().contains("Bullets"));
            assert!(rows(&s).iter().all(|r| r["kind"] != "pet"));
        }
    }
}

#[test]
fn casterless_landing_heal_and_combat_do_not_claim_an_npc() {
    let lines = [
        CHARM,
        &[
            "You healed a Teir`Dal ranger for 120 hit points by Light Healing.",
            "You begin casting Burnout.",
            "Soldier of V`Zher goes berserk.",
            "Soldier of V`Zher hits a gnoll for 23 points of damage.",
            "Arisen Thaumaturgist says, 'My leader is Viltor.'",
            "Arisen Thaumaturgist hits a gnoll for 33 points of damage.",
        ],
    ]
    .concat();
    let s = snapshot("Bullets", &lines);
    assert!(rows(&s).iter().all(|r| r["kind"] != "pet"), "{s}");
    assert!(rows(&s)
        .iter()
        .any(|r| r["kind"] == "allyPet" && r["total"] == 33));
}

#[test]
fn matching_own_wearoff_recovers_only_this_charm_interval_in_the_original_fight() {
    let mut lines = vec!["a Teir`Dal ranger hits a gnoll for 999 points of damage."];
    lines.extend(CHARM);
    lines.push(FADE);
    lines.push("a Teir`Dal ranger hits a gnoll for 777 points of damage.");
    let s = snapshot("Bullets", &lines);
    let pet = rows(&s).iter().find(|r| r["kind"] == "pet").unwrap();
    assert_eq!(pet["total"], 21);
    assert_eq!(pet["misses"], 1);
    assert!(s.get("ownPets").is_none());
}

#[test]
fn foreign_owner_twin_death_or_different_spell_cannot_confirm_pending_swings() {
    for disqualifier in [
        "a Teir`Dal ranger says, 'My leader is Viltor.'",
        "You slash a Teir`Dal ranger for 16 points of damage.",
        "a Teir`Dal ranger hits a Teir`Dal ranger for 20 points of damage.",
        "a Teir`Dal ranger has been slain by a gnoll!",
        "Your Beguile spell has worn off of a Teir`Dal ranger.",
    ] {
        let lines = [CHARM, &[disqualifier, FADE]].concat();
        let s = snapshot("Bullets", &lines);
        assert!(
            rows(&s).iter().all(|r| r["kind"] != "pet"),
            "{disqualifier}: {s}"
        );
    }
}

#[test]
fn npc_confirmed_by_command_is_a_charm_and_does_not_retire_the_warder() {
    let s = snapshot(
        "Bullets",
        &[
            SWING,
            "a Teir`Dal ranger told you, 'Attacking a gnoll Master.'",
            "a Teir`Dal ranger hits a gnoll for 14 points of damage.",
            SWING,
        ],
    );
    let owned = s["ownPets"].as_array().unwrap();
    assert!(owned
        .iter()
        .any(|p| p["kind"] == "charmed" && p["name"] == "a Teir`Dal ranger"));
    assert!(owned.iter().any(|p| p["kind"] == "summoned"));
    assert!(rows(&s)
        .iter()
        .any(|r| r["total"] == 162 && r["kind"] == "pet"));
}

#[test]
fn a_late_leader_line_cannot_claim_prior_swings_of_a_proper_named_npc() {
    let s = snapshot(
        "Bullets",
        &[
            "You slash a gnoll for 50 points of damage.",
            "Terror hits a gnoll for 999 points of damage.",
            "Terror says, 'My leader is Bullets.'",
            "Terror hits a gnoll for 21 points of damage.",
        ],
    );
    assert!(rows(&s)
        .iter()
        .any(|r| r["kind"] == "pet" && r["total"] == 21));
}

#[test]
fn only_the_first_person_named_pet_only_heal_establishes_ownership() {
    let s = snapshot(
        "Bullets",
        &[
            "You slash a gnoll for 50 points of damage.",
            "Viltor healed Arisen Thaumaturgist for 50 hit points by Renew Elements.",
            "Arisen Thaumaturgist hits a gnoll for 12 points of damage.",
            "You healed Soldier of V`Zher for 50 hit points by Renew Elements.",
            "Soldier of V`Zher hits a gnoll for 21 points of damage.",
        ],
    );
    let pets = rows(&s)
        .iter()
        .filter(|r| r["kind"] == "pet")
        .collect::<Vec<_>>();
    assert_eq!(pets.len(), 1);
    assert_eq!(pets[0]["total"], 21);
}
