//! The fold checkpoint over the wire (plan 2026-12-05 P2): a launch with a `stateDir` writes one at
//! its landing, the next launch resumes from it and reads only what came since, and serves exactly
//! what a full read of the same log serves. Every guard that must turn a resume into a full read is
//! driven through a real engine process, in the order a player could meet them.

mod harness;

use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::{Duration, Instant};

use harness::{
    attach_params, buff_trust_define, combat_snapshot, health, module_snapshot, perf_snapshot,
    Client, Engine,
};
use protocol::generated::{
    EngineMessage, HealthResultStatus, PerfIngest, ReplyResult, SessionAttachParams,
};
use serde_json::{json, Value};

const FIXTURE: &str = "cw2-loadout-swap-aug2.log";
const PATIENCE: Duration = Duration::from_secs(120);

fn fixture_lines() -> Vec<String> {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .ancestors()
        .nth(3)
        .expect("repo root")
        .to_path_buf();
    let text = std::fs::read_to_string(root.join("tests").join("fixtures").join(FIXTURE))
        .expect("the fixture");
    text.split_inclusive('\n').map(str::to_owned).collect()
}

struct Scratch(PathBuf);

impl Scratch {
    fn new(tag: &str) -> Self {
        static N: AtomicU32 = AtomicU32::new(0);
        let dir = std::env::temp_dir().join(format!(
            "engined-checkpoint-{}-{}-{tag}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("profile")).expect("a scratch profile");
        std::fs::create_dir_all(dir.join("fresh")).expect("a second profile");
        Self(dir)
    }
    fn log(&self, name: &str) -> PathBuf {
        self.0.join(format!("eqlog_{name}_freeport.txt"))
    }
    fn profile(&self) -> PathBuf {
        self.0.join("profile")
    }
    fn checkpoint(&self, name: &str) -> PathBuf {
        self.profile()
            .join("fold-checkpoint")
            .join(format!("{}_freeport.json", name.to_lowercase()))
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn append(path: &Path, lines: &[String]) {
    let mut f = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .expect("the log");
    for line in lines {
        f.write_all(line.as_bytes()).expect("append");
    }
    f.flush().expect("flush");
}

/// Send one request and wait for its reply; anything else on the stream is traffic.
fn request(
    client: &mut Client,
    message: &protocol::generated::ClientMessage,
    id: i64,
) -> ReplyResult {
    client.send(message);
    loop {
        match client.recv() {
            EngineMessage::Reply(reply) if *reply.id == id => return reply.result,
            EngineMessage::ErrorReply(err) if *err.id == id => panic!("refused: {err:?}"),
            _ => {}
        }
    }
}

struct Session {
    engine: Engine,
    client: Client,
    id: i64,
}

impl Session {
    /// A watched engine (stderr kept), `defines` pushed, then the attach, then live.
    fn launch(
        log: &Path,
        profile: &Path,
        prior: &[PathBuf],
        trust: Option<&str>,
        env: &[(&str, &str)],
    ) -> Self {
        let engine = Engine::watched_with(env);
        let mut client = engine.connected();
        let mut id = 1;
        if let Some(mate) = trust {
            request(&mut client, &buff_trust_define(id, &[mate]), id);
            id += 1;
        }
        let params = SessionAttachParams {
            character_key: None,
            clock: None,
            log_path: log.to_string_lossy().into_owned(),
            prior_logs: prior
                .iter()
                .map(|p| p.to_string_lossy().into_owned())
                .collect(),
            state_dir: Some(profile.to_string_lossy().into_owned()),
        };
        request(&mut client, &attach_params(id, params), id);
        let mut s = Self { engine, client, id };
        let deadline = Instant::now() + PATIENCE;
        loop {
            s.id += 1;
            let ReplyResult::HealthResult(h) = request(&mut s.client, &health(s.id), s.id) else {
                panic!("a HealthResult");
            };
            if matches!(h.status, HealthResultStatus::Live) {
                break;
            }
            assert!(Instant::now() < deadline, "the fold never went live");
            std::thread::sleep(Duration::from_millis(10));
        }
        s
    }

    fn ingest(&mut self) -> PerfIngest {
        self.id += 1;
        match request(&mut self.client, &perf_snapshot(self.id), self.id) {
            ReplyResult::PerfSnapshotResult(p) => p.ingest,
            other => panic!("a PerfSnapshotResult, got {other:?}"),
        }
    }

    /// Every module's served snapshot, and the combat snapshot without its instant.
    fn served(&mut self) -> Value {
        let mut out = serde_json::Map::new();
        for module in fold::WIRING_ORDER {
            self.id += 1;
            if let ReplyResult::ModuleSnapshotResult(r) =
                request(&mut self.client, &module_snapshot(self.id, module), self.id)
            {
                out.insert(
                    (*module).to_owned(),
                    json!({ "seq": r.seq, "state": r.state }),
                );
            }
        }
        self.id += 1;
        if let ReplyResult::CombatSnapshotResult(r) =
            request(&mut self.client, &combat_snapshot(self.id, None), self.id)
        {
            let mut v = serde_json::to_value(&r).expect("json");
            if let Some(o) = v.as_object_mut() {
                o.remove("now");
            }
            out.insert("combat".to_owned(), v);
        }
        Value::Object(out)
    }

    /// Wait for the engine's word on the landing's checkpoint: written, or not and why.
    fn checkpoint_said(&self) -> String {
        let deadline = Instant::now() + PATIENCE;
        loop {
            if let Some(line) = self.engine.diagnostics().into_iter().find(|l| {
                l.contains("checkpoint: written") || l.contains("checkpoint: not written")
            }) {
                return line;
            }
            assert!(
                Instant::now() < deadline,
                "the landing said nothing about a checkpoint"
            );
            std::thread::sleep(Duration::from_millis(10));
        }
    }
}

fn header_of(path: &Path) -> Value {
    let text = std::fs::read(path).expect("the checkpoint");
    let end = text
        .iter()
        .position(|&b| b == b'\n')
        .expect("a header line");
    serde_json::from_slice(&text[..end]).expect("a header")
}

#[test]
fn a_second_launch_resumes_and_serves_what_a_full_read_serves() {
    let s = Scratch::new("resume");
    let lines = fixture_lines();
    let cut = lines.len() * 2 / 3;
    let log = s.log("Primitive");
    append(&log, &lines[..cut]);
    let covered = std::fs::metadata(&log).expect("log").len();

    // Launch 1: no checkpoint yet, a full read, one written at the landing.
    let mut first = Session::launch(&log, &s.profile(), &[], None, &[]);
    assert_eq!(first.ingest().full_read.as_deref(), Some("no checkpoint"));
    assert!(
        first.checkpoint_said().contains("written,"),
        "{:?}",
        first.engine.diagnostics()
    );
    assert!(first.ingest().checkpoint_ms.is_some());
    drop(first);
    assert_eq!(
        header_of(&s.checkpoint("Primitive"))["live"]["len"],
        json!(covered)
    );

    // The game writes on; launch 2 resumes at the covered end and folds only what came since,
    // verified against a background full read (the dev app's switch).
    append(&log, &lines[cut..]);
    let mut resumed = Session::launch(&log, &s.profile(), &[], None, &[("EQC_VERIFY_RESUME", "1")]);
    let ingest = resumed.ingest();
    assert_eq!(
        ingest.resumed_at,
        Some(i64::try_from(covered).expect("len"))
    );
    assert!(ingest.restore_ms.is_some() && ingest.full_read.is_none());
    let got = resumed.served();

    // The same log read whole, by an engine with no checkpoint (a profile of its own).
    let mut whole = Session::launch(&log, &s.0.join("fresh"), &[], None, &[]);
    let want = whole.served();
    assert_eq!(
        fold::first_difference(&want, &got),
        None,
        "a resumed launch serves what a full read serves"
    );

    let deadline = Instant::now() + PATIENCE;
    let verdict = loop {
        if let Some(v) = resumed.ingest().resume_check {
            break v;
        }
        assert!(Instant::now() < deadline, "the verifier never answered");
        std::thread::sleep(Duration::from_millis(50));
    };
    assert!(verdict.starts_with("equal to a full read"), "{verdict}");
    // The resumed launch's own landing moved the checkpoint to the new end.
    assert!(resumed.checkpoint_said().contains("written,"));
    let end = std::fs::metadata(&log).expect("log").len();
    assert_eq!(
        header_of(&s.checkpoint("Primitive"))["live"]["len"],
        json!(end)
    );
}

#[test]
fn every_guard_turns_a_resume_into_a_full_read() {
    let s = Scratch::new("guards");
    let lines = fixture_lines();
    let half = lines.len() / 2;
    let log = s.log("Primitive");
    let file = s.checkpoint("Primitive");
    append(&log, &lines[..half]);
    let launch = |trust: Option<&str>| Session::launch(&log, &s.profile(), &[], trust, &[]);
    let full_read = |session: &mut Session| session.ingest().full_read;

    let first = launch(None);
    assert!(first.checkpoint_said().contains("written,"));
    drop(first);

    // A setting changed since the checkpoint: one full read, and a checkpoint under the new key.
    let mut changed = launch(Some("Dranix"));
    assert_eq!(
        full_read(&mut changed).as_deref(),
        Some("a setting changed")
    );
    assert!(changed.checkpoint_said().contains("written,"));
    drop(changed);

    // The same settings and nothing new: it resumes, and nothing is written.
    let mut same = launch(Some("Dranix"));
    assert!(same.ingest().resumed_at.is_some());
    assert!(same.checkpoint_said().contains("nothing new"));
    drop(same);

    // A damaged body.
    let mut bytes = std::fs::read(&file).expect("the checkpoint");
    let last = bytes.len() - 10;
    bytes[last] ^= 0x20;
    std::fs::write(&file, &bytes).expect("damaged");
    let mut damaged = launch(Some("Dranix"));
    assert_eq!(
        full_read(&mut damaged).as_deref(),
        Some("checkpoint damaged")
    );
    assert!(damaged.checkpoint_said().contains("written,"));
    drop(damaged);

    // A resume another engine began and never landed (it died in it): the file goes.
    std::fs::write(file.with_extension("json.resuming"), "1").expect("a marker");
    let mut interrupted = launch(Some("Dranix"));
    assert_eq!(
        full_read(&mut interrupted).as_deref(),
        Some("the last resume did not finish")
    );
    assert!(interrupted.checkpoint_said().contains("written,"));
    drop(interrupted);
    assert!(!file.with_extension("json.resuming").exists());

    // The log cut shorter than the checkpoint.
    std::fs::write(&log, lines[..half / 2].concat()).expect("cut");
    let mut shorter = launch(Some("Dranix"));
    assert_eq!(
        full_read(&mut shorter).as_deref(),
        Some("the log is shorter than the checkpoint")
    );
    assert!(shorter.checkpoint_said().contains("written,"));
    drop(shorter);

    // Another file at the log's name, longer (an archive put back, a log replaced).
    std::fs::write(&log, lines[1..].concat()).expect("replaced");
    let mut replaced = launch(Some("Dranix"));
    assert_eq!(
        full_read(&mut replaced).as_deref(),
        Some("the log is not the one the checkpoint was written for")
    );
    assert!(replaced.checkpoint_said().contains("written,"));
    drop(replaced);

    // …and after all of it, the same settings and a grown log resume again.
    append(&log, &lines[..10]);
    let mut again = launch(Some("Dranix"));
    assert!(again.ingest().resumed_at.is_some());
}

#[test]
fn one_character_of_several_logs_resumes_and_a_grown_prior_log_is_a_full_read() {
    let s = Scratch::new("aliases");
    let lines = fixture_lines();
    let (a, b) = (lines.len() / 3, lines.len() * 2 / 3);
    // The alias played first, the live name since: the prior log's every line is older.
    let prior = s.log("Altname");
    let live = s.log("Primitive");
    append(&prior, &lines[..a]);
    append(&live, &lines[a..b]);
    let priors = [prior.clone()];

    let first = Session::launch(&live, &s.profile(), &priors, None, &[]);
    assert!(
        first.checkpoint_said().contains("written,"),
        "{:?}",
        first.engine.diagnostics()
    );
    drop(first);

    append(&live, &lines[b..]);
    let mut resumed = Session::launch(&live, &s.profile(), &priors, None, &[]);
    assert!(resumed.ingest().resumed_at.is_some());
    let got = resumed.served();
    let mut whole = Session::launch(&live, &s.0.join("fresh"), &priors, None, &[]);
    assert_eq!(fold::first_difference(&whole.served(), &got), None);
    drop(resumed);
    drop(whole);

    // The alias played again: its log grew, so the merged history must be read whole.
    append(&prior, &lines[b..b + 5]);
    let mut grown = Session::launch(&live, &s.profile(), &priors, None, &[]);
    assert_eq!(
        grown.ingest().full_read.as_deref(),
        Some("another log of the character changed")
    );
}

/// The launch read before and after, on a copy of a real log: a measurement, `#[ignore]`d, run by
/// hand in release against COPIES (it truncates and appends to the log it is given):
///
/// ```text
/// EQ_BENCH_LOG=<copy>/eqlog_Name_server.txt EQ_BENCH_PROFILE=<copy of userData's two state files>
///   EQ_BENCH_TAIL_MB=7 cargo test --release -p engined --test checkpoint -- --ignored --nocapture
/// ```
///
/// Launch 1 reads the log less its last `EQ_BENCH_TAIL_MB` (a day's play) and writes the
/// checkpoint; the rest is appended; launch 2 resumes (dev verifier on); launch 3 reads the same log
/// whole on a copy of the same profile with no checkpoint; launch 4 resumes with nothing new. Prints
/// attach-to-live per launch, the engine's own numbers, the file's size, and whether launches 2 and 3
/// serve the same.
#[test]
#[ignore = "a measurement on a copy of a real log; run by hand"]
fn launch_read_before_and_after_on_a_real_log() {
    let (Some(log), Some(profile)) = (
        std::env::var_os("EQ_BENCH_LOG").map(PathBuf::from),
        std::env::var_os("EQ_BENCH_PROFILE").map(PathBuf::from),
    ) else {
        eprintln!("EQ_BENCH_LOG and EQ_BENCH_PROFILE name copies; nothing measured");
        return;
    };
    let tail_mb: u64 = std::env::var("EQ_BENCH_TAIL_MB")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(7);
    let bytes = std::fs::read(&log).expect("the log copy");
    let cut = bytes.len()
        - usize::try_from(tail_mb << 20)
            .expect("mb")
            .min(bytes.len() - 1);
    let cut = cut
        + bytes[cut..]
            .iter()
            .position(|&b| b == b'\n')
            .expect("a line end")
        + 1;
    std::fs::write(&log, &bytes[..cut]).expect("the log less its tail");
    let fresh = profile.with_file_name("profile-fresh");
    let _ = std::fs::remove_dir_all(&fresh);
    std::fs::create_dir_all(&fresh).expect("a second profile");
    for entry in std::fs::read_dir(&profile).expect("the profile").flatten() {
        if entry.path().is_file() {
            std::fs::copy(entry.path(), fresh.join(entry.file_name())).expect("copied");
        }
    }
    let _ = std::fs::remove_dir_all(profile.join("fold-checkpoint"));
    let timed = |profile: &Path, env: &[(&str, &str)]| {
        let started = Instant::now();
        let mut s = Session::launch(&log, profile, &[], None, env);
        let live = started.elapsed();
        let ingest = s.ingest();
        let said = s.checkpoint_said();
        (s, live, ingest, said)
    };
    let (first, live1, in1, said1) = timed(&profile, &[]);
    drop(first);
    let file = profile.join("fold-checkpoint").join(
        log.file_name()
            .expect("a name")
            .to_string_lossy()
            .to_lowercase()
            .trim_start_matches("eqlog_")
            .replace(".txt", ".json"),
    );
    let size = std::fs::metadata(&file).map(|m| m.len()).unwrap_or(0);
    std::fs::write(&log, &bytes).expect("the tail appended");
    let (mut second, live2, in2, said2) = timed(&profile, &[("EQC_VERIFY_RESUME", "1")]);
    let got = second.served();
    // The verifier's full read runs beside the resumed engine; launch 3 waits for it, so the two
    // full reads are not timed against each other.
    let deadline = Instant::now() + Duration::from_secs(600);
    let verdict = loop {
        if let Some(v) = second.ingest().resume_check {
            break v;
        }
        assert!(Instant::now() < deadline, "the verifier never answered");
        std::thread::sleep(Duration::from_millis(200));
    };
    drop(second);
    let (mut third, live3, in3, said3) = timed(&fresh, &[]);
    let want = third.served();
    drop(third);
    let (fourth, live4, in4, said4) = timed(&profile, &[]);
    drop(fourth);
    eprintln!(
        "log {} bytes, launch 1 read {} bytes, tail {} bytes",
        bytes.len(),
        cut,
        bytes.len() - cut
    );
    for (n, live, i, said) in [
        (1, live1, &in1, &said1),
        (2, live2, &in2, &said2),
        (3, live3, &in3, &said3),
        (4, live4, &in4, &said4),
    ] {
        eprintln!(
            "launch {n}: live in {} ms; scan {:?} ms, resumed at {:?}, restore {:?} ms, full read {:?}, checkpoint {:?} ms; {said}",
            live.as_millis(),
            i.scan_ms,
            i.resumed_at,
            i.restore_ms,
            i.full_read,
            i.checkpoint_ms
        );
    }
    eprintln!("checkpoint file after launch 1: {size} bytes");
    eprintln!("dev verifier on launch 2: {verdict}");
    eprintln!(
        "launch 2 (resumed) against launch 3 (whole): {:?}",
        fold::first_difference(&want, &got)
    );
    let _ = std::fs::remove_dir_all(&fresh);
}
