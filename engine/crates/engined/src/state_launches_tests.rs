//! Several launches on the same profile copy, the way a player has them (`state_two_launches`):
//! what each launch writes, what play writes, and whether the next read is the whole write's
//! state. The kit is `state_replay_tests.rs`.

use super::{
    assert_reads_back, attach, census, env_path, fresh_profile, log_lines, ms_since, pick, play,
    settle_writes, sorted, tally, whole_files, JOURNALS, STATE_FILES,
};
use crate::foldsink::FoldSink;
use crate::ingest::{EventSink, SinkInputs};
use std::collections::BTreeMap;
use std::path::Path;
use std::time::Instant;

/// What one launch and the play after it cost, as [`state_two_launches`] reports it.
#[derive(Default)]
struct Session {
    /// `FoldSink::new`: the files and journals read, replayed and seeded, on the ingest thread.
    attach_ms: f64,
    /// What the writer did for the attach before the first beat (a fold-in, or nothing).
    attach_bytes: u64,
    attach_writer_ms: f64,
    hours: f64,
    write_beats: usize,
    /// The ingest thread held per write beat, in order.
    held: Vec<f64>,
    /// Bytes the first write beat put on the disk, and every later one.
    first_beat_bytes: u64,
    /// The first write beat's bytes by file.
    first_beat_files: Vec<(String, u64)>,
    later_bytes: u64,
    /// Whole writes of either file after the attach (fold-ins and whole writes from memory).
    whole_writes: u64,
}

impl Session {
    /// One beat of the play; a write beat is measured, with a census of the profile around it.
    fn beat(&mut self, sink: &mut FoldSink, out: &Path, beat: u64, at: i64) {
        let write_beat = beat.is_multiple_of(crate::state::WRITE_EVERY_BEATS);
        let before = if write_beat {
            census(out)
        } else {
            BTreeMap::new()
        };
        let started = Instant::now();
        sink.tick(at);
        let held = ms_since(started);
        if !write_beat {
            return;
        }
        self.held.push(held);
        settle_writes();
        let after = census(out);
        let mut t = BTreeMap::new();
        tally(&before, &after, &mut t);
        let bytes: u64 = t.values().map(|t| t.bytes).sum();
        self.whole_writes += t
            .keys()
            .filter(|name| name.ends_with(".json") && before.contains_key(*name))
            .count() as u64;
        if self.write_beats == 0 {
            self.first_beat_bytes = bytes;
            self.first_beat_files = t.iter().map(|(name, t)| (name.clone(), t.bytes)).collect();
        } else {
            self.later_bytes += bytes;
        }
        self.write_beats += 1;
    }
}

/// One launch: attach (read, seed), fold every line before `live_from` as the launch read, then
/// play from there to `stop_before` (or the end) with a beat per second of log time.
fn launch(
    log: &Path,
    out: &Path,
    lines: &[String],
    live_from: &str,
    stop_before: Option<&str>,
) -> (FoldSink, Session) {
    let mut s = Session::default();
    let before = census(out);
    let (parser, mut sink, attach_ms) = attach(log, out);
    s.attach_ms = attach_ms;
    let writer = Instant::now();
    settle_writes();
    s.attach_writer_ms = ms_since(writer);
    let mut attach_tally = BTreeMap::new();
    tally(&before, &census(out), &mut attach_tally);
    s.attach_bytes = attach_tally.values().map(|t| t.bytes).sum();
    let played = play(
        &mut sink,
        &parser,
        lines,
        Some(live_from),
        stop_before,
        |sink, n, at| s.beat(sink, out, n, at),
    );
    s.hours = played.hours();
    (sink, s)
}

fn report(name: &str, s: &Session) {
    let held = sorted(&s.held);
    eprintln!(
        "two_launches[{name}]: attach {:.0} ms on the ingest thread; the writer then wrote {:.2} MB in {:.0} ms",
        s.attach_ms,
        s.attach_bytes as f64 / 1e6,
        s.attach_writer_ms
    );
    eprintln!(
        "two_launches[{name}]: first write beat {:.3} MB (held {:.1} ms); play {:.2} h, {} write beats, later beats {:.3} MB ({:.3} MB/h), {} whole write(s)",
        s.first_beat_bytes as f64 / 1e6,
        s.held.first().copied().unwrap_or(0.0),
        s.hours,
        s.write_beats,
        s.later_bytes as f64 / 1e6,
        s.later_bytes as f64 / 1e6 / s.hours.max(1e-9),
        s.whole_writes
    );
    eprintln!(
        "two_launches[{name}]: the first write beat by file: {:?}",
        s.first_beat_files
    );
    eprintln!(
        "two_launches[{name}]: per launch {:.3} MB (attach + first beat); ingest held per write beat p50 {:.1} ms, p90 {:.1} ms, max {:.1} ms",
        (s.attach_bytes + s.first_beat_bytes) as f64 / 1e6,
        pick(&held, 0.5),
        pick(&held, 0.9),
        pick(&held, 1.0)
    );
}

/// Several launches on the same profile copy, the way a player has them: the first on the profile
/// as it was copied (files and their journals), each next one after the play before it. What each
/// launch writes, what play writes, and whether the next read is the whole write's state. Ignored
/// for `state_replay`'s reason; run by hand against COPIES:
///
/// ```text
/// EQC_STATE_LOG=<copy of eqlog_<Name>_<server>.txt> /// EQC_STATE_SEED=<dir: copies of both files, and their .journal files if any> /// EQC_STATE_OUT=<scratch dir, emptied first> /// EQC_STATE_LAUNCHES="[Tue Dec 01|[Wed Dec 02|[Thu Dec 03|[Sat Dec 05" /// cargo test --release -p engined --bin engined state_two_launches -- --ignored --nocapture
/// ```
///
/// Each launch folds every line before its own start as the launch read and plays until the next
/// launch's start (the last to the end of the log). A launch on a profile whose attached bucket
/// holds rows the log has not reached yet (a copy taken later than the first start) restates that
/// bucket, which is right but not a launch a player has: the re-launches are the real ones.
///
/// With `EQC_STATE_WHOLE=<dir>`, the whole files a write from memory would give at the end are
/// written there, and each launch's starting profile is kept beside `EQC_STATE_OUT` as
/// `<out>.before-<n>`, for the app's reader to be timed and compared on (`readEngineState`).
#[test]
#[ignore = "needs a log copy and a profile copy: see the doc comment"]
fn state_two_launches() {
    let (Some(log), Some(seed), Some(out)) = (
        env_path("EQC_STATE_LOG"),
        env_path("EQC_STATE_SEED"),
        env_path("EQC_STATE_OUT"),
    ) else {
        eprintln!(
            "state_two_launches: EQC_STATE_LOG, EQC_STATE_SEED and EQC_STATE_OUT are required"
        );
        return;
    };
    let starts: Vec<String> = std::env::var("EQC_STATE_LAUNCHES")
        .expect("EQC_STATE_LAUNCHES")
        .split('|')
        .map(str::to_owned)
        .collect();
    let keep = env_path("EQC_STATE_WHOLE").is_some();
    fresh_profile(&seed, &out, &[STATE_FILES, JOURNALS].concat(), false);
    let lines = log_lines(&log);
    let own = own_key(&log);
    let mut sessions = Vec::new();
    let mut sink = None;
    for (n, start) in starts.iter().enumerate() {
        drop(sink.take());
        let label = format!("launch {} at {start}", n + 1);
        for (name, (len, _)) in census(&out) {
            eprintln!("two_launches: before {label} {name} is {len} bytes");
        }
        if keep {
            copy_dir(&out, &out.with_extension(format!("before-{}", n + 1)));
        }
        probe_read(&out, &own, &label);
        let (s, session) = launch(
            &log,
            &out,
            &lines,
            start,
            starts.get(n + 1).map(String::as_str),
        );
        report(&label, &session);
        sink = Some(s);
        sessions.push(session);
    }
    let sink = sink.expect("one launch at least");
    let hours: f64 = sessions.iter().map(|s| s.hours).sum();
    let play: u64 = sessions.iter().map(|s| s.later_bytes).sum();
    let relaunch: Vec<u64> = sessions
        .iter()
        .skip(1)
        .map(|s| s.attach_bytes + s.first_beat_bytes)
        .collect();
    eprintln!(
        "two_launches: all sessions {hours:.2} h of play, later beats {:.3} MB/h; the re-launches wrote {:?} bytes each (attach + first beat)",
        play as f64 / 1e6 / hours.max(1e-9),
        relaunch
    );
    settle_writes();
    for (name, (len, _)) in census(&out) {
        eprintln!("two_launches: at the end {name} is {len} bytes");
    }

    // The proof, as `state_replay`'s: the next attach loads what the whole files would give.
    let whole = whole_files(&sink);
    if let Some(dir) = env_path("EQC_STATE_WHOLE") {
        let _ = std::fs::create_dir_all(&dir);
        std::fs::write(dir.join(STATE_FILES[0]), &whole.0).expect("written");
        std::fs::write(dir.join(STATE_FILES[1]), &whole.1).expect("written");
    }
    // The file amended by its journal, byte for byte, as the writer would fold it in now.
    let (ledger_on_disk, overlay_on_disk) = amended_now(&out);
    say_byte_for_byte("ledger", &ledger_on_disk, &whole.0);
    say_byte_for_byte("overlay", &overlay_on_disk, &whole.1);
    let read_ms = assert_reads_back(&out, &whole);
    settle_writes();
    eprintln!("two_launches: the next attach reads the whole write's state (read {read_ms:.0} ms)");
}

/// The attached character's bucket key, which the attach's read takes the disk's copy of.
fn own_key(log: &Path) -> String {
    let character = crate::ingest::character_of(log);
    let clock = eqlog::Clock::new(eqlog::host_timezone());
    crate::foldsink::source_key(&SinkInputs {
        log,
        character: character.as_deref(),
        db: None,
        clock: &clock,
        attached_at_ms: 0,
        state_dir: None,
        key: None,
    })
}

/// Each file in `out` amended by its journal, as the writer would fold it in now (the file alone
/// when there is nothing to fold): the ledger, then the overlay.
fn amended_now(out: &Path) -> (String, String) {
    let read = |name: &str| std::fs::read_to_string(out.join(name)).unwrap_or_default();
    let (ledger, overlay) = (read(STATE_FILES[0]), read(STATE_FILES[1]));
    let ledger_on_disk = crate::state_journal::compact_ledger(&ledger, &read(JOURNALS[0]))
        .0
        .unwrap_or(ledger);
    let overlay_on_disk = crate::state_journal::compact_overlay(&overlay, &read(JOURNALS[1]))
        .0
        .unwrap_or(overlay);
    (ledger_on_disk, overlay_on_disk)
}

fn say_byte_for_byte(what: &str, on_disk: &str, whole: &str) {
    eprintln!(
        "two_launches: {what} on disk (file + journal) {} the whole write ({} and {} bytes)",
        if on_disk == whole {
            "is byte for byte"
        } else {
            "is NOT byte for byte"
        },
        on_disk.len(),
        whole.len()
    );
}

/// A directory's files copied into another, emptied first.
fn copy_dir(from: &Path, to: &Path) {
    let _ = std::fs::remove_dir_all(to);
    std::fs::create_dir_all(to).expect("a copy");
    for entry in std::fs::read_dir(from).expect("the profile").flatten() {
        std::fs::copy(entry.path(), to.join(entry.file_name())).expect("copied");
    }
}

/// An attach's read of the state files alone (`StateDir::read`, what the ingest thread waits for
/// before the first byte is folded), and what the writer then does for it, on fresh copies of
/// `dir`: the median of five.
fn probe_read(dir: &Path, own: &str, label: &str) {
    let probe = dir.with_extension("probe");
    let (mut read, mut writer, mut bytes) = (Vec::new(), Vec::new(), 0u64);
    for _ in 0..5 {
        copy_dir(dir, &probe);
        let before = census(&probe);
        let at = Instant::now();
        let state = crate::state::StateDir::new(&probe).read(Some(own));
        read.push(ms_since(at));
        drop(state);
        let at = Instant::now();
        settle_writes();
        writer.push(ms_since(at));
        let mut t = BTreeMap::new();
        tally(&before, &census(&probe), &mut t);
        bytes = t.values().map(|t| t.bytes).sum();
    }
    let median = |mut v: Vec<f64>| {
        v.sort_by(f64::total_cmp);
        v[v.len() / 2]
    };
    eprintln!(
        "two_launches: read probe, {label}: the attach's read {:.0} ms (median of 5); the writer then {:.0} ms, {:.2} MB",
        median(read),
        median(writer),
        bytes as f64 / 1e6
    );
    let _ = std::fs::remove_dir_all(&probe);
}
