use super::CollectionLogModule;
use crate::event::Event;
use crate::EqModule;
use serde_json::{json, Value};

fn loot(m: &mut CollectionLogModule, seq: i64, ts: i64, item: &str, disposition: Option<&str>) {
    let mut ev = json!({ "kind": "loot", "seq": seq, "ts": ts, "raw": "l", "item": item, "source": "Reward Chest" });
    if let Some(d) = disposition {
        ev["disposition"] = json!(d);
    }
    m.on_event(&Event::from_json(&ev.to_string()).expect("object"), false);
}

fn rows(m: &CollectionLogModule) -> Value {
    m.snapshot()["state"].clone()
}

/// An Auto-collect loot files its piece by base name with its tier; the cursor moves past it.
#[test]
fn an_auto_collected_loot_files_its_piece() {
    let mut m = CollectionLogModule::new();
    loot(&mut m, 1, 1_000, "Coif of Wrath", Some("collection"));
    loot(
        &mut m,
        2,
        2_000,
        "Elder Spiritist's Bracer +1",
        Some("collection"),
    );
    assert_eq!(
        rows(&m),
        json!([
            { "ts": 1_000, "item": "Coif of Wrath" },
            { "ts": 2_000, "item": "Elder Spiritist's Bracer", "tier": 1 }
        ])
    );
    assert_eq!(m.published_seq(), Some(3));
}

/// Bag loot, a sale, a depot store and a destroy file nothing and announce nothing.
#[test]
fn every_other_loot_files_nothing() {
    let mut m = CollectionLogModule::new();
    loot(&mut m, 1, 1, "Coif of Wrath", None);
    loot(&mut m, 2, 2, "Coif of Wrath", Some("sold"));
    loot(&mut m, 3, 3, "Coif of Wrath", Some("depot"));
    loot(&mut m, 4, 4, "Coif of Wrath", Some("destroyed"));
    assert_eq!(rows(&m), json!([]));
    assert_eq!(m.published_seq(), Some(0));
}

/// A piece collected again (taken out, then looted into the book once more) keeps one row, the
/// newer filing, case folded on the base name.
#[test]
fn a_second_filing_moves_the_row() {
    let mut m = CollectionLogModule::new();
    loot(&mut m, 1, 1_000, "Deepwater Bracer", Some("collection"));
    loot(&mut m, 2, 2_000, "Coif of Wrath", Some("collection"));
    loot(&mut m, 3, 3_000, "deepwater bracer +2", Some("collection"));
    assert_eq!(
        rows(&m),
        json!([
            { "ts": 2_000, "item": "Coif of Wrath" },
            { "ts": 3_000, "item": "deepwater bracer", "tier": 2 }
        ])
    );
}

/// A rebirth clears the ledger: the dead character's book is not this one's.
#[test]
fn a_rebirth_clears_the_ledger() {
    let mut m = CollectionLogModule::new();
    loot(&mut m, 1, 1, "Coif of Wrath", Some("collection"));
    m.on_event(
        &Event::from_json(r#"{"kind":"epoch","seq":2,"ts":2,"raw":""}"#).expect("object"),
        false,
    );
    assert_eq!(rows(&m), json!([]));
    assert_eq!(m.published_seq(), Some(3));
}

/// The state saved and restored serves the same rows (a restart keeps them), and a later filing
/// still folds onto them.
#[test]
fn a_checkpoint_round_trips() {
    let mut m = CollectionLogModule::new();
    loot(&mut m, 1, 1_000, "Coif of Wrath", Some("collection"));
    loot(
        &mut m,
        2,
        2_000,
        "Elder Spiritist's Bracer +1",
        Some("collection"),
    );
    let mut saved = Vec::new();
    m.save_state(&mut saved).expect("saved");
    let mut back = CollectionLogModule::new();
    back.restore_state(&saved).expect("restored");
    assert_eq!(rows(&back), rows(&m));
    assert_eq!(back.published_seq(), m.published_seq());
    loot(&mut back, 3, 3_000, "Coif of Wrath", Some("collection"));
    assert_eq!(rows(&back)[1]["ts"], 3_000);
}

/// A merge into the book's copy (`created` set) files the created tier, and a later merge moves the row up.
#[test]
fn a_merge_into_the_book_files_the_created_tier() {
    let mut m = CollectionLogModule::new();
    let merge = |m: &mut CollectionLogModule, seq: i64, ts: i64, item: &str, created: &str| {
        let ev = json!({ "kind": "loot", "seq": seq, "ts": ts, "raw": "l", "item": item, "source": "a necrosis scarab", "disposition": "collection", "created": created });
        m.on_event(&Event::from_json(&ev.to_string()).expect("object"), false);
    };
    merge(
        &mut m,
        1,
        1_000,
        "Jaundiced Bone Vambraces",
        "Jaundiced Bone Vambraces +1",
    );
    assert_eq!(
        rows(&m),
        json!([{ "ts": 1_000, "item": "Jaundiced Bone Vambraces", "tier": 1 }])
    );
    merge(
        &mut m,
        2,
        2_000,
        "Jaundiced Bone Vambraces +1",
        "Jaundiced Bone Vambraces +2",
    );
    assert_eq!(
        rows(&m),
        json!([{ "ts": 2_000, "item": "Jaundiced Bone Vambraces", "tier": 2 }])
    );
}
