//! Heal sentences the parser misread or never read (EQLogParser review, 2026-12-13). The shapes
//! are the owner's log's (Aug 12 to Dec 13); the names are made up.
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

/// `X has been healed over time for N hit points by Spell.` names its target and no healer. It was
/// read as healer `X has been`, target `over time`.
#[test]
fn a_passive_heal_over_time_names_its_target_and_no_healer() {
    let ev =
        parse("[Sat Dec 05 21:10:04 2026] a gnoll scout has been healed over time for 312 hit points by Renewing Echo.");
    assert_eq!(ev["kind"], "heal", "{ev}");
    assert_eq!(ev["target"], "a gnoll scout", "{ev}");
    assert_eq!(ev["amount"], 312, "{ev}");
    assert_eq!(ev["spell"], "Renewing Echo", "{ev}");
    assert_eq!(ev["overTime"], true, "{ev}");
    assert_eq!(ev["crit"], false, "{ev}");
    assert!(ev.get("healer").is_none(), "{ev}");
}

#[test]
fn you_have_been_healed_over_time_is_a_heal_on_you() {
    let ev = parse(
        "[Sat Dec 05 21:10:04 2026] You have been healed over time for 40 (90) hit points by Blooming Heal.",
    );
    assert_eq!(ev["kind"], "heal", "{ev}");
    assert_eq!(ev["target"], "You", "{ev}");
    assert_eq!(ev["amount"], 40, "{ev}");
    assert_eq!(ev["rawAmount"], 90, "{ev}");
    assert!(ev.get("healer").is_none(), "{ev}");
}

/// The ordinary heal keeps its healer and its key order.
#[test]
fn a_named_heal_is_unchanged() {
    let p = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Tarvok".to_string()),
    );
    let mut ev = Ev::new();
    let raw = "[Sat Dec 05 21:10:04 2026] Orrinth healed Tarvok over time for 120 hit points by Celestial Healing. (Critical)";
    assert!(p.parse_event(raw, 0, &mut ev));
    let out = ev.finish().to_string();
    assert!(
        out.ends_with(r#""target":"Tarvok","amount":120,"spell":"Celestial Healing","healer":"Orrinth","crit":true,"overTime":true}"#),
        "{out}"
    );
}

/// Critical Mend states no amount, as the plain Mend does, and is the same event.
#[test]
fn critical_mend_is_mend() {
    for raw in [
        "[Sat Dec 05 21:10:04 2026] You mend your wounds and heal some damage.",
        "[Sat Dec 05 21:10:04 2026] You magically mend your wounds and heal considerable damage.",
    ] {
        let ev = parse(raw);
        assert_eq!(ev["kind"], "healUnstated", "{ev}");
        assert_eq!(ev["skill"], "Mend", "{ev}");
        assert_eq!(ev["target"], "You", "{ev}");
    }
}
