//! The dev verifier of a resumed read (plan 2026-12-05, A8 and E8): after a launch that resumed from
//! a fold checkpoint, a second fold reads the same log whole, on a thread of its own, and the two
//! whole states are compared part by part (canonical: a set's order is its hash's). Built with the
//! knowledge corpus, the same defines and the persisted seeds as the files hold them, read without a
//! write (`StateDir::peek`). It never ticks, so it never writes.
//!
//! On only where the app asks for it: `EQC_VERIFY_RESUME=1` in the engine's environment, which the
//! dev app sets (`engineHost.ts`) and an installed build does not. The verdict goes to stderr and the
//! performance panel only (A9).

use std::fs::File;
use std::io::Read;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Instant;

use eqlog::parse::Parser;
use eqlog::tail::TailCore;
use eqlog::{spelldb, Clock};

use super::{Event, EventSink, SinkInputs, SCAN_READ_BYTES};
use crate::spawn::DIAGNOSTIC_PREFIX;

/// The environment switch.
const SWITCH: &str = "EQC_VERIFY_RESUME";

/// Is the verifier on in this process?
fn enabled() -> bool {
    std::env::var_os(SWITCH).is_some_and(|v| v == "1")
}

/// The verifier's word, shared with the ingest thread's perf answer.
#[derive(Clone, Default)]
pub(super) struct Verdict(Arc<Mutex<Option<String>>>);

impl Verdict {
    pub(super) fn read(&self) -> Option<String> {
        self.0.lock().ok().and_then(|v| v.clone())
    }
}

/// Everything the second fold is built from: what the resumed one was.
pub(super) struct Job {
    log: PathBuf,
    several: bool,
    character: Option<String>,
    db: Arc<spelldb::SpellDb>,
    zone: eqlog::Zone,
    attached_at_ms: i64,
    state_dir: Option<PathBuf>,
    key: Option<String>,
    defines: Vec<(String, serde_json::Value)>,
    upto: u64,
    body: Vec<u8>,
}

impl Job {
    /// The job for this attach, or `None` when the verifier is off.
    pub(super) fn when_on(at: &super::resume::Attaching<'_>) -> Option<Self> {
        let (attach, character, db) = (at.attach, at.character, at.db);
        enabled().then(|| Self {
            log: attach.log.clone(),
            several: !attach.prior.is_empty(),
            character: character.map(str::to_owned),
            db: Arc::clone(db),
            zone: at.zone,
            attached_at_ms: at.attached_at_ms,
            state_dir: attach.state_dir.clone(),
            key: attach.key.clone(),
            defines: at.defines.clone(),
            upto: 0,
            body: Vec::new(),
        })
    }

    /// The resumed fold's body at the landing `upto`, to compare against.
    pub(super) fn at(self, upto: u64, body: Vec<u8>) -> Self {
        Self { upto, body, ..self }
    }

    /// Fold `[0, upto)` whole and compare. `Ok(None)`: equal.
    fn run(&self) -> Result<Option<String>, String> {
        if self.several {
            return Err("one character folded from several logs is not checked".to_owned());
        }
        let parser = Parser::new(
            Clock::new(self.zone),
            Some(Arc::clone(&self.db)),
            self.character.clone(),
        );
        let mut sink = crate::foldsink::FoldSink::verifier(&SinkInputs {
            log: &self.log,
            character: self.character.as_deref(),
            db: Some(&self.db),
            clock: parser.clock(),
            attached_at_ms: self.attached_at_ms,
            state_dir: self.state_dir.as_deref(),
            key: self.key.as_deref(),
        });
        for (family, payload) in &self.defines {
            sink.define(family, payload);
        }
        let mut file = File::open(&self.log).map_err(|e| e.to_string())?;
        let mut core = TailCore::at(0);
        let mut ev = eqlog::event::Ev::new();
        let mut seq: i64 = 0;
        let mut buf = vec![0u8; SCAN_READ_BYTES];
        let mut left = self.upto;
        while left > 0 {
            let want = usize::try_from(left).unwrap_or(usize::MAX).min(buf.len());
            let got = file.read(&mut buf[..want]).map_err(|e| e.to_string())?;
            if got == 0 {
                return Err("the log is shorter than the landing".to_owned());
            }
            left -= got as u64;
            core.consume(&buf[..got], |line| {
                if parser.parse_event(line, seq, &mut ev) {
                    let (json, payload) = ev.done();
                    sink.event(&Event {
                        json,
                        payload,
                        seq,
                        live: false,
                    });
                    seq += 1;
                }
            });
        }
        let whole = sink
            .checkpoint()
            .ok_or("the second fold keeps no checkpoint")?
            .map_err(|e| e.to_string())?;
        Ok(fold::checkpoint::parts_difference(
            &fold::checkpoint::canonical_parts(&self.body),
            &fold::checkpoint::canonical_parts(&whole),
        ))
    }
}

/// Run `job` on a thread of its own and file its word in `verdict`.
pub(super) fn spawn(job: Job, verdict: &Verdict) {
    let out = verdict.clone();
    let spawned = std::thread::Builder::new()
        .name("engined-verify".to_owned())
        .spawn(move || {
            let started = Instant::now();
            let said = match catch_unwind(AssertUnwindSafe(|| job.run())) {
                Ok(Ok(None)) => format!(
                    "equal to a full read ({} ms)",
                    started.elapsed().as_millis()
                ),
                Ok(Ok(Some(d))) => format!("DIFFERS from a full read: {d}"),
                Ok(Err(why)) => format!("not checked: {why}"),
                Err(_) => "not checked: the full read panicked".to_owned(),
            };
            eprintln!("{DIAGNOSTIC_PREFIX} checkpoint verify: {said}");
            if let Ok(mut held) = out.0.lock() {
                *held = Some(said);
            }
        });
    if let Err(e) = spawned {
        eprintln!("{DIAGNOSTIC_PREFIX} checkpoint verify: no thread ({e})");
    }
}
