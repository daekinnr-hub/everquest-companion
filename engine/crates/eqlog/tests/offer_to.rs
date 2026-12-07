//! A turn-in line names the item, then the NPC: `You offered 1 <item> to <NPC>.` An item name may
//! hold " to " itself (owner's log, 2026-10-22 23:28:58: `You offered 1 Plea to Freeport to Sir
//! Mollin.`), so the NPC is what follows the LAST " to ".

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
        p.parse_event(&format!("[Thu Oct 22 23:28:58 2026] {text}"), 0, &mut ev),
        "{text}"
    );
    serde_json::from_str(ev.finish()).unwrap()
}

#[test]
fn an_item_named_with_to_is_offered_whole_to_the_npc_after_the_last_to() {
    let v = parsed("You offered 1 Plea to Freeport to Sir Mollin.");
    assert_eq!(v["kind"], "offer");
    assert_eq!(v["item"], "Plea to Freeport");
    assert_eq!(v["npc"], "Sir Mollin");
    let v = parsed("You offered 1 Encoded Missive to Dorian G`Wyn.");
    assert_eq!(v["item"], "Encoded Missive");
    assert_eq!(v["npc"], "Dorian G`Wyn");
    assert_eq!(v["count"], 1);
}

#[test]
fn a_stack_offered_in_one_line_carries_its_count() {
    let v = parsed("You offered 11 Mote of Infinitesimal Potential to Constructed Potential.");
    assert_eq!(v["item"], "Mote of Infinitesimal Potential");
    assert_eq!(v["npc"], "Constructed Potential");
    assert_eq!(v["count"], 11);
    assert_eq!(
        parsed("You offered 1,000 Platinum to Oogmug.")["count"],
        1000
    );
}

#[test]
fn a_bankers_greeting_reaches_the_turn_ins_as_an_unknown_line() {
    // turnins.rs closes an open offer's copy when the same item is offered again after the bank opened
    assert_eq!(
        parsed("Chest told you, 'Welcome to my bank!'")["kind"],
        "unknown"
    );
}
