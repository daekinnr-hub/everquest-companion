//! The Veeshan's Peak raid target "Drolvarg Looters" (owner, 2026-12-13: "i killed that 7th boss with
//! malkil but it's not reflecting in the app"). `tests/fixtures/vp-drolvarg-looters.log` is the owner's
//! run of 2026-12-13 00:35 to 00:53 cut to the lines that matter, every player renamed (`Primitive` is
//! you; `Fennick`, `Orsolo`, `Tamrel` the group): Commander Grimsnarl with three of the five drolvarg
//! names as his adds, Venril Sathir's parting shout, then the pack of five and its two pets, the chest
//! and the achievement. No line names "Drolvarg Looters"; the kills module files it once, at the last
//! member's death, at the instance's tier.

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::event::Event;
use fold::modules::kills::KillsModule;
use fold::EqModule;
use serde_json::{json, Value};
use std::path::PathBuf;

const ZONE_LINE: &str = "You have entered Veeshan's Peak - Group 2 (Adaptive).";

fn fixture() -> String {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../tests/fixtures/vp-drolvarg-looters.log");
    std::fs::read_to_string(&path).expect("the fixture log")
}

fn fold_kills(text: &str) -> Value {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Primitive".to_string()),
    );
    let mut m = KillsModule::new();
    for (seq, raw) in text.lines().enumerate() {
        let mut ev = Ev::new();
        if parser.parse_event(raw, seq as i64, &mut ev) {
            m.on_event(
                &Event::from_json(ev.finish()).expect("a JSON object"),
                false,
            );
        }
    }
    m.snapshot()["state"]["mobs"].clone()
}

#[test]
fn the_pack_is_one_credited_kill_in_the_peak_at_the_last_members_death() {
    let text = fixture();
    assert!(text.contains(ZONE_LINE));
    let mobs = fold_kills(&text);
    let pack = &mobs["drolvarg looters"];
    assert_eq!(pack["display"], "Drolvarg Looters");
    assert_eq!(pack["count"], 1, "one pack, not five: {pack}");
    assert_eq!(pack["credited"], 1);
    assert_eq!(pack["bestTier"], 2, "Group 2 (Adaptive)");
    assert_eq!(
        pack["zones"],
        json!({ "Veeshan's Peak - Group 2 (Adaptive)": 1 })
    );
    let scoundrel = &mobs["drolvarg scoundrel"];
    assert_eq!(
        pack["lastTs"], scoundrel["lastTs"],
        "filed at the Scoundrel's death, 00:53:33"
    );
    // Grimsnarl's adds and the pack's own members are kills of their own; the pets are other names.
    assert_eq!(mobs["drolvarg mender"]["count"], 2);
    assert_eq!(mobs["drolvarg tracker"]["count"], 1);
    assert_eq!(mobs["drolvarg mender pet"]["count"], 1);
    assert_eq!(mobs["venril sathir"]["count"], 1);
}

#[test]
fn the_same_fight_outside_the_peak_files_no_pack() {
    let text = fixture();
    for zone in ["Karnor's Castle - Group", "The Skyfire Mountains"] {
        let moved = text.replace(ZONE_LINE, &format!("You have entered {zone}."));
        let mobs = fold_kills(&moved);
        assert!(mobs.get("drolvarg looters").is_none(), "{zone}");
        assert_eq!(
            mobs["drolvarg scoundrel"]["count"], 1,
            "{zone}: the members still count"
        );
    }
}
