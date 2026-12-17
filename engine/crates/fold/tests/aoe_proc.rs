//! Area procs in combat logs, including repeated mob names and multiple firings per second.
use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::combat::ingest::ingest_event;
use fold::combat::procdetect::{
    add_spell_proc, lane_count, sides_count, ProcSide, SpellProcFold, SpellProcLane,
};
use fold::combat::state::EngineState;
use fold::event::Event;
use fold::jsmap::JsMap;
use std::collections::HashSet;

fn replay<T: AsRef<str>>(lines: impl IntoIterator<Item = T>) -> EngineState {
    let mut st = EngineState::new();
    st.set_player_name("Nullywully");
    let parser = Parser::new(
        Clock::new(Tz::get("Europe/Copenhagen").unwrap()),
        None,
        None,
    );
    for (seq, raw) in lines.into_iter().enumerate() {
        let mut ev = Ev::new();
        if parser.parse_event(raw.as_ref(), seq as i64, &mut ev) {
            ingest_event(&mut st, &Event::from_json(ev.finish()).unwrap());
        }
    }
    st
}

#[test]
fn lightning_fixture_counts_firings_in_both_scopes_and_keeps_all_damage() {
    let st = replay(include_str!("../../../../tests/fixtures/aoe-proc-lightning.log").lines());
    for agg in [&st.zone_agg, &st.current.as_ref().expect("fight").agg] {
        let lane = agg
            .procs
            .spell_procs
            .get("lightning strike")
            .expect("proc lane");
        assert_eq!(
            lane_count(lane),
            3,
            "eight victims across three firings; six cast hits excluded"
        );
        assert_eq!(lane.damage, 2309);
        let skills: Vec<_> = agg
            .out
            .values()
            .flat_map(|source| source.by_skill.values())
            .filter(|skill| skill.canon == "lightning strike")
            .collect();
        assert_eq!(skills.iter().map(|s| s.total).sum::<i64>(), 3719);
        assert_eq!(skills.iter().map(|s| s.hits).sum::<i64>(), 14);
    }
}

fn check_earthquake(lines: &[(u8, &str)], count: i64, damage: i64) {
    let st = replay(
        lines
            .iter()
            .map(|(sec, msg)| format!("[Wed Dec 16 18:20:{sec:02} 2026] {msg}")),
    );
    for agg in [&st.zone_agg, &st.current.as_ref().expect("fight").agg] {
        let lane = agg.procs.spell_procs.get("earthquake").expect("proc lane");
        assert_eq!(lane_count(lane), count);
        assert_eq!(
            sides_count(lane.by_state.get("invocation:spellblade")),
            count
        );
        assert_eq!(lane.damage, damage);
    }
}

const BLADE: &str = "You begin reciting the spellblade invocation.";
const SWING: &str = "You slash a gorgon for 70 points of damage.";
const GORGON: &str = "You hit a gorgon for 246 points of magic damage by Earthquake.";
const SMASHED: &str = "A gorgon is smashed by the heaving ground.";

#[test]
fn earthquake_counts_one_firing_for_eight_hits_including_five_gorgons() {
    // Hit amounts from Dec 16 at 18:20:00, with an interleaved resist and incoming hit.
    check_earthquake(
        &[
            (0, BLADE),
            (0, SWING),
            (0, GORGON),
            (0, SMASHED),
            (0, "A gorgon resisted your Earthquake!"),
            (0, "A gorgon hits YOU for 45 points of damage."),
            (0, GORGON),
            (0, SMASHED),
            (
                0,
                "You hit a nightmare for 246 points of magic damage by Earthquake.",
            ),
            (
                0,
                "You hit a worry wraith for 18 points of magic damage by Earthquake.",
            ),
            (0, GORGON),
            (
                0,
                "You hit Amygdalan knight for 165 points of magic damage by Earthquake.",
            ),
            (0, GORGON),
            (
                0,
                "You hit a gorgon for 234 points of magic damage by Earthquake.",
            ),
        ],
        1,
        1647,
    );
}

#[test]
fn earthquake_counts_two_volleys_separated_by_a_swing_in_the_same_second() {
    for attempt in [SWING, "You try to slash a gorgon, but miss!"] {
        check_earthquake(
            &[
                (0, BLADE),
                (0, SWING),
                (0, GORGON),
                (0, GORGON),
                (0, attempt),
                (0, GORGON),
                (0, GORGON),
            ],
            2,
            984,
        );
    }
}

#[test]
fn ranked_earthquake_excludes_the_manual_volley() {
    let hit = "You hit a gorgon for 296 points of magic damage by Earthquake VI.";
    check_earthquake(
        &[
            (0, BLADE),
            (0, "You begin casting Earthquake VI."),
            (4, "A gorgon resisted your Earthquake!"),
            (4, hit),
            (5, hit),
            (5, SWING),
            (5, hit),
            (5, hit),
        ],
        1,
        592,
    );
}

fn fold_hits(spell: &str, sides: &[ProcSide], hits: &[(i64, &str)]) -> SpellProcLane {
    let mut lanes = JsMap::new();
    let active: HashSet<_> = ["invocation:spellblade".to_string()].into_iter().collect();
    for side in sides {
        for &(ts, target) in hits {
            add_spell_proc(
                &mut lanes,
                &SpellProcFold {
                    spell,
                    ts,
                    target,
                    side: *side,
                    amount: Some(10),
                    active: &active,
                    click: false,
                },
                0,
            );
        }
    }
    lanes.into_values().pop().expect("one lane")
}

#[test]
fn earthquake_can_cross_a_second_boundary_but_the_window_does_not_slide() {
    let lane = fold_hits(
        "Earthquake",
        &[ProcSide::Damage],
        &[(1000, "a gorgon"), (2000, "a gorgon"), (3000, "a gorgon")],
    );
    assert_eq!(lane_count(&lane), 2);
    assert_eq!(sides_count(lane.by_state.get("invocation:spellblade")), 2);
    assert_eq!(lane.damage, 30);
}

/// Two firings in one second (`a` and `c` hit twice, `A` is `a`), then a third two seconds on.
fn effects(spell: &str, sides: &[ProcSide]) -> SpellProcLane {
    let hits = [
        (1000, "a"),
        (1000, "b"),
        (1000, "c"),
        (1000, "A"),
        (1000, "c"),
        (3000, "b"),
    ];
    fold_hits(spell, sides, &hits)
}

/// EQ stamps to the second, so one firing's lines can straddle two stamps: they count once. A
/// repeat target in the next second is still a firing of its own, and a firing stays open one
/// second after its first hit, no longer.
#[test]
fn an_area_firing_straddling_a_second_counts_once() {
    let count = |hits: &[(i64, &str)]| {
        lane_count(&fold_hits("Lightning Strike", &[ProcSide::Damage], hits))
    };
    assert_eq!(count(&[(1000, "a"), (1000, "b"), (2000, "c")]), 1);
    assert_eq!(
        count(&[(1000, "a"), (1000, "b"), (2000, "a"), (2000, "b")]),
        2
    );
    assert_eq!(count(&[(1000, "a"), (1000, "b"), (3000, "c")]), 2);
    // The oldest open firing takes the hit, so a later one is not held open by it.
    assert_eq!(
        count(&[(1000, "a"), (2000, "a"), (2000, "b"), (3000, "b")]),
        2
    );
    // The second firing's tail joins it, where per-second buckets would count 3.
    assert_eq!(
        count(&[(1000, "a"), (1000, "b"), (1000, "a"), (2000, "b")]),
        2
    );
}

#[test]
fn area_targets_repeat_targets_new_seconds_and_ranks_count_firings() {
    for spell in ["Lightning Strike", "Lightning Strike VII"] {
        let lane = effects(spell, &[ProcSide::Damage]);
        assert_eq!(lane_count(&lane), 3);
        assert_eq!(lane.damage, 60);
        assert_eq!(sides_count(lane.by_state.get("invocation:spellblade")), 3);
    }
}

#[test]
fn single_target_and_unknown_spells_keep_each_effect() {
    for spell in ["Lifetap Strike", "Unknown spell"] {
        let lane = effects(spell, &[ProcSide::Damage, ProcSide::Heal]);
        assert_eq!(lane_count(&lane), 6);
        assert_eq!((lane.damage, lane.heal), (60, 60));
        assert_eq!(sides_count(lane.by_state.get("invocation:spellblade")), 6);
    }
}

#[test]
fn area_sides_remain_independent_and_use_max_not_sum() {
    let lane = effects(
        "Lightning Strike VII",
        &[ProcSide::Damage, ProcSide::Heal, ProcSide::Landing],
    );
    assert_eq!(lane_count(&lane), 3);
    assert_eq!((lane.damage, lane.heal), (60, 60));
    assert_eq!(sides_count(lane.by_state.get("invocation:spellblade")), 3);
}
