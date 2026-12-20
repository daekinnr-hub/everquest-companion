//! Somebody else's cast ending short of landing: `<Name>'s <Spell> spell is interrupted.` and
//! `<Name>'s <Spell> spell fizzles!` (EQLogParser review, 2026-12-13). Unknown until then. The
//! shapes are the owner's log's; the names are made up.
use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use serde_json::Value;

fn parse(raw: &str) -> Value {
    let p = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Tarvok".to_string()),
    );
    let mut ev = Ev::new();
    assert!(p.parse_event(raw, 0, &mut ev), "{raw}");
    serde_json::from_str(&ev.finish().to_string()).expect("JSON")
}

#[test]
fn a_players_interrupted_and_fizzled_casts_name_caster_and_spell() {
    let ev = parse("[Sat Dec 05 21:10:04 2026] Brindle's Kintaz's Animation spell is interrupted.");
    assert_eq!(ev["kind"], "otherCastFailed", "{ev}");
    assert_eq!(ev["reason"], "interrupted", "{ev}");
    assert_eq!(ev["caster"], "Brindle", "{ev}");
    assert_eq!(ev["spell"], "Kintaz's Animation", "{ev}");
    let ev = parse("[Sat Dec 05 21:10:04 2026] Brindle's Superior Camouflage spell fizzles!");
    assert_eq!(ev["kind"], "otherCastFailed", "{ev}");
    assert_eq!(ev["reason"], "fizzled", "{ev}");
    assert_eq!(ev["caster"], "Brindle", "{ev}");
    assert_eq!(ev["spell"], "Superior Camouflage", "{ev}");
}

#[test]
fn a_mobs_interrupted_cast_is_read_the_same_way() {
    let ev = parse("[Sat Dec 05 21:10:04 2026] a revenant's Root spell is interrupted.");
    assert_eq!(ev["kind"], "otherCastFailed", "{ev}");
    assert_eq!(ev["reason"], "interrupted", "{ev}");
    assert_eq!(ev["caster"], "a revenant", "{ev}");
    assert_eq!(ev["spell"], "Root", "{ev}");
}

/// Your own cast keeps its kind, a spell name with `'s` in it included.
#[test]
fn your_own_cast_is_still_yours() {
    let ev = parse("[Sat Dec 05 21:10:04 2026] Your Kragg's Salve IX spell is interrupted.");
    assert_eq!(ev["kind"], "castInterrupted", "{ev}");
    assert_eq!(ev["spell"], "Kragg's Salve IX", "{ev}");
    let ev = parse("[Sat Dec 05 21:10:04 2026] Your O`Keil's Embers spell fizzles!");
    assert_eq!(ev["kind"], "castFizzle", "{ev}");
    assert_eq!(ev["spell"], "O`Keil's Embers", "{ev}");
}
