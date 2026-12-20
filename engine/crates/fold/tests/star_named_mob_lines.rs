//! A starred named mob over the owner's real lines (eqlog_Drywrought_oggok.txt, 2026-12-17,
//! verbatim): the game writes `*Deep` on every line about the Monk epic's Deep, so the kill, the
//! loot's corpse and the con must key as `deep`, the name the quest step and the wiki page carry,
//! while the event keeps the star the log printed. Before this the kill never met `Kill Deep` and
//! the `(loot locked)` con read as nothing, so the con card stayed empty.

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::modules::consider::mob_key;
use fold::modules::respawn_wiki::wiki_row;
use serde_json::Value;

fn one(raw: &str) -> Value {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Drywrought".to_string()),
    );
    let mut ev = Ev::new();
    assert!(parser.parse_event(raw, 1, &mut ev), "{raw}");
    serde_json::from_str(&ev.finish()).expect("a JSON object")
}

fn key_of(ev: &Value, field: &str) -> String {
    mob_key(ev[field].as_str().expect("a name"))
}

#[test]
fn you_have_slain_a_starred_mob_keys_as_its_page() {
    let ev = one("[Thu Dec 17 21:19:07 2026] You have slain *Deep!");
    assert_eq!(ev["kind"], "death");
    assert_eq!(ev["name"], "*Deep", "the event keeps what the log printed");
    assert_eq!(ev["bySelf"], true);
    assert_eq!(key_of(&ev, "name"), "deep");
}

#[test]
fn a_starred_mob_slain_by_someone_keys_as_its_page() {
    let ev = one("[Thu Dec 17 00:15:15 2026] *Trunt has been slain by Malkil!");
    assert_eq!(ev["kind"], "death");
    assert_eq!(ev["name"], "*Trunt");
    assert_eq!(ev["killer"], "Malkil");
    assert_eq!(key_of(&ev, "name"), "trunt");
}

#[test]
fn loot_from_a_starred_corpse_keys_its_source_as_the_page() {
    let bag =
        one("[Thu Dec 17 00:13:25 2026] --You have looted a Trunt's Head from *Trunt's corpse.--");
    assert_eq!(bag["kind"], "loot");
    assert_eq!(bag["item"], "Trunt's Head");
    assert_eq!(bag["source"], "*Trunt");
    assert_eq!(key_of(&bag, "source"), "trunt");
    let currency = one(
        "[Thu Dec 17 21:18:23 2026] You looted a Mote of Infinitesimal Potential from *Vorash's corpse and stored it in your currency",
    );
    assert_eq!(currency["source"], "*Vorash");
    assert_eq!(key_of(&currency, "source"), "vorash");
}

#[test]
fn a_loot_locked_con_is_a_con_of_the_page() {
    let deep = one(
        "[Thu Dec 17 21:18:14 2026] *Deep scowls at you, ready to attack -- looks like she would wipe the floor with you! (Lvl: 58) (loot locked)",
    );
    assert_eq!(deep["kind"], "consider", "{deep}");
    assert_eq!(deep["mob"], "*Deep");
    assert_eq!(deep["level"], 58);
    assert_eq!(deep["faction"], "scowls");
    assert_eq!(key_of(&deep, "mob"), "deep");
    // The owner's con card that showed nothing (2026-12-17, Lake of Ill Omen).
    let xen = one(
        "[Thu Dec 17 22:00:00 2026] *Xenevorash scowls at you, ready to attack -- what would you like your tombstone to say? (Lvl: 65) (loot locked)",
    );
    assert_eq!(xen["kind"], "consider", "{xen}");
    assert_eq!(xen["level"], 65);
    assert_eq!(xen["difficulty"], "what would you like your tombstone to say?");
    assert_eq!(key_of(&xen, "mob"), "xenevorash");
}

#[test]
fn the_key_drops_only_a_leading_star() {
    assert_eq!(mob_key("*Guard Willia"), "guard willia");
    assert_eq!(mob_key(" *Deep (3) "), "deep");
    assert_eq!(mob_key("*General V`ghera"), "general v'ghera");
    assert_eq!(mob_key("a rat*"), "a rat*");
}

#[test]
fn a_starred_clock_finds_its_pages_respawn() {
    // The respawn module keys a clock by `id_key` of the log's spelling, `*deep`.
    let row = wiki_row("*deep").expect("the page Deep states a respawn row");
    assert_eq!(row.page, "Deep");
    assert_eq!(wiki_row("deep").map(|r| &r.page), Some(&row.page));
}
