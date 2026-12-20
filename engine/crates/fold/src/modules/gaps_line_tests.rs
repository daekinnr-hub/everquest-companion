//! What a line files: a merchant's quote, the details, a capped list, the coin on a line and a later
//! destroy, on the parent test file's corpus (split out for the factoring bar, 2026-12-06).

use super::*;

/// Owner, 2026-11-10: Darkwood Bowstave was a row only once its window was pasted, and the page
/// said nothing of Zok Rurpp.
#[test]
fn a_merchants_price_quote_files_the_item_with_the_merchant_as_its_source() {
    let mut m = module();
    feed(
        &mut m,
        1,
        json!({ "kind": "zone", "zone": "The Rathe Mountains" }),
    );
    feed(
        &mut m,
        2,
        json!({ "kind": "unknown", "raw": "[Tue Nov 10 00:10:53 2026] Zok Rurpp told you, 'That'll be 226 platinum 7 gold 9 silver 9 copper per Darkwood Bowstave.'" }),
    );
    feed(
        &mut m,
        3,
        json!({ "kind": "unknown", "raw": "[Tue Nov 10 00:11:06 2026] Zok Rurpp told you, 'That'll be 226 platinum 7 gold 9 silver 9 copper per Darkwood Bowstave.'" }),
    );
    let rows = m.snapshot()["state"]["rows"].clone();
    let row = rows
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["name"] == "Darkwood Bowstave")
        .expect("the quoted item is a row");
    assert_eq!(row["kinds"], json!(["quoted"]));
    assert_eq!(row["count"], 2);
    assert_eq!(
        row["details"]["sources"]["entries"],
        json!([{ "name": "Zok Rurpp", "n": 2 }])
    );
    assert_eq!(
        row["details"]["zones"]["entries"],
        json!([{ "name": "The Rathe Mountains", "n": 2 }])
    );
    // A known item quoted is no row, as a known item bought is none.
    feed(
        &mut m,
        4,
        json!({ "kind": "unknown", "raw": "[Tue Nov 10 00:12:00 2026] Zok Rurpp told you, 'That'll be 1 silver per Bone Chips.'" }),
    );
    assert!(m.snapshot()["state"]["rows"]
        .as_array()
        .unwrap()
        .iter()
        .all(|r| r["name"] != "Bone Chips"));
}

#[test]
fn details_say_where_and_from_whom_and_keep_the_last_lines() {
    let mut m = module();
    feed(&mut m, 1, json!({ "kind": "zone", "zone": "Paineel" }));
    feed(
        &mut m,
        2,
        json!({ "kind": "loot", "item": "Glowing Widget", "source": "a nameless thing", "disposition": "depot" }),
    );
    feed(&mut m, 3, json!({ "kind": "zone", "zone": "The Hole" }));
    feed(
        &mut m,
        4,
        json!({ "kind": "loot", "item": "Glowing Widget", "source": "a nameless thing" }),
    );
    feed(
        &mut m,
        5,
        json!({ "kind": "purchase", "item": "Glowing Widget", "npc": "Klok Koglin" }),
    );
    feed(
        &mut m,
        6,
        json!({ "kind": "consider", "mob": "A nameless thing", "level": 12, "faction": "scowls" }),
    );
    feed(
        &mut m,
        7,
        json!({ "kind": "death", "name": "a nameless thing", "bySelf": true }),
    );
    let rows = m.snapshot()["state"]["rows"].clone();
    let item = &rows[0]["details"];
    assert_eq!(
        item["zones"],
        json!({ "entries": [{ "name": "The Hole", "n": 2 }, { "name": "Paineel", "n": 1 }], "distinct": 2, "all": ["Paineel", "The Hole"] })
    );
    assert_eq!(
        item["sources"],
        json!({ "entries": [{ "name": "a nameless thing", "n": 2 }, { "name": "Klok Koglin", "n": 1 }], "distinct": 2 })
    );
    assert_eq!(
        item["dispositions"]["entries"],
        json!([{ "name": "depot", "n": 1 }])
    );
    assert_eq!(
        item["samples"],
        json!([
            "[Tue Oct 06 18:12:26 2026] line 2",
            "[Tue Oct 06 18:12:26 2026] line 4",
            "[Tue Oct 06 18:12:26 2026] line 5"
        ])
    );
    assert!(item.get("drops").is_none(), "an item has no drops list");
    let mob = &rows[1]["details"];
    assert_eq!(
        mob["drops"]["entries"],
        json!([{ "name": "Glowing Widget", "n": 2 }])
    );
    assert_eq!(
        mob["cons"]["entries"],
        json!([{ "name": "L12 scowls", "n": 1 }])
    );
    assert_eq!(
        mob["killers"]["entries"],
        json!([{ "name": "you", "n": 1 }])
    );
}

#[test]
fn a_capped_list_serves_the_most_frequent_and_still_counts_the_rest() {
    let mut m = module();
    let mut seq = 0;
    for zone in 0..10 {
        seq += 1;
        feed(
            &mut m,
            seq,
            json!({ "kind": "zone", "zone": format!("Zone {zone:02}") }),
        );
        for _ in 0..(if zone == 9 { 3 } else { 1 }) {
            seq += 1;
            feed(
                &mut m,
                seq,
                json!({ "kind": "castBegin", "spell": "Totally Made Up" }),
            );
        }
    }
    let zones = m.snapshot()["state"]["rows"][0]["details"]["zones"].clone();
    assert_eq!(zones["distinct"], json!(10));
    let names: Vec<&str> = zones["entries"]
        .as_array()
        .expect("entries")
        .iter()
        .filter_map(|e| e["name"].as_str())
        .collect();
    assert_eq!(names.len(), 8);
    assert_eq!(names[0], "Zone 09", "the most frequent first");
    assert_eq!(
        &names[1..],
        ["Zone 00", "Zone 01", "Zone 02", "Zone 03", "Zone 04", "Zone 05", "Zone 06"]
    );
    // Every zone by name, beyond the cap, for the tab's "this zone" filter.
    assert_eq!(zones["all"].as_array().expect("all").len(), 10);
    assert_eq!(m.snapshot()["state"]["rows"][0]["count"], json!(12));
    assert_eq!(
        m.snapshot()["state"]["rows"][0]["details"]["casters"]["entries"],
        json!([{ "name": "you", "n": 12 }])
    );
}

#[test]
fn the_coin_a_sale_on_loot_or_a_purchase_printed_is_read_off_the_line() {
    let sold = "[Sat Oct 10 16:11:23 2026] You looted a Glowing Widget from a treant's corpse and sold it for 4 platinum, 2 gold, 1 silver and 4 copper.";
    let free = "[Sat Oct 10 16:11:24 2026] You looted a Glowing Widget from a treant's corpse and sold it for free.";
    let bought = "[Sat Oct 10 19:20:04 2026] You purchased 100 Glowing Widgets from Klok Koglin for  5 platinum 2 gold.";
    let mut m = module();
    feed(
        &mut m,
        1,
        json!({ "kind": "loot", "item": "Glowing Widget", "source": "a treant", "disposition": "sold", "raw": sold }),
    );
    feed(
        &mut m,
        2,
        json!({ "kind": "loot", "item": "Glowing Widget", "source": "a treant", "disposition": "sold", "raw": sold }),
    );
    feed(
        &mut m,
        3,
        json!({ "kind": "loot", "item": "Glowing Widget", "source": "a treant", "disposition": "sold", "raw": free }),
    );
    feed(
        &mut m,
        4,
        json!({ "kind": "purchase", "item": "Glowing Widget", "npc": "Klok Koglin", "count": 100, "raw": bought }),
    );
    let d = m.snapshot()["state"]["rows"][0]["details"].clone();
    assert_eq!(
        d["sales"],
        json!({ "entries": [{ "name": "4 platinum 2 gold 1 silver 4 copper", "n": 2 }], "distinct": 1 })
    );
    assert_eq!(d["salesCopper"], json!(2 * 4214));
    assert_eq!(
        d["paid"],
        json!({ "entries": [{ "name": "5 platinum 2 gold", "n": 1 }], "distinct": 1 })
    );
    assert_eq!(d["paidCopper"], json!(5200));
    assert_eq!(
        d["dispositions"]["entries"],
        json!([{ "name": "sold", "n": 3 }]),
        "free is still a sale"
    );

    let mut only_free = module();
    feed(
        &mut only_free,
        1,
        json!({ "kind": "loot", "item": "Glowing Widget", "source": "a treant", "disposition": "sold", "raw": free }),
    );
    let d = only_free.snapshot()["state"]["rows"][0]["details"].clone();
    assert!(
        d.get("sales").is_none() && d.get("salesCopper").is_none(),
        "free is no price"
    );
}

#[test]
fn a_later_destroy_line_adds_its_disposition_and_line_but_no_zone_no_count_no_kind() {
    let mut m = module();
    feed(
        &mut m,
        1,
        json!({ "kind": "zone", "zone": "The Stonebrunt Mountains" }),
    );
    feed(
        &mut m,
        2,
        json!({ "kind": "loot", "item": "Glowing Widget +1", "source": "a highland kobold shaman" }),
    );
    feed(
        &mut m,
        3,
        json!({ "kind": "zone", "zone": "New Sebilis Expedition" }),
    );
    feed(
        &mut m,
        4,
        json!({ "kind": "loot", "item": "Glowing Widget +1", "disposition": "destroyed", "count": 1 }),
    );
    let row = m.snapshot()["state"]["rows"][0].clone();
    assert_eq!(row["count"], json!(1));
    assert_eq!(row["kinds"], json!(["looted"]));
    let d = &row["details"];
    assert_eq!(
        d["zones"],
        json!({ "entries": [{ "name": "The Stonebrunt Mountains", "n": 1 }], "distinct": 1, "all": ["The Stonebrunt Mountains"] })
    );
    assert_eq!(
        d["dispositions"]["entries"],
        json!([{ "name": "destroyed", "n": 1 }])
    );
    assert_eq!(
        d["sources"]["entries"],
        json!([{ "name": "a highland kobold shaman", "n": 1 }])
    );
    assert_eq!(
        d["samples"],
        json!([
            "[Tue Oct 06 18:12:26 2026] line 2",
            "[Tue Oct 06 18:12:26 2026] line 4"
        ])
    );
    // The mob row took the loot line's zone and nothing from the destroy line.
    assert_eq!(
        m.snapshot()["state"]["rows"][1]["details"]["zones"]["distinct"],
        json!(1)
    );
    assert_eq!(
        m.snapshot()["state"]["seen"]["item"],
        json!(1),
        "a disposal is not a name checked"
    );

    // A name the log only ever destroyed: gaps_loot_marks_tests.rs (filed when unknown, with its mark).
}
