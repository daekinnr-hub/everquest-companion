//! What a copied item page can carry beyond where it dropped (owner, 2026-10-20,
//! plans/DONE/2026-10-20-gaps-item-page-facts.md): the zones it was foraged in, and the tradeskill a
//! combine of it raised. On the parent test file's corpus.

use super::{feed, module, GapsModule};
use crate::event::Event;
use crate::EqModule;
use serde_json::{json, Value};

fn line(text: &str) -> Value {
    json!({ "kind": "unknown", "raw": format!("[Tue Oct 20 22:27:39 2026] {text}") })
}

/// An event at the log's second `sec`: lines of one second share a stamp, as the parser gives them.
fn at(m: &mut GapsModule, seq: i64, sec: i64, mut ev: Value) {
    ev["seq"] = json!(seq);
    ev["ts"] = json!(1_791_339_146_000_i64 + sec * 1000);
    if ev.get("raw").is_none() {
        ev["raw"] = json!(format!("[Tue Oct 20 22:27:39 2026] line {seq}"));
    }
    m.on_event(&Event::from_value(ev), false);
}

fn item_row(m: &GapsModule, name: &str) -> Value {
    let served = m.snapshot()["state"]["rows"].clone();
    let rows = served.as_array().cloned().unwrap_or_default();
    rows.into_iter()
        .find(|r| r["domain"] == "item" && r["name"] == name)
        .unwrap_or(Value::Null)
}

#[test]
fn a_forage_zone_is_kept_apart_from_the_zones_it_was_looted_in() {
    let mut m = module();
    feed(&mut m, 1, json!({ "kind": "zone", "zone": "Qeynos Hills" }));
    feed(&mut m, 2, line("You have scrounged up a Gray Wolf Skull."));
    feed(&mut m, 3, json!({ "kind": "zone", "zone": "Blackburrow" }));
    feed(
        &mut m,
        4,
        json!({ "kind": "loot", "item": "Gray Wolf Skull", "source": "a gnoll" }),
    );
    feed(&mut m, 5, json!({ "kind": "zone", "zone": "Qeynos Hills" }));
    feed(&mut m, 6, line("You have scrounged up a Gray Wolf Skull."));
    let row = item_row(&m, "Gray Wolf Skull");
    assert_eq!(row["kinds"], json!(["foraged", "looted"]));
    assert_eq!(
        row["details"]["zones"]["all"],
        json!(["Blackburrow", "Qeynos Hills"])
    );
    let forage = &row["details"]["forageZones"];
    assert_eq!(
        forage["entries"],
        json!([{ "name": "Qeynos Hills", "n": 2 }])
    );
    assert_eq!(forage["all"], json!(["Qeynos Hills"]));
}

#[test]
fn a_row_never_foraged_has_no_forage_list() {
    let mut m = module();
    feed(&mut m, 1, json!({ "kind": "zone", "zone": "Blackburrow" }));
    feed(
        &mut m,
        2,
        json!({ "kind": "loot", "item": "Gnoll Fang", "source": "a gnoll" }),
    );
    assert!(item_row(&m, "Gnoll Fang")["details"]
        .get("forageZones")
        .is_none());
}

#[test]
fn a_combine_carries_the_tradeskill_its_second_raised_in_either_order() {
    let mut m = module();
    let made = |item: &str| json!({ "kind": "itemReceived", "item": item, "via": "fashioned" });
    let tick = |skill: &str| json!({ "kind": "skillUp", "skill": skill, "value": 4 });
    // A success: the tick first.
    at(&mut m, 1, 10, tick("Jewelry Making"));
    at(&mut m, 2, 10, made("Silver Malachite Ring"));
    // A failure: the tick after the line.
    at(
        &mut m,
        3,
        20,
        line("You lacked the skills to fashion Silver Malachite Ring."),
    );
    at(&mut m, 4, 20, tick("Jewelry Making"));
    // A tick a second off, or of a skill no combine raises, names nothing.
    at(&mut m, 5, 30, tick("Brewing"));
    at(&mut m, 6, 31, made("Bog Juice"));
    at(&mut m, 7, 40, made("Edible Goo"));
    at(&mut m, 8, 40, tick("Kick"));
    let ring = item_row(&m, "Silver Malachite Ring");
    assert_eq!(ring["kinds"], json!(["crafted", "failed-combine"]));
    assert_eq!(
        ring["details"]["tradeskills"]["entries"],
        json!([{ "name": "Jewelry Making", "n": 2 }])
    );
    for item in ["Bog Juice", "Edible Goo"] {
        let row = item_row(&m, item);
        assert_eq!(row["kinds"], json!(["crafted"]), "{item}");
        assert!(row["details"].get("tradeskills").is_none(), "{item}");
    }
}

/// The game's own spelling (`an alternate product`), in the order measured: the failed combine,
/// its raise, the by-product, all in one second. The by-product is an item the log proved, and
/// nothing more: not crafted, placed in no zone, and given no tradeskill.
#[test]
fn a_by_product_is_an_item_seen_and_never_a_crafted_one() {
    let mut m = module();
    let tick = |skill: &str| json!({ "kind": "skillUp", "skill": skill, "value": 2 });
    feed(&mut m, 1, json!({ "kind": "zone", "zone": "The Feerrott" }));
    at(
        &mut m,
        2,
        10,
        line("You lacked the skills to fashion Bog Juice."),
    );
    at(&mut m, 3, 10, tick("Brewing"));
    at(
        &mut m,
        4,
        10,
        line("You have fashioned the items together to create an alternate product: Empty Bottle."),
    );
    let bottle = item_row(&m, "Empty Bottle");
    assert_eq!(bottle["kinds"], json!(["by-product"]));
    assert_eq!(bottle["count"], json!(1));
    assert!(bottle["details"].get("tradeskills").is_none());
    assert!(
        bottle["details"].get("zones").is_none(),
        "where it was made is not where it comes from"
    );
    let juice = item_row(&m, "Bog Juice");
    assert_eq!(juice["kinds"], json!(["failed-combine"]));
    assert_eq!(
        juice["details"]["tradeskills"]["entries"],
        json!([{ "name": "Brewing", "n": 1 }])
    );
}

/// A raise printed after the by-product (not seen on the owner's logs) is still the combine's:
/// the by-product takes no part in the pairing.
#[test]
fn a_by_product_does_not_take_the_combines_raise() {
    let mut m = module();
    at(
        &mut m,
        1,
        10,
        line("You lacked the skills to fashion Bog Juice."),
    );
    at(
        &mut m,
        2,
        10,
        line("You have fashioned the items together to create an alternate product: Empty Bottle."),
    );
    at(
        &mut m,
        3,
        10,
        json!({ "kind": "skillUp", "skill": "Brewing", "value": 2 }),
    );
    assert_eq!(
        item_row(&m, "Bog Juice")["details"]["tradeskills"]["entries"],
        json!([{ "name": "Brewing", "n": 1 }])
    );
    assert!(item_row(&m, "Empty Bottle")["details"]
        .get("tradeskills")
        .is_none());
}

/// The spelling without `an` is not the game's: it is no item line at all.
#[test]
fn the_spelling_the_game_never_prints_files_nothing() {
    let mut m = module();
    feed(
        &mut m,
        1,
        line("You have fashioned the items together to create alternate product: Empty Bottle."),
    );
    assert!(item_row(&m, "Empty Bottle").is_null());
}

/// A known item's forage (owner, 2026-10-21): no Items row, but a `forage` row with the zones, so
/// the tab can check its page's `|foraged`; the four totals stay as they were.
#[test]
fn a_known_item_foraged_is_served_as_proof_and_never_as_an_unknown_item() {
    let mut m = module();
    feed(&mut m, 1, json!({ "kind": "zone", "zone": "Qeynos Hills" }));
    feed(&mut m, 2, line("You have scrounged up a Rat Meat."));
    feed(&mut m, 3, json!({ "kind": "zone", "zone": "Kedge Keep" }));
    feed(&mut m, 4, line("You have scrounged up a Rat Meat."));
    feed(
        &mut m,
        5,
        json!({ "kind": "loot", "item": "Rat Meat", "source": "a large rat" }),
    );
    let state = m.snapshot()["state"].clone();
    let rows = state["rows"].as_array().cloned().unwrap_or_default();
    let forage: Vec<&Value> = rows.iter().filter(|r| r["domain"] == "forage").collect();
    assert_eq!(forage.len(), 1);
    assert_eq!(forage[0]["name"], json!("Rat Meat"));
    assert_eq!(forage[0]["kinds"], json!(["foraged"]));
    assert_eq!(forage[0]["count"], json!(2), "the loot is not a forage");
    assert_eq!(
        forage[0]["details"]["forageZones"]["all"],
        json!(["Kedge Keep", "Qeynos Hills"])
    );
    assert!(item_row(&m, "Rat Meat").is_null());
    // The four totals by name: a domain another branch adds (Notices, 2026-10-22) is no change here.
    for (domain, n) in [("item", 0), ("mob", 1), ("spell", 0), ("merchant", 0)] {
        assert_eq!(state["totals"][domain], json!(n), "{domain}");
    }
}

/// A known item a loot line stored in the tradeskill depot (owner, 2026-10-21): no Items row, but a
/// `depot` row, so the tab can check its page's `[[Category:Tradeskill Ingredient]]`. Kept loot of
/// the same item is no proof; an unknown item stays an Items row; the four totals stay as they were.
#[test]
fn a_known_item_stored_in_the_depot_is_served_as_proof_and_never_as_an_unknown_item() {
    let mut m = module();
    feed(&mut m, 1, json!({ "kind": "zone", "zone": "Befallen" }));
    feed(
        &mut m,
        2,
        json!({ "kind": "loot", "item": "Bone Chips", "source": "a decaying skeleton", "disposition": "depot" }),
    );
    feed(
        &mut m,
        3,
        json!({ "kind": "loot", "item": "Bone Chips", "source": "a decaying skeleton" }),
    );
    feed(
        &mut m,
        4,
        json!({ "kind": "loot", "item": "Rat Meat", "source": "a large rat", "disposition": "sold" }),
    );
    feed(
        &mut m,
        5,
        json!({ "kind": "loot", "item": "Glowing Widget", "source": "a decaying skeleton", "disposition": "depot" }),
    );
    let state = m.snapshot()["state"].clone();
    let rows = state["rows"].as_array().cloned().unwrap_or_default();
    let depot: Vec<&Value> = rows.iter().filter(|r| r["domain"] == "depot").collect();
    assert_eq!(depot.len(), 1, "{depot:?}");
    assert_eq!(depot[0]["name"], json!("Bone Chips"));
    assert_eq!(depot[0]["kinds"], json!(["looted"]));
    assert_eq!(
        depot[0]["count"],
        json!(1),
        "kept loot is not a depot store"
    );
    assert!(item_row(&m, "Bone Chips").is_null());
    assert!(
        !item_row(&m, "Glowing Widget").is_null(),
        "an unknown item is an Items row, whose new page carries the category"
    );
    for (domain, n) in [("item", 1), ("mob", 1), ("spell", 0), ("merchant", 0)] {
        assert_eq!(state["totals"][domain], json!(n), "{domain}");
    }
    assert!(
        state["totals"].get("depot").is_none(),
        "the proof has no total of its own"
    );
}

fn rows_of(m: &GapsModule, domain: &str) -> Vec<Value> {
    let served = m.snapshot()["state"]["rows"].clone();
    served
        .as_array()
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter(|r| r["domain"] == domain)
        .collect()
}

/// A KNOWN item an NPC handed over (owner, 2026-12-05: "sure", an Update row when its page lacks the
/// giver): a `given` proof row, with the give line's giver on it, or one first named by a merchant's
/// offer (the gift the game prints no line for). A known item looted first is a source of its own.
#[test]
fn a_known_item_an_npc_handed_over_is_served_as_given_proof() {
    let mut m = module();
    at(
        &mut m,
        1,
        0,
        json!({ "kind": "zone", "zone": "Neriak - Foreign Quarter" }),
    );
    at(&mut m, 2, 1, line("You say, 'ready'"));
    at(
        &mut m,
        3,
        2,
        line("Scribe Tolpin says, 'Take this to the guard.'"),
    );
    at(
        &mut m,
        4,
        3,
        json!({ "kind": "itemReceived", "item": "Desecrated Kejaar Totem", "via": "given" }),
    );
    at(
        &mut m,
        5,
        4,
        json!({ "kind": "loot", "item": "Rat Meat", "source": "a large rat" }),
    );
    at(
        &mut m,
        6,
        5,
        line("Klok Koglin told you, 'I'll give you 2 copper per Rat Meat'"),
    );
    at(
        &mut m,
        7,
        6,
        line("Klok Koglin told you, 'I'll give you 1 copper for the Giant Scarab Egg Sack.'"),
    );
    let given = rows_of(&m, "given");
    let names: Vec<&str> = given.iter().filter_map(|r| r["name"].as_str()).collect();
    assert_eq!(names.len(), 2, "{given:?}");
    let totem = given
        .iter()
        .find(|r| r["name"] == "Desecrated Kejaar Totem")
        .expect("the give line's item");
    assert_eq!(totem["kinds"], json!(["received"]));
    assert_eq!(
        totem["questFacts"]["givenBy"],
        json!({ "npc": "Scribe Tolpin", "zone": "Neriak - Foreign Quarter", "keywords": ["ready"] })
    );
    let sack = given
        .iter()
        .find(|r| r["name"] == "Giant Scarab Egg Sack")
        .expect("the item first named by an offer");
    assert_eq!(sack["kinds"], json!(["appraised"]));
    assert!(
        item_row(&m, "Giant Scarab Egg Sack").is_null(),
        "a known item is never an Items row"
    );
    let state = m.snapshot()["state"].clone();
    assert_eq!(state["totals"]["item"], json!(0));
    assert!(
        state["totals"].get("given").is_none(),
        "the proof has no total of its own"
    );
}

/// A known item filed as given and then foraged still owes its forage proof.
#[test]
fn a_known_item_handed_over_then_foraged_keeps_its_forage_proof() {
    let mut m = module();
    at(
        &mut m,
        1,
        0,
        json!({ "kind": "zone", "zone": "Qeynos Hills" }),
    );
    at(
        &mut m,
        2,
        1,
        line("Klok Koglin told you, 'I'll give you 2 copper per Rat Meat'"),
    );
    at(&mut m, 3, 2, line("You have scrounged up a Rat Meat."));
    assert_eq!(rows_of(&m, "given").len(), 1);
    let forage = rows_of(&m, "forage");
    assert_eq!(forage.len(), 1, "{forage:?}");
    assert_eq!(
        forage[0]["details"]["forageZones"]["all"],
        json!(["Qeynos Hills"])
    );
    let given = rows_of(&m, "given");
    assert_eq!(
        given[0]["kinds"],
        json!(["appraised", "foraged"]),
        "the proof keeps up with later mentions"
    );
}
