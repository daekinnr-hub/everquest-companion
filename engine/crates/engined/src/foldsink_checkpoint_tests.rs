//! The fold checkpoint law in the production world: a `FoldSink` (the knowledge corpus installed),
//! the app's five define families pushed, and both persisted files seeded. `fold`'s own law
//! (`fold/tests/checkpoint_resume.rs`) runs the parity world, where the gaps module checks nothing
//! (no corpus), no define has been pushed and no bucket was seeded; this is the half it cannot see:
//! the gaps state (about 45 types, a flattened field, the `Details` writer), the define-derived
//! state and the seeded resist and overlay buckets.
//!
//! Small on purpose so the ordinary engine test run carries it: five committed logs chosen for
//! what the gaps module files from them (a con pair run, a crawl, the faction log, a quest's kill
//! credit, and items destroyed: an unknown one looted first, an unknown one only ever destroyed, a
//! known one and a scroll known by its spell), three cuts each. A sink with the corpus costs about a second to build in a debug build
//! and the law builds one per cut, so the reviewer's run over every committed log (147, about 13
//! minutes) is a dev check, not this test.
//!
//! At each cut: the checkpoint restored into a fresh sink built the same way, read back and saved
//! again part by part (canonical: a set's order is its hash's), then handed the rest of the log
//! and compared with the full read on everything a reader is served, at the end and after the
//! go-live tick, and on the whole saved state at the end.

use super::super::FoldSink;
use crate::ingest::SinkInputs;
use fold::checkpoint::{everything, feed, go_live};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

/// Each log and whose it is.
const LOGS: [(&str, &str); 5] = [
    ("w69-consider-pairs.log", "Primitive"),
    ("dc-sebilis-guard-kills.log", "Primitive"),
    ("faction-log.log", "Primitive"),
    ("quest-kill-credit.log", "Drywrought"),
    ("gaps-destroy-sightings.log", "Drywrought"),
];

/// Cuts per log: the middle line end, plus the empty start and the whole file (the landing).
const PARTS: usize = 2;

use fold::checkpoint::{canonical_parts as parts, parts_difference as state_difference};

/// The fold's saved state, part by part, canonical.
fn state(fold: &fold::Fold) -> Vec<(String, Value)> {
    let mut body = Vec::new();
    fold.save_checkpoint(&mut body).expect("a checkpoint");
    parts(&body)
}

fn cuts_of(bytes: &[u8]) -> Vec<usize> {
    let ends: Vec<usize> = (0..bytes.len())
        .filter(|&i| bytes[i] == b'\n')
        .map(|i| i + 1)
        .collect();
    let mut cuts: Vec<usize> = (1..PARTS).map(|q| ends[ends.len() * q / PARTS]).collect();
    cuts.extend([0, *ends.last().expect("a line end")]);
    cuts.sort_unstable();
    cuts.dedup();
    cuts
}

/// The app's defines, made from what a first read shows: watches on mobs it saw die (two marked
/// several-of-a-name with a custom clock), its group mates trusted, two alerts, a roster edit and
/// a class correction over the last ten minutes.
fn defines_for(probe: &fold::Fold) -> Vec<(&'static str, Value)> {
    let snaps = probe.registry.snapshots();
    let state_of = |id: &str| {
        snaps["modules"]
            .as_array()
            .into_iter()
            .flatten()
            .find(|m| m["id"] == id)
            .map_or(Value::Null, |m| m["snapshot"]["state"].clone())
    };
    let watches: Vec<Value> = state_of("respawn")["recent"]
        .as_array()
        .into_iter()
        .flatten()
        .take(6)
        .enumerate()
        .map(|(i, c)| match i % 2 {
            0 => json!({ "key": c["key"], "display": c["display"] }),
            _ => json!({ "key": c["key"], "display": c["display"], "customSec": 400, "sharedName": true }),
        })
        .collect();
    let mates: Vec<Value> = state_of("roster")["members"]
        .as_array()
        .into_iter()
        .flatten()
        .take(4)
        .map(|m| m["name"].clone())
        .collect();
    let last = probe.last_ts();
    let alert = |id: &str, trigger: Value| {
        json!({ "id": id, "name": id, "enabled": true, "trigger": trigger, "volume": 0.8,
                "sound": { "packId": "classic", "soundId": "bell" }, "audio": "sound" })
    };
    vec![
        (
            "alerts",
            json!([
                alert("a1", json!({ "type": "raw", "regex": "slain" })),
                alert("a2", json!({ "type": "event", "kind": "loot" })),
            ]),
        ),
        (
            "buffTrust",
            json!({ "externals": mates, "procDebuffs": true, "procSpells": [], "unknownSource": true, "durations": {} }),
        ),
        ("respawn", json!({ "watches": watches })),
        (
            "combo",
            json!([{ "startTs": last - 600_000, "classes": ["ENC", "ROG"], "setAt": last }]),
        ),
        (
            "roster",
            json!([{ "action": "add", "key": "rowel", "name": "Rowel", "setAt": last }]),
        ),
    ]
}

/// The two persisted files: another character's bucket, and a stale one of each log's own, which
/// the attach discards and the fold states again.
/// `tag` names the folder: the tests run in parallel and must not share one.
fn seeded_profile(tag: &str) -> PathBuf {
    let dir = super::scratch(tag);
    let ledger = super::ledger_of(&[
        ("other_freeport", "a mob"),
        ("primitive_freeport", "a stale mob"),
        ("drywrought_freeport", "a stale mob"),
    ]);
    std::fs::write(dir.join("resist-ledger.json"), ledger).expect("the ledger is written");
    let overlay = super::overlay_of(&[
        "other_freeport",
        "primitive_freeport",
        "drywrought_freeport",
    ]);
    std::fs::write(dir.join("message-overlay.json"), overlay).expect("the register is written");
    dir
}

/// The law over one log in the production world. Failures are collected, not panicked, so one
/// run names every log and cut that broke.
fn law((name, character): (&str, &str), profile: &Path, failures: &mut Vec<String>) -> Value {
    let tz = eqlog::Tz::get("America/Los_Angeles").expect("a zone");
    let clock = eqlog::Clock::new(tz);
    let bytes = std::fs::read(
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../tests/fixtures")
            .join(name),
    )
    .expect("a committed log");
    let parser = eqlog::parser_for(character, tz);
    let log_name = format!("eqlog_{character}_freeport.txt");
    let log = Path::new(&log_name);
    let build = |defines: &[(&str, Value)]| {
        let mut sink = FoldSink::new(&SinkInputs {
            log,
            character: Some(character),
            db: parser.spell_db(),
            clock: &clock,
            attached_at_ms: 1_787_181_707_000,
            state_dir: Some(profile),
            key: None,
        });
        for (family, payload) in defines {
            assert!(
                sink.fold.registry.define(family, payload),
                "{family} was not taken"
            );
        }
        sink
    };
    // The probe that names the log's mobs and mates needs no corpus, and is cheap without one.
    let mut probe = fold::Fold::new(fold::registered(fold::ClusterDeps::default()), i64::MAX);
    feed(&mut probe, &parser, 0, &bytes, 0);
    let defines = defines_for(&probe);

    let mut full = build(&defines);
    let mut saved: Vec<(usize, i64, Vec<u8>)> = Vec::new();
    let (mut at, mut seq) = (0usize, 0i64);
    for cut in cuts_of(&bytes) {
        seq = feed(&mut full.fold, &parser, at as u64, &bytes[at..cut], seq);
        at = cut;
        let mut body = Vec::new();
        full.fold.save_checkpoint(&mut body).expect("a checkpoint");
        saved.push((cut, seq, body));
    }
    feed(&mut full.fold, &parser, at as u64, &bytes[at..], seq);
    let (want, want_state) = (everything(&full.fold), state(&full.fold));
    go_live(&mut full.fold);
    let want_live = everything(&full.fold);

    for (cut, seq, body) in &saved {
        let mut resumed = build(&defines);
        if let Err(e) = resumed.fold.restore_checkpoint(body) {
            failures.push(format!("{name} @{cut}: refused: {e}"));
            continue;
        }
        if let Some(d) = state_difference(&parts(body), &state(&resumed.fold)) {
            failures.push(format!("{name} @{cut}: read back: {d}"));
        }
        feed(
            &mut resumed.fold,
            &parser,
            *cut as u64,
            &bytes[*cut..],
            *seq,
        );
        if let Some(d) = fold::first_difference(&want, &everything(&resumed.fold)) {
            failures.push(format!("{name} @{cut}: served: {d}"));
        }
        if let Some(d) = state_difference(&want_state, &state(&resumed.fold)) {
            failures.push(format!("{name} @{cut}: state at the end: {d}"));
        }
        go_live(&mut resumed.fold);
        if let Some(d) = fold::first_difference(&want_live, &everything(&resumed.fold)) {
            failures.push(format!("{name} @{cut}: served after go-live: {d}"));
        }
    }
    want
}

/// The destroy log's Items rows on the real corpus, `name [kinds]`: what its checkpoints must carry.
fn item_rows(want: &Value) -> Vec<String> {
    let modules = want["modules"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default();
    let gaps = modules
        .iter()
        .find(|m| m["id"] == "gaps")
        .map(|m| m["snapshot"]["state"]["rows"].clone());
    let rows = gaps.and_then(|r| r.as_array().cloned()).unwrap_or_default();
    let kinds = |r: &Value| {
        r["kinds"]
            .as_array()
            .map(|k| {
                k.iter()
                    .filter_map(Value::as_str)
                    .collect::<Vec<_>>()
                    .join(",")
            })
            .unwrap_or_default()
    };
    rows.iter()
        .filter(|r| r["domain"] == "item")
        .map(|r| format!("{} [{}]", r["name"].as_str().unwrap_or(""), kinds(r)))
        .collect()
}

#[test]
fn a_production_sink_resumes_exactly_with_knowledge_defines_and_seeds() {
    let profile = seeded_profile("checkpoint");
    let mut failures = Vec::new();
    for log in LOGS {
        let want = law(log, &profile, &mut failures);
        // The owner's destroys (2026-12-05): an unknown item looted then destroyed, one only ever
        // destroyed (filed `destroyed`), and none for Bone Chips or `Spell: Reclaim Energy`, known by
        // its spell's page. The rows exist, so the law above carried them across every cut.
        if log.0 == "gaps-destroy-sightings.log" {
            let rows = item_rows(&want);
            if rows
                != [
                    "Dirjadak's Chipped Stein [looted]",
                    "Yulcabis' Axe [destroyed]",
                ]
            {
                failures.push(format!("the destroy log's Items rows: {rows:?}"));
            }
        }
    }
    let _ = std::fs::remove_dir_all(&profile);
    assert!(failures.is_empty(), "{failures:#?}");
}

/// The engine's own path (`EventSink::checkpoint` / `restore`): the checkpoint carries only this
/// log's buckets, and a restore takes every other source from the files as they are at the
/// RESTORE (another character played between the two launches: a bucket changed, one added, one
/// gone). Compared with a full read on the files as they are now, on everything served and on the
/// whole state, every bucket included (plan E6).
#[test]
fn a_restore_takes_every_other_source_from_the_files_as_they_are_now() {
    use crate::ingest::EventSink;
    let then = seeded_profile("checkpoint-then");
    let now = super::scratch("checkpoint-now");
    let ledger = super::ledger_of(&[("third_freeport", "a mob"), ("other_freeport", "an orc")]);
    std::fs::write(now.join("resist-ledger.json"), ledger).expect("the ledger is written");
    let overlay = super::overlay_of(&["third_freeport", "primitive_freeport"]);
    std::fs::write(now.join("message-overlay.json"), overlay).expect("the register is written");
    let tz = eqlog::Tz::get("America/Los_Angeles").expect("a zone");
    let clock = eqlog::Clock::new(tz);
    let mut failures = Vec::new();
    for (name, character) in &LOGS {
        let bytes = std::fs::read(
            Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../../../tests/fixtures")
                .join(name),
        )
        .expect("a committed log");
        let parser = eqlog::parser_for(character, tz);
        let log_name = format!("eqlog_{character}_freeport.txt");
        let sink_on = |profile: &Path| {
            FoldSink::new(&SinkInputs {
                log: Path::new(&log_name),
                character: Some(character),
                db: parser.spell_db(),
                clock: &clock,
                attached_at_ms: 1_787_181_707_000,
                state_dir: Some(profile),
                key: None,
            })
        };
        let cut = cuts_of(&bytes)[1];
        let mut saving = sink_on(&then);
        let seq = feed(&mut saving.fold, &parser, 0, &bytes[..cut], 0);
        let body = saving.checkpoint().expect("a stateDir").expect("a body");
        let mut resumed = sink_on(&now);
        resumed.restore(&body).expect("restored");
        feed(&mut resumed.fold, &parser, cut as u64, &bytes[cut..], seq);
        let mut full = sink_on(&now);
        feed(&mut full.fold, &parser, 0, &bytes, 0);
        if let Some(d) = fold::first_difference(&everything(&full.fold), &everything(&resumed.fold))
        {
            failures.push(format!("{name}: served: {d}"));
        }
        if let Some(d) = state_difference(&state(&full.fold), &state(&resumed.fold)) {
            failures.push(format!("{name}: state: {d}"));
        }
        // The body held this log's buckets and no other.
        let text = String::from_utf8_lossy(&body);
        if text.contains("other_freeport") || text.contains("third_freeport") {
            failures.push(format!(
                "{name}: another source's bucket is in the checkpoint"
            ));
        }
    }
    let _ = std::fs::remove_dir_all(&then);
    let _ = std::fs::remove_dir_all(&now);
    assert!(failures.is_empty(), "{failures:#?}");
}
