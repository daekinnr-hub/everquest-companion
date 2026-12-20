//! The turn-ins module when the trade window closes with no cancel line: a banker's greeting, a zone
//! change, a camp (the owner's Wind Rune Caza, 2026-09-16), and a repeat offer that is two items.

use super::*;

fn fold(m: &mut TurnInsModule, line: &str) {
    m.on_event(&Event::from_json(line).expect("object"), false);
}

fn given_of(m: &TurnInsModule) -> Value {
    m.snapshot()["state"][0]["given"].clone()
}

#[test]
fn an_offer_before_the_bank_opened_went_back_and_only_the_offer_again_is_given() {
    // the owner's log, 2026-09-16 00:10-00:11: Wizard Schrock, with the bank opened between the offers
    let mut m = TurnInsModule::new(Some("Drywrought"));
    fold(
        &mut m,
        r#"{"kind":"offer","seq":0,"ts":1000,"raw":"o","item":"Wind Rune Caza","npc":"Wizard Schrock"}"#,
    );
    fold(
        &mut m,
        r#"{"kind":"unknown","seq":1,"ts":5000,"raw":"[Wed Sep 16 00:10:29 2026] Chest told you, 'Welcome to my bank!'"}"#,
    );
    fold(
        &mut m,
        r#"{"kind":"offer","seq":2,"ts":36000,"raw":"o","item":"Wind Rune Caza","npc":"Wizard Schrock"}"#,
    );
    fold(
        &mut m,
        r#"{"kind":"offer","seq":3,"ts":37000,"raw":"o","item":"Large Sky Lapis","npc":"Wizard Schrock"}"#,
    );
    fold(
        &mut m,
        r#"{"kind":"trade","seq":4,"ts":40000,"raw":"t","npc":"Wizard Schrock"}"#,
    );
    assert_eq!(
        given_of(&m),
        json!([{ "item": "Wind Rune Caza", "count": 1 }, { "item": "Large Sky Lapis", "count": 1 }])
    );
}

#[test]
fn the_same_item_offered_twice_in_one_trade_is_given_twice() {
    // the mote condenser takes two of a tier as two offers (19 such trades on the owner's log)
    let mut m = TurnInsModule::new(Some("Drywrought"));
    fold(
        &mut m,
        r#"{"kind":"offer","seq":0,"ts":1000,"raw":"o","item":"Mote of Minor Potential","npc":"Constructed Potential"}"#,
    );
    fold(
        &mut m,
        r#"{"kind":"offer","seq":1,"ts":2000,"raw":"o","item":"Mote of Minor Potential","npc":"Constructed Potential"}"#,
    );
    fold(
        &mut m,
        r#"{"kind":"trade","seq":2,"ts":3000,"raw":"t","npc":"Constructed Potential"}"#,
    );
    assert_eq!(
        given_of(&m),
        json!([{ "item": "Mote of Minor Potential", "count": 1 }, { "item": "Mote of Minor Potential", "count": 1 }])
    );
}

#[test]
fn a_zone_change_closes_the_trade_window() {
    let mut m = TurnInsModule::new(Some("Drywrought"));
    fold(
        &mut m,
        r#"{"kind":"offer","seq":0,"ts":1000,"raw":"o","item":"Wind Rune Kala","npc":"Holwin"}"#,
    );
    fold(
        &mut m,
        r#"{"kind":"zone","seq":1,"ts":2000,"raw":"z","zone":"Plane of Sky"}"#,
    );
    fold(
        &mut m,
        r#"{"kind":"trade","seq":2,"ts":3000,"raw":"t","npc":"Holwin"}"#,
    );
    assert_eq!(given_of(&m), json!([]));
}

#[test]
fn a_bankers_greeting_does_not_close_a_trade_with_a_player() {
    // only a player puts an item in the window for you; a bank opened beside a player trade leaves it open
    for player_first in [true, false] {
        let mut m = TurnInsModule::new(Some("Drywrought"));
        let theirs = r#"{"kind":"unknown","seq":0,"ts":1000,"raw":"[Wed Aug 12 20:10:06 2026] Malkil has offered you 1 Skunk Scent Gland."}"#;
        let mine = r#"{"kind":"offer","seq":1,"ts":2000,"raw":"o","item":"Wind Rune Kala","npc":"Malkil"}"#;
        if player_first {
            fold(&mut m, theirs);
            fold(&mut m, mine);
        } else {
            fold(&mut m, mine);
            fold(&mut m, theirs);
        }
        fold(
            &mut m,
            r#"{"kind":"unknown","seq":2,"ts":5000,"raw":"[Wed Aug 12 20:10:09 2026] Chest told you, 'Welcome to my bank!'"}"#,
        );
        fold(
            &mut m,
            r#"{"kind":"trade","seq":3,"ts":6000,"raw":"t","npc":"Malkil"}"#,
        );
        assert_eq!(
            given_of(&m),
            json!([{ "item": "Wind Rune Kala", "count": 1 }]),
            "player first: {player_first}"
        );
    }
}

#[test]
fn a_cancel_still_closes_a_trade_with_a_player() {
    let mut m = TurnInsModule::new(Some("Drywrought"));
    fold(
        &mut m,
        r#"{"kind":"unknown","seq":0,"ts":1000,"raw":"[Wed Aug 12 20:10:06 2026] Malkil has offered you 1 Skunk Scent Gland."}"#,
    );
    fold(
        &mut m,
        r#"{"kind":"offer","seq":1,"ts":2000,"raw":"o","item":"Wind Rune Kala","npc":"Malkil"}"#,
    );
    fold(
        &mut m,
        r#"{"kind":"unknown","seq":2,"ts":3000,"raw":"[Wed Aug 12 20:10:08 2026] Malkil has cancelled the trade."}"#,
    );
    fold(
        &mut m,
        r#"{"kind":"trade","seq":3,"ts":6000,"raw":"t","npc":"Malkil"}"#,
    );
    assert_eq!(given_of(&m), json!([]));
}
