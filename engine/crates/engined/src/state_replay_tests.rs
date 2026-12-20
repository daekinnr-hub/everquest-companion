//! The state writer on a real log, measured: how many times each file is written, how many bytes
//! reach the disk, and how long the ingest thread is held on a write beat. Ignored by default — it
//! needs a log and a profile that are not in the repo — and run by hand against COPIES:
//!
//! ```text
//! EQC_STATE_LOG=<copy of eqlog_<Name>_<server>.txt> \
//! EQC_STATE_SEED=<dir holding copies of resist-ledger.json and message-overlay.json> \
//! EQC_STATE_OUT=<scratch dir, emptied first> \
//! EQC_STATE_LIVE_FROM="[Fri Dec 04" \
//! cargo test --release -p engined --lib state_replay -- --ignored --nocapture
//! ```
//!
//! Every line before the first one starting with `EQC_STATE_LIVE_FROM` is the launch read (no
//! beats); from there on the log is replayed as if it were being played: one heartbeat per second
//! of log time, the event stream interleaved at its own timestamps. A gap of more than ten minutes
//! between two lines is jumped (the app was closed or idle; an idle minute writes nothing anyway).
//!
//! This file is also the kit its two siblings share: several launches on one profile
//! (`state_launches_tests.rs`, `state_two_launches`) and a write's and a read's cost phase by phase
//! (`state_cost_tests.rs`).

use super::FoldSink;
use crate::ingest::{Event, EventSink, SinkInputs};
use std::collections::BTreeMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::{Instant, SystemTime};

/// Several launches on the same profile copy, the way a player has them.
#[path = "state_launches_tests.rs"]
mod launches;

/// Today's write and an attach's read, phase by phase, on a profile's own files.
#[path = "state_cost_tests.rs"]
mod costs;

/// A gap longer than this between two lines is not ticked through.
const IDLE_JUMP_MS: i64 = 10 * 60 * 1000;

/// The two files, and their journals beside them.
const STATE_FILES: [&str; 2] = ["resist-ledger.json", "message-overlay.json"];
const JOURNALS: [&str; 2] = ["resist-ledger.json.journal", "message-overlay.json.journal"];

fn env_path(name: &str) -> Option<PathBuf> {
    std::env::var_os(name).map(PathBuf::from)
}

fn ms_since(at: Instant) -> f64 {
    at.elapsed().as_secs_f64() * 1000.0
}

/// Every file in a profile, by name: size and modified time.
type Census = BTreeMap<String, (u64, SystemTime)>;

/// Every file in the profile, by name: size and modified time.
fn census(dir: &Path) -> Census {
    let mut out = BTreeMap::new();
    for entry in std::fs::read_dir(dir)
        .expect("the scratch profile")
        .flatten()
    {
        if let Ok(meta) = entry.metadata() {
            if meta.is_file() {
                out.insert(
                    entry.file_name().to_string_lossy().into_owned(),
                    (meta.len(), meta.modified().expect("an mtime")),
                );
            }
        }
    }
    out
}

/// What one write beat cost, per file touched.
#[derive(Default)]
struct Tally {
    writes: u64,
    bytes: u64,
    /// The generation's first write: the attached character's bucket restated, or a whole file.
    first: Option<u64>,
}

/// The scratch profile `out`, emptied, with the copies of `names` from `seed`: each of them when
/// `required`, else those `seed` holds.
fn fresh_profile(seed: &Path, out: &Path, names: &[&str], required: bool) {
    let _ = std::fs::remove_dir_all(out);
    std::fs::create_dir_all(out).expect("the scratch profile");
    for name in names {
        if required || seed.join(name).exists() {
            std::fs::copy(seed.join(name), out.join(name)).expect("a seed copy");
        }
    }
}

/// Every line of the log copy, as the tail cuts them.
fn log_lines(log: &Path) -> Vec<String> {
    let mut text = Vec::new();
    std::fs::File::open(log)
        .expect("the log copy")
        .read_to_end(&mut text)
        .expect("readable");
    let mut core = eqlog::tail::TailCore::at(0);
    let mut lines: Vec<String> = Vec::new();
    core.consume(&text, |line| lines.push(line.to_owned()));
    lines
}

/// The attach: a parser for the log copy, and the sink on the profile `out` (the files and
/// journals read, replayed and seeded on the ingest thread) with how long that took, in ms.
fn attach(log: &Path, out: &Path) -> (eqlog::parse::Parser, FoldSink, f64) {
    let db = eqlog::spelldb::shared();
    let character = crate::ingest::character_of(log);
    let parser = eqlog::parse::Parser::new(
        eqlog::Clock::new(eqlog::host_timezone()),
        Some(std::sync::Arc::clone(&db)),
        character.clone(),
    );
    let attach = Instant::now();
    let sink = FoldSink::new(&SinkInputs {
        log,
        character: character.as_deref(),
        db: Some(&db),
        clock: parser.clock(),
        attached_at_ms: 1_800_000_000_000,
        state_dir: Some(out),
        key: None,
    });
    let attach_ms = ms_since(attach);
    (parser, sink, attach_ms)
}

/// How far [`play`] went: the events folded, the beats ticked, and when the play went live.
#[derive(Default)]
struct Played {
    events: i64,
    beats: u64,
    live_at: Option<Instant>,
}

impl Played {
    /// The log time ticked through, a beat a second.
    fn hours(&self) -> f64 {
        (self.beats * 1000) as f64 / 3_600_000.0
    }
}

/// The log folded line by line. From the first line starting with `live_from` (never, for `None`)
/// it is played: before each event, a beat for every second of log time up to it, a gap of more
/// than [`IDLE_JUMP_MS`] jumped. `beat` makes each beat (the tick is its to call) and is told the
/// beat's number and log time. Stops before the first line starting with `stop_before`.
fn play(
    sink: &mut FoldSink,
    parser: &eqlog::parse::Parser,
    lines: &[String],
    live_from: Option<&str>,
    stop_before: Option<&str>,
    mut beat: impl FnMut(&mut FoldSink, u64, i64),
) -> Played {
    let mut ev = eqlog::event::Ev::new();
    let mut p = Played::default();
    let mut next_tick: i64 = 0;
    for line in lines {
        if stop_before.is_some_and(|stop| line.starts_with(stop)) {
            break;
        }
        if p.live_at.is_none() && live_from.is_some_and(|from| line.starts_with(from)) {
            p.live_at = Some(Instant::now());
        }
        if !parser.parse_event(line, p.events, &mut ev) {
            continue;
        }
        let (json, payload) = ev.done();
        let ts = payload.ts();
        let live = p.live_at.is_some();
        if live {
            if next_tick == 0 || ts - next_tick > IDLE_JUMP_MS {
                next_tick = ts;
            }
            while next_tick <= ts {
                p.beats += 1;
                beat(sink, p.beats, next_tick);
                next_tick += 1000;
            }
        }
        sink.event(&Event {
            json,
            payload,
            seq: p.events,
            live,
        });
        p.events += 1;
    }
    p
}

/// The value at quantile `q` of an ascending list, 0 for none.
fn pick(sorted: &[f64], q: f64) -> f64 {
    if sorted.is_empty() {
        return 0.0;
    }
    sorted[((sorted.len() - 1) as f64 * q).round() as usize]
}

fn sorted(values: &[f64]) -> Vec<f64> {
    let mut sorted = values.to_vec();
    sorted.sort_by(f64::total_cmp);
    sorted
}

/// What [`state_replay`]'s beats cost the ingest thread, and what the write beats put on the disk.
#[derive(Default)]
struct Beats {
    /// The ingest thread held per write beat.
    write_ms: Vec<f64>,
    /// The beat just before each write beat: what a beat costs with no write in it.
    plain_ms: Vec<f64>,
    tallies: BTreeMap<String, Tally>,
}

impl Beats {
    fn beat(&mut self, sink: &mut FoldSink, out: &Path, beat: u64, at: i64) {
        let before = census(out);
        let started = Instant::now();
        sink.tick(at);
        let held = ms_since(started);
        if (beat + 1).is_multiple_of(crate::state::WRITE_EVERY_BEATS) {
            self.plain_ms.push(held);
        }
        if beat.is_multiple_of(crate::state::WRITE_EVERY_BEATS) {
            self.write_ms.push(held);
            settle_writes();
            tally(&before, &census(out), &mut self.tallies);
        }
    }
}

#[test]
#[ignore = "needs a log copy and a profile copy: see the module header"]
fn state_replay() {
    let (Some(log), Some(seed), Some(out)) = (
        env_path("EQC_STATE_LOG"),
        env_path("EQC_STATE_SEED"),
        env_path("EQC_STATE_OUT"),
    ) else {
        eprintln!("state_replay: EQC_STATE_LOG, EQC_STATE_SEED and EQC_STATE_OUT are required");
        return;
    };
    let live_from = std::env::var("EQC_STATE_LIVE_FROM").unwrap_or_default();
    fresh_profile(&seed, &out, &STATE_FILES, true);
    let (parser, mut sink, read_ms) = attach(&log, &out);
    let lines = log_lines(&log);

    let mut beats = Beats::default();
    let scanning = Instant::now();
    let live_from = (!live_from.is_empty()).then_some(live_from.as_str());
    let played = play(
        &mut sink,
        &parser,
        &lines,
        live_from,
        None,
        |sink, n, at| {
            beats.beat(sink, &out, n, at);
        },
    );
    let scan_end = played.live_at.unwrap_or_else(Instant::now);
    let scan_ms = scan_end.duration_since(scanning).as_secs_f64() * 1000.0;
    eprintln!(
        "state_replay: attach read {read_ms:.0} ms; scan {scan_ms:.0} ms; {} events",
        played.events
    );
    report_beats(&played, &beats);
    for (name, (len, _)) in census(&out) {
        eprintln!("state_replay: at the end {name} is {len} bytes");
    }

    // The proof: what the next attach loads from the disk is what it would load from the whole
    // files written from memory now (the format before the journal).
    let whole = whole_files(&sink);
    // What the journal costs the next attach on the ingest thread: the same read, of the files
    // alone and of the files with their journals.
    settle_writes();
    for with_journal in [false, true] {
        journal_read_cost(&out, with_journal);
    }
    let read_ms = assert_reads_back(&out, &whole);
    let settle_at = Instant::now();
    settle_writes();
    eprintln!(
        "state_replay: the next attach reads the same state as the whole files (read {read_ms:.0} ms; compaction behind it {:.0} ms)",
        ms_since(settle_at)
    );
}

/// [`state_replay`]'s numbers: the ingest thread held per beat, and each file's writes and bytes.
fn report_beats(played: &Played, beats: &Beats) {
    let hours = played.hours();
    let held = sorted(&beats.write_ms);
    let held_total: f64 = beats.write_ms.iter().sum();
    let plain = sorted(&beats.plain_ms);
    let plain_p50 = plain.get(plain.len() / 2).copied().unwrap_or(0.0);
    let plain_total: f64 = beats.plain_ms.iter().sum();
    eprintln!(
        "state_replay: live {hours:.2} h of log time, {} beats, {} write beats",
        played.beats,
        beats.write_ms.len()
    );
    eprintln!(
        "state_replay: ingest held per write beat: p50 {:.1} ms, p90 {:.1} ms, max {:.1} ms, total {:.0} ms ({:.0} ms/h)",
        pick(&held, 0.5),
        pick(&held, 0.9),
        pick(&held, 1.0),
        held_total,
        held_total / hours.max(1e-9)
    );
    eprintln!(
        "state_replay: the beat before each write beat (no write in it): p50 {plain_p50:.1} ms, total {plain_total:.0} ms; so the writes held the ingest {:.0} ms in all ({:.0} ms/h, {:.1} ms a write beat)",
        held_total - plain_total,
        (held_total - plain_total) / hours.max(1e-9),
        (held_total - plain_total) / beats.write_ms.len().max(1) as f64
    );
    let mut all = 0u64;
    for (name, t) in &beats.tallies {
        all += t.bytes;
        let first = t.first.unwrap_or(0);
        eprintln!(
            "state_replay: {name}: {} writes, {:.2} MB, {:.2} MB/h, {:.1} writes/h; first write {:.2} MB, the rest {:.3} MB/h",
            t.writes,
            t.bytes as f64 / 1e6,
            t.bytes as f64 / 1e6 / hours.max(1e-9),
            t.writes as f64 / hours.max(1e-9),
            first as f64 / 1e6,
            (t.bytes - first) as f64 / 1e6 / hours.max(1e-9)
        );
    }
    eprintln!(
        "state_replay: all files: {:.2} MB, {:.2} MB/h",
        all as f64 / 1e6,
        all as f64 / 1e6 / hours.max(1e-9)
    );
}

/// An attach's read of a copy of the profile, the files alone or with their journals.
fn journal_read_cost(out: &Path, with_journal: bool) {
    let copy = out.with_extension(if with_journal {
        "with-journal"
    } else {
        "files-only"
    });
    let _ = std::fs::remove_dir_all(&copy);
    std::fs::create_dir_all(&copy).expect("a copy");
    for entry in std::fs::read_dir(out).expect("the profile").flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if with_journal || !name.ends_with(".journal") {
            std::fs::copy(entry.path(), copy.join(&name)).expect("copied");
        }
    }
    let at = Instant::now();
    let _ = crate::state::StateDir::new(&copy).read(None);
    eprintln!(
        "state_replay: an attach's read, {}: {:.0} ms on the ingest thread",
        if with_journal {
            "files and journals"
        } else {
            "files alone"
        },
        ms_since(at)
    );
    settle_writes();
    let _ = std::fs::remove_dir_all(&copy);
}

/// The whole files a write from memory would give now (the format before the journal): the ledger,
/// then the overlay.
fn whole_files(sink: &FoldSink) -> (String, String) {
    let resist = sink.fold.registry.resist().expect("resist");
    let whole_ledger = serde_json::to_string(&resist.user_ledger_file()).expect("serializes");
    let buffs = sink.fold.registry.buffs().expect("buffs");
    let whole_overlay = serde_json::to_string(&fold::overlay_file::register_file_of(
        buffs.overlay_register(),
    ))
    .expect("serializes");
    (whole_ledger, whole_overlay)
}

/// The proof: the next attach on `out` loads what the whole files would give. Answers how long its
/// read took, in ms.
fn assert_reads_back(out: &Path, (whole_ledger, whole_overlay): &(String, String)) -> f64 {
    let read_at = Instant::now();
    let back = crate::state::StateDir::new(out).read(None);
    let read_ms = ms_since(read_at);
    let today = fold::modules::resist::ledger_file::read_ledger(whole_ledger).sources;
    assert_eq!(
        loaded_rows(back.resist),
        loaded_rows(today),
        "the ledger read back is not the whole write's"
    );
    let today = fold::overlay_file::seeds_of(fold::overlay_file::read_register(whole_overlay));
    assert_eq!(
        format!("{:?}", back.overlay),
        format!("{today:?}"),
        "the overlay read back is not the whole write's"
    );
    read_ms
}

/// Every bucket seeded into a fresh ledger, then its rows in memory order: the state an attach
/// loads, not the bytes it loaded it from.
fn loaded_rows(sources: Vec<fold::modules::resist::ledger_file::LedgerSource>) -> Vec<String> {
    use fold::modules::resist::ledger::ResistLedgerStore;
    use fold::modules::resist::ledger_file::{seed_store, ResistRowFile};
    let mut store = ResistLedgerStore::new();
    seed_store(&mut store, sources);
    let mut out = Vec::new();
    for key in store.source_keys() {
        out.push(key.to_owned());
        for row in store.bucket(key).expect("listed").rows() {
            out.push(serde_json::to_string(&ResistRowFile::of(row)).expect("serializes"));
        }
    }
    out
}

/// Wait for the writes a beat queued, so the census after it sees them.
fn settle_writes() {
    crate::state::settle_writes();
}

/// Bytes a beat put on the disk, by file: a whole file's length when it was replaced, or what was
/// appended when it only grew in place (a journal).
fn tally(before: &Census, after: &Census, tallies: &mut BTreeMap<String, Tally>) {
    for (name, (len, mtime)) in after {
        let wrote = match before.get(name) {
            None => Some(*len),
            Some((was, then)) if then != mtime => {
                if name.ends_with(".journal") && len >= was {
                    Some(len - was)
                } else {
                    Some(*len)
                }
            }
            Some(_) => None,
        };
        if let Some(bytes) = wrote {
            let t = tallies.entry(name.clone()).or_default();
            t.writes += 1;
            t.bytes += bytes;
            t.first.get_or_insert(bytes);
        }
    }
}
