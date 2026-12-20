//! E3 through a real ingest: a resumed world that panics as it goes live (the go-live beat, the
//! likeliest place for a bad restored state to fail) leaves no checkpoint behind, not even the one
//! its own landing handed the writer, and the next attach reads the log whole.

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use protocol::generated::HealthResultStatus;

use crate::foldsink::FoldSink;
use crate::ingest::{starter, Event, EventSink, SinkFactory, SinkInputs, SinkReport};
use crate::world::{PerfAnswer, World};

/// A fold that panics at its first beat: the go-live.
struct Bomb(FoldSink);

impl EventSink for Bomb {
    fn event(&mut self, event: &Event<'_>) {
        self.0.event(event);
    }
    fn tick(&mut self, _now_ms: i64) {
        panic!("a bad restored state, met at go-live");
    }
    fn report(&self) -> SinkReport {
        self.0.report()
    }
    fn define(&mut self, family: &str, payload: &serde_json::Value) -> bool {
        self.0.define(family, payload)
    }
    fn checkpoint(&self) -> Option<std::io::Result<Vec<u8>>> {
        self.0.checkpoint()
    }
    fn restore(&mut self, body: &[u8]) -> Result<(), String> {
        self.0.restore(body)
    }
}

fn bombs() -> SinkFactory {
    std::sync::Arc::new(|inputs: &SinkInputs<'_>| Box::new(Bomb(FoldSink::new(inputs))))
}

pub(super) fn wait(what: &str, mut ready: impl FnMut() -> bool) {
    let deadline = Instant::now() + Duration::from_secs(120);
    while !ready() {
        assert!(Instant::now() < deadline, "timed out waiting for {what}");
        std::thread::sleep(Duration::from_millis(5));
    }
}

/// Attach `log` in a new world folding into `sinks`; wait until it is live or idle.
fn attach_new(sinks: SinkFactory, log: &Path, profile: &Path) -> World {
    attach(World::with_ingest(starter(sinks)), log, profile)
}

/// Attach `log` in `world`; wait until it is live or idle.
pub(super) fn attach(world: World, log: &Path, profile: &Path) -> World {
    attach_in(world, log, profile, eqlog::ZoneHint::default())
}

/// [`attach`] with the app's clock hint.
pub(super) fn attach_in(world: World, log: &Path, profile: &Path, hint: eqlog::ZoneHint) -> World {
    let _ = world.attach(
        &log.to_string_lossy(),
        Some(&profile.to_string_lossy()),
        hint,
    );
    wait("live or idle", || {
        matches!(
            world.health().status,
            HealthResultStatus::Live | HealthResultStatus::Idle
        )
    });
    world
}

fn full_read(world: &World) -> Option<String> {
    match world.perf_snapshot() {
        PerfAnswer::Perf(p) => p.ingest.full_read,
        PerfAnswer::Unavailable(why) => panic!("perf: {why}"),
    }
}

#[test]
fn a_resumed_world_that_panics_going_live_leaves_no_checkpoint_and_the_next_attach_reads_whole() {
    let dir: PathBuf =
        std::env::temp_dir().join(format!("engined-resume-e3-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(dir.join("profile")).expect("a scratch profile");
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../../tests/fixtures/cw2-loadout-swap-aug2.log");
    let text = std::fs::read_to_string(fixture).expect("the fixture");
    let lines: Vec<&str> = text.split_inclusive('\n').collect();
    let log = dir.join("eqlog_Primitive_freeport.txt");
    std::fs::write(&log, lines[..lines.len() / 2].concat()).expect("the log");
    let profile = dir.join("profile");
    let file = profile
        .join("fold-checkpoint")
        .join("primitive_freeport.json");

    // A healthy launch writes the checkpoint.
    let first = attach_new(crate::foldsink::folding_sinks(), &log, &profile);
    assert!(matches!(first.health().status, HealthResultStatus::Live));
    wait("the checkpoint", || file.exists());
    drop(first);

    // The game writes on; the next launch resumes, hands its own checkpoint to the writer at the
    // landing, then panics at the go-live beat.
    std::fs::write(&log, text.as_bytes()).expect("the log grew");
    let bombed = attach_new(bombs(), &log, &profile);
    assert!(matches!(bombed.health().status, HealthResultStatus::Idle));
    // The failure waited for the write in flight or stopped it before its rename: nothing lands
    // after the delete.
    std::thread::sleep(Duration::from_millis(500));
    assert!(
        !file.exists(),
        "no checkpoint survives the failed generation"
    );
    assert!(!file.with_extension("json.tmp").exists());
    drop(bombed);

    // …so the next attach reads in full rather than resuming into the same failure.
    let next = attach_new(crate::foldsink::folding_sinks(), &log, &profile);
    assert!(matches!(next.health().status, HealthResultStatus::Live));
    assert_eq!(full_read(&next).as_deref(), Some("no checkpoint"));
    drop(next);
    let _ = std::fs::remove_dir_all(&dir);
}
