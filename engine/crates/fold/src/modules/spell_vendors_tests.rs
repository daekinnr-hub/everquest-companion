use super::{SpellVendorsModule, SPELL_VENDORS_CAP};
use crate::event::Event;
use crate::EqModule;
use serde_json::{json, Value};

fn feed(m: &mut SpellVendorsModule, line: Value) {
    m.on_event(&Event::from_json(&line.to_string()).expect("object"), false);
}

fn zone(m: &mut SpellVendorsModule, seq: i64, name: &str) {
    feed(m, json!({ "kind": "zone", "seq": seq, "ts": seq, "raw": format!("You have entered {name}."), "zone": name }));
}

fn quote(m: &mut SpellVendorsModule, seq: i64, ts: i64, raw: &str) {
    feed(m, json!({ "kind": "unknown", "seq": seq, "ts": ts, "raw": raw }));
}

fn bought(m: &mut SpellVendorsModule, seq: i64, ts: i64, item: &str, npc: &str, count: i64, raw: &str) {
    feed(
        m,
        json!({ "kind": "purchase", "seq": seq, "ts": ts, "raw": raw, "item": item, "npc": npc, "count": count }),
    );
}

fn rows(m: &SpellVendorsModule) -> Value {
    m.snapshot()["state"].clone()
}

/// The owner's log, 2026-12-08: Defector Jabitzu in New Sebilis Expedition quotes one scroll and sells another.
#[test]
fn a_quote_and_a_purchase_file_the_merchant_zone_price_and_time() {
    let mut m = SpellVendorsModule::new();
    zone(&mut m, 1, "New Sebilis Expedition");
    quote(
        &mut m,
        2,
        10_000,
        "[Tue Dec 08 10:29:32 2026] Defector Jabitzu told you, 'That'll be 36 platinum 6 gold 4 silver per Spell: Alter Plane: Sky.'",
    );
    bought(
        &mut m,
        3,
        20_000,
        "Spell: Alter Plane: Hate",
        "Defector Jabitzu",
        1,
        "[Tue Dec 08 10:29:40 2026] You purchased 1 Spell: Alter Plane: Hate from Defector Jabitzu for 36 platinum 2 gold 5 silver 8 copper.",
    );
    assert_eq!(
        rows(&m),
        json!([
            { "item": "Spell: Alter Plane: Sky", "merchant": "Defector Jabitzu", "zone": "New Sebilis Expedition",
              "copper": 36_640, "quotes": 1, "bought": 0, "firstAt": 10_000, "lastAt": 10_000 },
            { "item": "Spell: Alter Plane: Hate", "merchant": "Defector Jabitzu", "zone": "New Sebilis Expedition",
              "copper": 36_258, "quotes": 0, "bought": 1, "firstAt": 20_000, "lastAt": 20_000 }
        ])
    );
    assert_eq!(m.published_seq(), Some(4), "the cursor moves past the purchase's seq");
}

/// A second sighting of the same pair moves its row: counts, last time, newer price; a purchase of
/// several is split per one.
#[test]
fn a_second_sighting_moves_the_row_and_a_purchase_is_split_per_one() {
    let mut m = SpellVendorsModule::new();
    zone(&mut m, 1, "New Sebilis Expedition");
    quote(&mut m, 2, 1_000, "Defector Jabitzu told you, 'That'll be 36 platinum 6 gold 4 silver per Spell: Alter Plane: Sky.'");
    bought(
        &mut m,
        3,
        2_000,
        "Spell: Alter Plane: Sky",
        "Defector Jabitzu",
        2,
        "You purchased 2 Spell: Alter Plane: Sky from Defector Jabitzu for 72 platinum 5 gold.",
    );
    let r = rows(&m);
    assert_eq!(r.as_array().map(Vec::len), Some(1));
    assert_eq!(r[0]["quotes"], 1);
    assert_eq!(r[0]["bought"], 1);
    assert_eq!(r[0]["copper"], 36_250);
    assert_eq!(r[0]["firstAt"], 1_000);
    assert_eq!(r[0]["lastAt"], 2_000);
}

/// Not a scroll, an upgraded copy, a sale to the merchant: none is filed. A song and a tome are.
#[test]
fn only_plain_scrolls_and_tomes_are_filed() {
    let mut m = SpellVendorsModule::new();
    quote(&mut m, 1, 1, "Xylania Rainsparkle told you, 'That'll be 1437 platinum 4 gold 1 silver 1 copper per Spell Tablet Solution.'");
    quote(&mut m, 2, 2, "Scribe Noglleg told you, 'That'll be 5 platinum per Spell: Burnout +1.'");
    quote(&mut m, 3, 3, "Scribe Noglleg told you, 'I'll give you 2 platinum per Spell: Burnout.'");
    quote(&mut m, 4, 4, "Elesseryl Terussar told you, 'That'll be 2 platinum 1 gold per Song: Selo's Accelerando.'");
    quote(&mut m, 5, 5, "Wanderer Rakshaazi told you, 'That'll be 10 platinum for the Tome of Endless Enchantments.'");
    let items: Vec<String> = rows(&m)
        .as_array()
        .expect("rows")
        .iter()
        .map(|r| r["item"].as_str().expect("item").to_string())
        .collect();
    assert_eq!(items, vec!["Song: Selo's Accelerando", "Tome of Endless Enchantments"]);
    assert!(rows(&m)[0].get("zone").is_none(), "no zone line yet, no zone");
}

/// A rebirth keeps the rows: a merchant's stock is the world's, not the character's.
#[test]
fn a_rebirth_keeps_the_rows_and_the_cap_holds() {
    let mut m = SpellVendorsModule::new();
    quote(&mut m, 1, 1, "Scribe Noglleg told you, 'That'll be 5 platinum per Spell: Burnout.'");
    feed(&mut m, json!({ "kind": "epoch", "seq": 2, "ts": 2, "raw": "rebirth" }));
    assert_eq!(rows(&m).as_array().map(Vec::len), Some(1));
    for i in 0..SPELL_VENDORS_CAP + 5 {
        let seq = 10 + i as i64;
        quote(&mut m, seq, seq, &format!("Scribe Noglleg told you, 'That'll be 5 platinum per Spell: Test {i}.'"));
    }
    assert_eq!(rows(&m).as_array().map(Vec::len), Some(SPELL_VENDORS_CAP));
}
