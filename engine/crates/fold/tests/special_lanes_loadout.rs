//! A special-attack lane set on a monk does not outlive the monk. EQ Legends logs no loadout swap,
//! so the self `/who` row is the one statement of the loadout the fold gets: after a row without a
//! monk, `You kick` is a Kick again (a player saw Flying Kick when no longer on a monk; the owner's
//! log had 301 kicks as Round Kick on Cleric/Ranger/Shadow Knight). A swap that keeps the monk
//! keeps the lane, and so does a return to the monk, with no new state line.

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::combat::ingest::ingest_event;
use fold::combat::state::EngineState;
use fold::event::Event;

/// Fold the lines and answer your kick/strike lanes' names with their hit counts, in order.
fn your_lanes(lines: &[&str]) -> Vec<(String, i64)> {
    let mut st = EngineState::new();
    st.set_player_name("Testmonk");
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Testmonk".to_string()),
    );
    for (seq, raw) in lines.iter().enumerate() {
        let mut ev = Ev::new();
        if !parser.parse_event(raw, seq as i64, &mut ev) {
            continue;
        }
        let ev = Event::from_json(ev.finish()).expect("a JSON object");
        ingest_event(&mut st, &ev);
    }
    let you = st.zone_agg.out.get("you").expect("your row");
    you.by_skill
        .values()
        .filter(|k| k.name.contains("Kick") || k.name.contains("Strike"))
        .map(|k| (k.name.clone(), k.hits))
        .collect()
}

#[test]
fn a_who_without_a_monk_turns_flying_kick_back_into_kick() {
    let lanes = your_lanes(&[
        "[Sat Dec 12 10:00:00 2026] You have entered The Northern Plains of Karana.",
        "[Sat Dec 12 10:00:01 2026] You will now use Flying Kick while auto attacking.",
        "[Sat Dec 12 10:00:05 2026] You kick a gnoll for 50 points of damage.",
        "[Sat Dec 12 10:00:07 2026] You kick a gnoll for 55 points of damage.",
        "[Sat Dec 12 10:00:08 2026] You have slain a gnoll!",
        "[Sat Dec 12 10:10:00 2026] [55 WAR/SHM/CLR] Testmonk (Iksar) <Guild> ZONE: The Northern Plains of Karana (northkarana)",
        "[Sat Dec 12 10:10:05 2026] You kick a bat for 10 points of damage.",
        "[Sat Dec 12 10:10:08 2026] You have slain a bat!",
    ]);
    assert_eq!(
        lanes,
        vec![("Flying Kick".to_string(), 2), ("Kick".to_string(), 1)]
    );
}

#[test]
fn a_swap_that_keeps_the_monk_keeps_round_kick_and_a_return_restores_it() {
    let lanes = your_lanes(&[
        "[Sat Dec 12 10:00:00 2026] You have entered The Northern Plains of Karana.",
        "[Sat Dec 12 10:00:01 2026] [55 WAR/MNK/SHM] Testmonk (Iksar) <Guild> ZONE: The Northern Plains of Karana (northkarana)",
        "[Sat Dec 12 10:00:02 2026] You will now use Round Kick instead of Kick while attacking.",
        "[Sat Dec 12 10:00:05 2026] You kick a gnoll for 50 points of damage.",
        "[Sat Dec 12 10:05:00 2026] [55 WAR/MNK/ENC] Testmonk (Iksar) <Guild> ZONE: The Northern Plains of Karana (northkarana)",
        "[Sat Dec 12 10:05:05 2026] You kick a gnoll for 51 points of damage.",
        "[Sat Dec 12 10:10:00 2026] [26 CLR/RNG/SHD] Testmonk (Half Elf) <Guild> ZONE: The Northern Plains of Karana (northkarana)",
        "[Sat Dec 12 10:10:05 2026] You kick a bat for 10 points of damage.",
        "[Sat Dec 12 10:10:06 2026] You try to kick a bat, but miss!",
        "[Sat Dec 12 10:20:00 2026] [55 WAR/MNK/SHM] Testmonk (Iksar) <Guild> ZONE: The Northern Plains of Karana (northkarana)",
        "[Sat Dec 12 10:20:05 2026] You kick a gnoll for 52 points of damage.",
    ]);
    assert_eq!(
        lanes,
        vec![("Round Kick".to_string(), 3), ("Kick".to_string(), 1)]
    );
}

/// The measurement behind the fix, over a real log: every one of your kick and strike swings, by
/// the loadout the last `/who` stated, with the name the lane gave it before the loadout gate
/// (a second lane model fed the same state lines and no `/who`) and the name it gives now.
/// `EQ_LANES_LOG` names a COPY of a log (plain text), `EQ_LANES_CHARACTER` its character.
#[test]
#[ignore = "a measurement against a real log; see the doc comment"]
fn measure_lane_names_by_stated_loadout() {
    use fold::combat::others::SpecialAttacks;
    use fold::event::{Key, Kind};
    use std::collections::BTreeMap;
    let path = std::env::var("EQ_LANES_LOG").expect("EQ_LANES_LOG names a copy of a real log");
    let me = std::env::var("EQ_LANES_CHARACTER").expect("EQ_LANES_CHARACTER");
    let text = String::from_utf8_lossy(&std::fs::read(path).expect("readable")).into_owned();
    let mut st = EngineState::new();
    st.set_player_name(&me);
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some(me.clone()),
    );
    let mut before = SpecialAttacks::new();
    let mut loadout = String::from("(no /who yet)");
    let mut counts: BTreeMap<(String, String, String), u64> = BTreeMap::new();
    for (seq, raw) in text.lines().enumerate() {
        let mut ev = Ev::new();
        if !parser.parse_event(raw, seq as i64, &mut ev) {
            continue;
        }
        let ev = Event::from_json(ev.finish()).expect("a JSON object");
        match ev.kind_of() {
            Kind::SelfWho => loadout = ev.arr_str(Key::Classes).join("/"),
            Kind::SpecialAttack => {
                before.note(ev.str(Key::Skill).unwrap_or_default());
            }
            Kind::Damage | Kind::Miss
                if ev
                    .str(Key::Attacker)
                    .is_some_and(|a| a.eq_ignore_ascii_case("you")) =>
            {
                let verb = ev.str(Key::Verb);
                if matches!(verb, Some("kick" | "strike")) {
                    let plain = verb.unwrap_or_default().to_string();
                    let was = before
                        .lane_skill(verb)
                        .map_or(plain.clone(), str::to_string);
                    let now = st.specials.lane_skill(verb).map_or(plain, str::to_string);
                    *counts.entry((loadout.clone(), was, now)).or_default() += 1;
                }
            }
            _ => {}
        }
        ingest_event(&mut st, &ev);
    }
    for ((loadout, was, now), n) in &counts {
        if was != now {
            println!("CHANGED {loadout}: {was} -> {now}: {n}");
        }
    }
    let same: u64 = counts
        .iter()
        .filter(|((_, w, n), _)| w == n)
        .map(|(_, c)| c)
        .sum();
    println!("UNCHANGED swings: {same}");
}
