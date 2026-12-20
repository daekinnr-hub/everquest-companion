//! The buffs snapshot names your live pets whether or not they carry a buff (`state.pets`), so the
//! Buffs overlay's missing reminder has a pet to draw under once its last buff wore off (owner,
//! 2026-12-17). A pet that died is gone from it.
//!
//! Every player name is invented; the pet name comes from the game's own pet-name table.

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::event::Event;
use fold::modules::buffs::{shared_core, BuffsModule};
use fold::spell_facts::SpellFacts;
use fold::EqModule;
use serde_json::{json, Value};

/// Fold `body` from noon, one line a second, and answer the snapshot's `pets`.
fn pets_after(body: &[&str]) -> Value {
    let facts = SpellFacts::project(&eqlog::spelldb::shared());
    let mut buffs = BuffsModule::new(facts.clone(), shared_core(facts));
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        Some(eqlog::spelldb::shared()),
        Some("Thornvale".to_string()),
    );
    for (i, text) in body.iter().enumerate() {
        let raw = format!("[Sat Dec 12 12:00:{i:02} 2026] {text}");
        let mut ev = Ev::new();
        assert!(parser.parse_event(&raw, i as i64, &mut ev), "{raw}");
        buffs.on_event(&Event::from_json(ev.finish()).unwrap(), false);
    }
    buffs.snapshot()["state"]["pets"].clone()
}

const CLAIM: &str = "Vaner told you, 'Attacking a gnoll Master.'";

#[test]
fn a_claimed_pet_with_no_buff_is_in_the_snapshot() {
    assert_eq!(
        pets_after(&[CLAIM]),
        json!([{ "name": "Vaner", "disposition": "summoned" }])
    );
}

#[test]
fn a_pet_that_died_is_gone_from_it() {
    assert_eq!(
        pets_after(&[CLAIM, "Vaner has been slain by a gnoll!"]),
        json!([])
    );
}

#[test]
fn with_no_pet_the_list_is_empty() {
    assert_eq!(pets_after(&["You begin casting Avatar."]), json!([]));
}
