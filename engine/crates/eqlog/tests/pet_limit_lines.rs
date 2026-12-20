//! The pet-limit refusals and the Arte lines of Rulers of Kunark (2026-12-08), built from the game
//! client's own message table before any was logged (owner, 2026-12-08: "if we can get real data
//! from eqstr_us.txt why not?"). Each line below is the client's sentence (`eqstr_us.txt`, the id in
//! the comment) with its `%n` blanks filled, behind the log's own stamp.

use eqlog::event::Ev;
use eqlog::{Clock, Parser};
use serde_json::Value;

fn parsed(text: &str) -> Value {
    let p = Parser::new(
        Clock::new(eqlog::Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Drywrought".to_string()),
    );
    let mut ev = Ev::new();
    assert!(
        p.parse_event(&format!("[Tue Dec 08 11:02:03 2026] {text}"), 0, &mut ev),
        "{text}"
    );
    serde_json::from_str(ev.finish()).unwrap()
}

/// `%1`..`%4` of the client's sentence, filled in order.
fn fill(template: &str, blanks: &[&str]) -> String {
    let mut line = template.to_string();
    for (i, blank) in blanks.iter().enumerate() {
        line = line.replace(&format!("%{}", i + 1), blank);
    }
    line
}

const E15790: &str = "You cannot have more pets: you have %1, and the Summoner Arte allows %2.";
const E15791: &str = "You cannot have more pets: you have %1, and Bifurcation allows %2.";
const E15792: &str =
    "You cannot have more pets: you have %1, and your spells and abilities allow %2.";
const E15793: &str = "You cannot have more pets: you have %1, and you can have %2 (%3 from the Summoner Arte, %4 from your spells and abilities).";
const E15794: &str = "You cannot have more pets: you have %1, and you can have %2 (%3 from Bifurcation, %4 from your spells and abilities).";

#[test]
fn each_single_grant_form_states_what_you_hold_what_you_may_and_why() {
    for (template, via, have, allowed) in [
        (E15790, "summonerArte", "3", "3"),
        (E15791, "bifurcation", "2", "2"),
        (E15792, "abilities", "1", "1"),
    ] {
        let v = parsed(&fill(template, &[have, allowed]));
        assert_eq!(v["kind"], "petLimit", "{v}");
        assert_eq!(v["reason"], "pets", "{v}");
        assert_eq!(v["nowHave"], have.parse::<i64>().unwrap(), "{v}");
        assert_eq!(v["allowed"], allowed.parse::<i64>().unwrap(), "{v}");
        assert_eq!(v["via"], via, "{v}");
        assert!(v.get("viaAllows").is_none(), "{v}");
        assert!(v.get("abilitiesAllow").is_none(), "{v}");
    }
}

#[test]
fn each_combined_form_also_states_the_split() {
    for (template, via) in [(E15793, "summonerArte"), (E15794, "bifurcation")] {
        let v = parsed(&fill(template, &["4", "4", "3", "1"]));
        assert_eq!(v["kind"], "petLimit", "{v}");
        assert_eq!(v["reason"], "pets", "{v}");
        assert_eq!(v["nowHave"], 4, "{v}");
        assert_eq!(v["allowed"], 4, "{v}");
        assert_eq!(v["via"], via, "{v}");
        assert_eq!(v["viaAllows"], 3, "{v}");
        assert_eq!(v["abilitiesAllow"], 1, "{v}");
    }
    // Two-digit blanks read whole.
    let v = parsed(&fill(E15793, &["12", "10", "7", "3"]));
    assert_eq!(
        (
            &v["nowHave"],
            &v["allowed"],
            &v["viaAllows"],
            &v["abilitiesAllow"]
        ),
        (
            &Value::from(12),
            &Value::from(10),
            &Value::from(7),
            &Value::from(3)
        )
    );
}

#[test]
fn the_three_plain_refusals_carry_their_reason_and_no_number() {
    for (line, reason) in [
        ("You already have an active pet from that spell.", "spell"), // 15785
        ("You cannot summon a pet while in combat.", "combat"),       // 15786
        (
            "You cannot have more than one charmed pet at a time.", // 15795
            "charmed",
        ),
    ] {
        let v = parsed(line);
        assert_eq!(v["kind"], "petLimit", "{v}");
        assert_eq!(v["reason"], reason, "{v}");
        assert!(v.get("allowed").is_none(), "{v}");
    }
}

#[test]
fn a_line_whose_blanks_do_not_read_is_no_refusal() {
    for line in [
        fill(E15790, &["three", "3"]),
        fill(E15792, &["1", ""]),
        fill(E15793, &["4", "4", "3", "one"]),
        fill(E15790, &["-1", "3"]),
        // A grant the client does not name.
        "You cannot have more pets: you have 2, and you can have 3 (2 from the Triumvirate Arte, 1 from your spells and abilities).".to_string(),
        // No closing period.
        "You cannot have more pets: you have 3, and the Summoner Arte allows 3".to_string(),
    ] {
        assert_eq!(parsed(&line)["kind"], "unknown", "{line}");
    }
}

#[test]
fn an_arte_enacted_names_it_and_a_ceased_one_names_none() {
    for (line, arte) in [
        ("You enact the summoner arte.", "summoner"), // 15644
        ("You enact the triumvirate arte.", "triumvirate"), // 15642
        (
            "You enact the unyielding defensive arte.",
            "unyielding defensive",
        ), // 15646
    ] {
        let v = parsed(line);
        assert_eq!(v["kind"], "arteChange", "{v}");
        assert_eq!(v["arte"], arte, "{v}");
    }
    let v = parsed("You cease the arte."); // 15638
    assert_eq!(v["kind"], "arteChange", "{v}");
    assert!(v.get("arte").is_none(), "{v}");
    // The arte's refusals are no change of arte.
    for line in [
        "You cannot switch artes while casting!", // 15639
        "You begin to change your arte.",         // 15640
        "You cannot change artes yet.",           // 15641
    ] {
        assert_eq!(parsed(line)["kind"], "unknown", "{line}");
    }
}

#[test]
fn the_stance_and_invocation_lines_read_as_before() {
    let v = parsed("You begin reciting the bifurcation invocation."); // 15788
    assert_eq!(v["kind"], "invocationChange", "{v}");
    assert_eq!(v["invocation"], "bifurcation", "{v}");
    let v = parsed("You assume a weapon affinity stance."); // 15648
    assert_eq!(v["kind"], "stanceChange", "{v}");
}
