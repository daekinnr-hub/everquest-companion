//! The Xenon panel uses only the selected character's melee time and inferred landed firings.
use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::combat::{CombatEngine, SnapshotOpts};
use fold::event::Event;
use serde_json::Value;

fn feed(engine: &mut CombatEngine, parser: &Parser, sec: i64, line: &str) {
    let raw = format!("[Mon Dec 07 03:00:{sec:02} 2026] {line}");
    let mut ev = Ev::new();
    assert!(parser.parse_event(&raw, sec, &mut ev));
    engine.on_event(&Event::from_json(ev.finish()).unwrap(), false, None);
}

fn zone(engine: &CombatEngine) -> Value {
    engine.snapshot(0, &SnapshotOpts::scope("zone"), None)["selected"]["procs"].clone()
}

fn effect<'a>(procs: &'a Value, name: &str) -> &'a Value {
    procs["lanes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|row| row["name"] == name)
        .unwrap()
}

#[test]
fn own_melee_clock_and_invocation_counts_follow_observed_lines_across_resume_and_zone() {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Krieg".into()),
    );
    let mut engine = CombatEngine::new();
    engine.set_player_name("Krieg");
    let swing = "You slash a gorgon for 70 points of damage.";
    let tap = "You hit a gorgon for 350 points of magic damage by Spirit Tap VII.";
    let heal = "You healed Krieg for 350 hit points by Spirit Tap.";
    let puma = "You hit a gorgon for 200 points of magic damage by Puma Maw V.";
    let spellblade = "You begin reciting the spellblade invocation.";
    for (sec, line) in [
        (0, spellblade),
        (1, swing),
        (1, swing),
        (1, tap),
        (1, heal),
        (1, puma),
        (2, "You begin casting Spirit Tap VII."),
        (3, tap),
        (3, heal),
        // The log has no sub-second cast/source marker. Repeated landings at the same
        // manual-cast instant are conservatively withheld from the inferred proc count.
        (3, tap),
        (3, heal),
        (3, "You try to slash a gorgon, but miss!"),
        (5, "You shoot a gorgon for 70 points of damage."),
        (6, "You try to shoot a gorgon, but miss!"),
        (
            7,
            "Zobn hit a gorgon for 200 points of magic damage by Puma Maw V.",
        ),
        (8, "You begin reciting the recovery invocation."),
        (9, swing),
        (9, tap),
        (9, heal),
    ] {
        feed(&mut engine, &parser, sec, line);
    }
    let pre = zone(&engine);
    assert_eq!(pre["ownMeleeSec"], 9.0); // seconds 1–9 inclusive
    assert_eq!(pre["spellBladeMeleeSec"], 3.0);
    assert_eq!(effect(&pre, "Spirit Tap VII")["count"], 2);
    assert_eq!(effect(&pre, "Spirit Tap VII")["spellBladeCount"], 1);
    assert_eq!(effect(&pre, "Puma Maw V")["count"], 1);

    let mut bytes = Vec::new();
    engine.save_state(&mut bytes).unwrap();
    let mut resumed = CombatEngine::new();
    resumed.restore_state(&bytes).unwrap();
    for (sec, line) in [
        (20, spellblade),
        (22, swing),
        (22, "You begin casting Spirit Tap VII."),
        (23, "Your target is out of range, get closer!"),
        (24, tap),
        (24, heal),
    ] {
        feed(&mut resumed, &parser, sec, line);
    }
    let post = zone(&resumed);
    assert_eq!(post["ownMeleeSec"], 10.0); // 13-second gap starts a fresh second
    assert_eq!(post["spellBladeMeleeSec"], 4.0);
    assert_eq!(effect(&post, "Spirit Tap VII")["count"], 3);
    assert_eq!(effect(&post, "Spirit Tap VII")["spellBladeCount"], 2);

    feed(
        &mut resumed,
        &parser,
        25,
        "You have entered The Plane of Fear.",
    );
    feed(&mut resumed, &parser, 26, swing);
    feed(&mut resumed, &parser, 26, tap);
    let new_zone = zone(&resumed);
    assert_eq!(new_zone["ownMeleeSec"], 1.0);
    assert_eq!(new_zone["spellBladeMeleeSec"], 1.0);
    assert_eq!(effect(&new_zone, "Spirit Tap VII")["spellBladeCount"], 1);
}
