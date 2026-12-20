//! An NPC handing a quest item over prints `You have been given: <item>` (owner's log, 2026-10-22:
//! 14 lines, Encoded Missive from Ty`Klerr among them). It is an item received, by "given".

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
        p.parse_event(&format!("[Thu Oct 22 22:27:39 2026] {text}"), 0, &mut ev),
        "{text}"
    );
    serde_json::from_str(ev.finish()).unwrap()
}

#[test]
fn a_quest_item_an_npc_hands_over_is_received_by_given() {
    let v = parsed("You have been given: Encoded Missive");
    assert_eq!(v["kind"], "itemReceived");
    assert_eq!(v["item"], "Encoded Missive");
    assert_eq!(v["via"], "given");
    let v = parsed("You have been given: Void-Touched Potential");
    assert_eq!(v["item"], "Void-Touched Potential");
}

#[test]
fn an_item_placed_in_your_inventory_is_received_by_inventory() {
    let v = parsed("Token of Reclamation has been placed in your inventory!");
    assert_eq!(v["kind"], "itemReceived");
    assert_eq!(v["item"], "Token of Reclamation");
    assert_eq!(v["via"], "inventory");
    let v = parsed("Deity Unlock Token has been placed in your inventory!");
    assert_eq!(v["item"], "Deity Unlock Token");
}

#[test]
fn a_parcel_delivery_is_received_by_parcel_with_its_count_and_sender() {
    let v = parsed("You have received a new parcel delivery containing 1 Earring of Experimentation +4 from Rokky!");
    assert_eq!(v["kind"], "itemReceived");
    assert_eq!(v["item"], "Earring of Experimentation +4");
    assert_eq!(v["via"], "parcel");
    assert_eq!(v["count"], 1);
    assert_eq!(v["npc"], "Rokky");
}

#[test]
fn an_item_bought_with_a_currency_is_received_by_bought_and_names_the_currency() {
    let v = parsed("You receive Bixie Stinger from Klok Lagnoz for the  1 Token of Reclamation.");
    assert_eq!(v["kind"], "itemReceived");
    assert_eq!(v["item"], "Bixie Stinger");
    assert_eq!(v["via"], "bought");
    assert_eq!(v["npc"], "Klok Lagnoz");
    assert_eq!(v["source"], "Token of Reclamation");
    assert_eq!(v["amount"], 1);
    let v = parsed("You receive Bixie Stinger from Klok Lagnoz for the 1 Token of Reclamation.");
    assert_eq!(v["via"], "bought", "one space reads the same");
}

#[test]
fn a_coin_sale_stays_coin_and_never_reads_as_a_currency_buy() {
    let v = parsed("You receive 13 platinum 6 gold from Klok Esrek for the Opal(s).");
    assert_eq!(v["kind"], "coin");
    let v = parsed("You receive 6 gold from Zok Zribb.");
    assert_eq!(v["kind"], "coin");
}
