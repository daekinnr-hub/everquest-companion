use super::{depot_move_of, key_ring_of, scribed_of, OwnedLogModule};
use crate::event::Event;
use crate::EqModule;
use serde_json::json;

fn line(m: &mut OwnedLogModule, seq: i64, ts: i64, text: &str) {
    let raw = format!("[Tue Dec 08 10:06:25 2026] {text}");
    let ev = json!({ "kind": "unknown", "seq": seq, "ts": ts, "raw": raw });
    m.on_event(&Event::from_json(&ev.to_string()).expect("object"), false);
}

/// The owner's lines (2026-12-08), each read to its name or move; the near misses read nothing.
#[test]
fn each_line_shape_reads_its_name_or_move() {
    assert_eq!(
        scribed_of("You have finished scribing Eradicate Disease."),
        Some("Eradicate Disease")
    );
    assert_eq!(
        scribed_of("You have finished scribing Turgur's Insects."),
        Some("Turgur's Insects")
    );
    assert_eq!(
        scribed_of("You already have scribed the Spell: Spirit of Khati Sha in your book."),
        Some("Spirit of Khati Sha")
    );
    assert_eq!(scribed_of("Beginning to scribe Eradicate Disease..."), None);
    assert_eq!(
        key_ring_of("A Stone Key has been added to your key ring."),
        Some("A Stone Key")
    );
    assert_eq!(
        key_ring_of("Trakanon Idol has been added to your key ring."),
        Some("Trakanon Idol")
    );
    assert_eq!(
        key_ring_of("Only Equipment items may be placed in the Equipment key ring."),
        None
    );
    assert_eq!(
        depot_move_of("You have deposited 300 Bat Wing to your personal depot."),
        Some(("Bat Wing", 300))
    );
    assert_eq!(
        depot_move_of("You have taken 385 Fresh Fish from your personal depot."),
        Some(("Fresh Fish", -385))
    );
    assert_eq!(
        depot_move_of("You have deposited 1 Mammoth's Hide to your personal depot."),
        Some(("Mammoth's Hide", 1))
    );
    assert_eq!(
        depot_move_of("You have deposited Bat Wing to your personal depot."),
        None
    );
    assert_eq!(
        key_ring_of("Soandso tells the guild, 'Trakanon Idol has been added to your key ring."),
        None
    );
}

/// Rows file by name (the latest line kept), depot moves all kept, and the cursor moves with each.
#[test]
fn rows_file_and_the_cursor_moves() {
    let mut m = OwnedLogModule::new();
    line(&mut m, 1, 1_000, "You have finished scribing Regrowth.");
    line(
        &mut m,
        2,
        2_000,
        "You have deposited 300 Bat Wing to your personal depot.",
    );
    line(
        &mut m,
        3,
        3_000,
        "You already have scribed the Spell: regrowth in your book.",
    );
    line(
        &mut m,
        4,
        4_000,
        "A Stone Key has been added to your key ring.",
    );
    line(
        &mut m,
        5,
        5_000,
        "You have taken 12 Bat Wing from your personal depot.",
    );
    line(&mut m, 6, 6_000, "You have entered Oggok.");
    let s = &m.snapshot()["state"];
    assert_eq!(s["scribed"], json!([{ "ts": 3_000, "name": "regrowth" }]));
    assert_eq!(
        s["keyRing"],
        json!([{ "ts": 4_000, "name": "A Stone Key" }])
    );
    assert_eq!(
        s["depot"],
        json!([{ "ts": 2_000, "item": "Bat Wing", "n": 300 }, { "ts": 5_000, "item": "Bat Wing", "n": -12 }])
    );
    assert_eq!(
        m.published_seq(),
        Some(6),
        "the unread zone line does not move it"
    );
}

/// A rebirth clears everything; a checkpoint round trip keeps it.
#[test]
fn a_rebirth_clears_and_a_checkpoint_keeps() {
    let mut m = OwnedLogModule::new();
    line(
        &mut m,
        1,
        1_000,
        "Trakanon Idol has been added to your key ring.",
    );
    let mut saved = Vec::new();
    m.save_state(&mut saved).expect("saves");
    let mut back = OwnedLogModule::new();
    back.restore_state(&saved).expect("restores");
    assert_eq!(back.snapshot(), m.snapshot());
    let ev = json!({ "kind": "epoch", "seq": 2, "ts": 2_000, "raw": "e" });
    m.on_event(&Event::from_json(&ev.to_string()).expect("object"), false);
    assert_eq!(m.snapshot()["state"]["keyRing"], json!([]));
}
