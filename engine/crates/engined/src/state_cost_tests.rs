//! Today's write and an attach's read, phase by phase, on a profile's own files
//! (`state_write_cost`, `state_read_breakdown`). Ignored for `state_replay`'s reason. The kit is
//! `state_replay_tests.rs`.

use super::{env_path, fresh_profile, ms_since, STATE_FILES};
use crate::foldsink::FoldSink;
use crate::ingest::SinkInputs;
use std::time::Instant;

/// Where an attach's read of a profile's state files goes, step by step: run by hand on a copy,
/// `EQC_STATE_SEED=<dir> EQC_STATE_OWN=<bucket key>`.
#[test]
#[ignore = "needs a profile copy"]
fn state_read_breakdown() {
    use crate::state::fingerprint;
    use crate::state_journal::{replay, NewBucket};
    let Some(dir) = env_path("EQC_STATE_SEED") else {
        return;
    };
    let own = std::env::var("EQC_STATE_OWN").unwrap_or_default();
    let read = |name: &str| std::fs::read_to_string(dir.join(name)).unwrap_or_default();
    for _ in 0..3 {
        let mut line = String::new();
        let mut lap = Instant::now();
        let mut step = |what: &str, line: &mut String| {
            line.push_str(&format!(" {what} {:.0}", ms_since(lap)));
            lap = Instant::now();
        };
        let text = read("resist-ledger.json");
        let journal = read("resist-ledger.json.journal");
        step("slurp", &mut line);
        let mut ledger = fold::modules::resist::ledger_file::read_ledger(&text);
        step("parse", &mut line);
        let at = fingerprint(&text);
        step("fingerprint", &mut line);
        let how = replay(&mut ledger.sources, None, &at, &journal, NewBucket::Sorted);
        step(&format!("replay({} rec)", how.applied), &mut line);
        let mine = ledger.sources.iter().find(|s| s.key == own);
        let disk = mine.and_then(|s| crate::state_track::OnDisk::of_rows(&s.rows));
        step("on_disk", &mut line);
        let text = read("message-overlay.json");
        let journal = read("message-overlay.json.journal");
        let mut overlay = fold::overlay_file::read_register(&text);
        let at = fingerprint(&text);
        replay(&mut overlay, None, &at, &journal, NewBucket::Appended);
        step("overlay all", &mut line);
        let mine = overlay.iter().find(|s| s.key == own);
        let odisk = mine.and_then(|s| crate::state_track::OnDisk::of_messages(&s.messages));
        step("overlay on_disk", &mut line);
        eprintln!(
            "read_breakdown (ms):{line}; disk copies {} {}",
            disk.is_some(),
            odisk.is_some()
        );
    }
}

/// Today's write, phase by phase, on a profile's own files: every bucket seeded and kept (the log
/// named is nobody's, so no bucket is discarded), then one build, serialize, fingerprint and
/// durable write of each file. Ignored for `state_replay`'s reason.
#[test]
#[ignore = "needs a profile copy: see the module header"]
fn state_write_cost() {
    let (Some(seed), Some(out)) = (env_path("EQC_STATE_SEED"), env_path("EQC_STATE_OUT")) else {
        eprintln!("state_write_cost: EQC_STATE_SEED and EQC_STATE_OUT are required");
        return;
    };
    fresh_profile(&seed, &out, &STATE_FILES, true);
    let log = out.join("eqlog_Nobody_nowhere.txt");
    let clock = eqlog::Clock::new(eqlog::host_timezone());
    let started = Instant::now();
    let sink = FoldSink::new(&SinkInputs {
        log: &log,
        character: Some("Nobody"),
        db: None,
        clock: &clock,
        attached_at_ms: 1_800_000_000_000,
        state_dir: Some(&out),
        key: None,
    });
    eprintln!(
        "state_write_cost: attach read + seed {:.0} ms",
        ms_since(started)
    );
    for round in 0..3 {
        let resist = sink.fold.registry.resist().expect("resist");
        let t = Instant::now();
        let file = resist.user_ledger_file();
        let build = ms_since(t);
        let t = Instant::now();
        let text = serde_json::to_string(&file).expect("serializes");
        let ser = ms_since(t);
        let t = Instant::now();
        let stamp = crate::state::fingerprint(&text);
        let fp = ms_since(t);
        let t = Instant::now();
        crate::state::write_durable(&out.join("resist-ledger.json"), &text).expect("written");
        let disk = ms_since(t);
        eprintln!(
            "state_write_cost[{round}] ledger {} bytes: build {build:.1} ms, serialize {ser:.1} ms, fingerprint {fp:.1} ms ({stamp}), write+fsync+rename {disk:.1} ms",
            text.len()
        );
        let buffs = sink.fold.registry.buffs().expect("buffs");
        let t = Instant::now();
        let file = fold::overlay_file::register_file_of(buffs.overlay_register());
        let build = ms_since(t);
        let t = Instant::now();
        let text = serde_json::to_string(&file).expect("serializes");
        let ser = ms_since(t);
        let t = Instant::now();
        let stamp = crate::state::fingerprint(&text);
        let fp = ms_since(t);
        let t = Instant::now();
        crate::state::write_durable(&out.join("message-overlay.json"), &text).expect("written");
        let disk = ms_since(t);
        eprintln!(
            "state_write_cost[{round}] overlay {} bytes: build {build:.1} ms, serialize {ser:.1} ms, fingerprint {fp:.1} ms ({stamp}), write+fsync+rename {disk:.1} ms",
            text.len()
        );
    }
}
