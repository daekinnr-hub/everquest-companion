//! The real app's launch sends, through a real ingest: the five defines before the attach, then a
//! second `buffTrust.define` seconds into the read, when the client spell table lands with the
//! duration formulas (`index.ts onSpellTableLoaded`; the dev logs of 2026-12-15 showed it on every
//! launch, and the landing refused every checkpoint for it). The late push now waits for the
//! landing: the checkpoint is written, the live fold holds the pushed set, and a launch that
//! resumes from it serves what a full read with the same sends serves.

use std::path::Path;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{json, Value};

use super::tests::{attach_in, wait};
use crate::foldsink::FoldSink;
use crate::ingest::{
    starter, Event, EventSink, ModuleSnapshot, SinkFactory, SinkInputs, SinkReport,
};
use crate::world::{PerfAnswer, SnapshotAnswer, World};

/// Define families and their payloads, as the app pushes them.
type Sets = Vec<(&'static str, Value)>;

/// The two ends of the gate a launch's first sink holds.
type Hold = Option<(Sender<()>, Receiver<()>)>;

/// A fold that stops at its first event until the test lets it go: the instant the late push
/// arrives, mid-read, made certain.
struct Gate {
    inner: FoldSink,
    hold: Hold,
}

impl EventSink for Gate {
    fn event(&mut self, event: &Event<'_>) {
        if let Some((reached, go)) = self.hold.take() {
            let _ = reached.send(());
            let _ = go.recv();
        }
        self.inner.event(event);
    }
    fn tick(&mut self, now_ms: i64) {
        self.inner.tick(now_ms);
    }
    fn report(&self) -> SinkReport {
        self.inner.report()
    }
    fn snapshot(&self, module: &str) -> Option<ModuleSnapshot> {
        self.inner.snapshot(module)
    }
    fn define(&mut self, family: &str, payload: &Value) -> bool {
        self.inner.define(family, payload)
    }
    fn checkpoint(&self) -> Option<std::io::Result<Vec<u8>>> {
        self.inner.checkpoint()
    }
    fn restore(&mut self, body: &[u8]) -> Result<(), String> {
        self.inner.restore(body)
    }
}

/// The app's sets before the spell table (no formulas) and after it.
fn before() -> Sets {
    vec![
        ("alerts", json!([])),
        (
            "buffTrust",
            json!({ "externals": [], "procDebuffs": false, "procSpells": [], "unknownSource": true, "durations": {} }),
        ),
        ("respawn", json!({ "watches": [] })),
        ("combo", json!([])),
        ("roster", json!([])),
    ]
}

fn late() -> Sets {
    vec![
        (
            "buffTrust",
            json!({ "externals": ["Rowel"], "procDebuffs": false, "procSpells": [], "unknownSource": true, "durations": {},
                              "clientDurations": { "alacrity": [3, 110], "spirit of wolf": [9, 36] } }),
        ),
        (
            "alerts",
            json!([{ "id": "a1", "name": "a1", "enabled": true, "trigger": { "type": "raw", "regex": "slain" },
                             "volume": 0.8, "sound": { "packId": "classic", "soundId": "bell" }, "audio": "sound" }]),
        ),
    ]
}

/// One launch as the app makes it: the five defines, the attach, the late push at the read's first
/// event. Answers the live world.
fn launch(log: &Path, profile: &Path) -> World {
    launch_with(log, profile, (before(), late()), eqlog::ZoneHint::default())
}

/// [`launch`] with the sets and the clock hint given.
fn launch_with(
    log: &Path,
    profile: &Path,
    (first, then): (Sets, Sets),
    hint: eqlog::ZoneHint,
) -> World {
    let hold: Arc<Mutex<Hold>> = Arc::new(Mutex::new(None));
    let (reached_tx, reached) = channel();
    let (go, go_rx) = channel();
    *hold.lock().expect("lock") = Some((reached_tx, go_rx));
    let held = Arc::clone(&hold);
    let factory: SinkFactory = Arc::new(move |inputs: &SinkInputs<'_>| {
        let hold = held.lock().expect("lock").take();
        Box::new(Gate {
            inner: FoldSink::new(inputs),
            hold,
        })
    });
    let world = World::with_ingest(starter(factory));
    for (family, payload) in first {
        world.define(family, payload);
    }
    let wanted = then.clone();
    let pushing = world.clone();
    let push = std::thread::spawn(move || {
        reached.recv().expect("the read began");
        for (family, payload) in then {
            let w = pushing.clone();
            // `World::define` waits for the fold's answer, which comes at the next boundary.
            std::thread::spawn(move || w.define(family, payload));
        }
        wait("the late push held", || {
            let held = pushing.held_defines();
            wanted
                .iter()
                .all(|(f, p)| held.iter().any(|(hf, hp)| hf == f && hp == p))
        });
        std::thread::sleep(Duration::from_millis(30));
        go.send(()).expect("the fold waits");
    });
    let world = attach_in(world, log, profile, hint);
    push.join().expect("the push");
    world
}

fn served(world: &World) -> Value {
    let mut out = serde_json::Map::new();
    for module in fold::WIRING_ORDER {
        if let SnapshotAnswer::Snapshot(s) = world.module_snapshot(module) {
            out.insert(
                (*module).to_owned(),
                json!({ "seq": s.seq, "state": s.state.as_json() }),
            );
        }
    }
    Value::Object(out)
}

fn ingest(world: &World) -> protocol::generated::PerfIngest {
    match world.perf_snapshot() {
        PerfAnswer::Perf(p) => p.ingest,
        PerfAnswer::Unavailable(why) => panic!("perf: {why}"),
    }
}

#[test]
fn the_apps_late_push_waits_for_the_landing_and_a_resume_serves_what_a_full_read_serves() {
    let dir = std::env::temp_dir().join(format!("engined-resume-push-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    for p in ["profile", "fresh"] {
        std::fs::create_dir_all(dir.join(p)).expect("a scratch profile");
    }
    let fixture = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../../tests/fixtures/cw2-loadout-swap-aug2.log");
    let text = std::fs::read_to_string(fixture).expect("the fixture");
    let lines: Vec<&str> = text.split_inclusive('\n').collect();
    let log = dir.join("eqlog_Primitive_freeport.txt");
    std::fs::write(&log, lines[..lines.len() * 2 / 3].concat()).expect("the log");
    let file = dir.join("profile/fold-checkpoint/primitive_freeport.json");

    // Launch 1: a full read with the late push in it. The checkpoint is written (it was refused),
    // and the live world holds the late set.
    let first = launch(&log, &dir.join("profile"));
    wait("the checkpoint", || file.exists());
    let SnapshotAnswer::Snapshot(alerts) = first.module_snapshot("alerts") else {
        panic!("an alerts snapshot");
    };
    assert_eq!(
        alerts.state.as_json()["defs"],
        late()[1].1,
        "the late push applied at the landing"
    );
    drop(first);

    // Launch 2 resumes from it with the same sends; launch 3 reads the same log whole, fresh.
    std::fs::write(&log, text.as_bytes()).expect("the log grew");
    let resumed = launch(&log, &dir.join("profile"));
    assert!(
        ingest(&resumed).resumed_at.is_some(),
        "the second launch resumed"
    );
    let whole = launch(&log, &dir.join("fresh"));
    assert_eq!(ingest(&whole).full_read.as_deref(), Some("no checkpoint"));
    assert_eq!(
        fold::first_difference(&served(&whole), &served(&resumed)),
        None
    );
    drop(resumed);
    drop(whole);
    let _ = std::fs::remove_dir_all(&dir);
}

/// An EverQuest stamp for `ms` in UTC: `[Tue Dec 15 18:01:00 2026]`.
fn utc_stamp(ms: i64) -> String {
    const DAYS: [&str; 7] = ["Thu", "Fri", "Sat", "Sun", "Mon", "Tue", "Wed"];
    const MONTHS: [&str; 12] = [
        "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];
    let (days, secs) = (ms.div_euclid(86_400_000), ms.rem_euclid(86_400_000) / 1000);
    // Howard Hinnant's civil_from_days.
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!(
        "[{} {} {day:02} {:02}:{:02}:{:02} {year}]",
        DAYS[usize::try_from(days.rem_euclid(7)).expect("a weekday")],
        MONTHS[usize::try_from(month - 1).expect("a month")],
        secs / 3600,
        secs / 60 % 60,
        secs % 60
    )
}

/// The first object anywhere in `v` whose `spell` is `name`.
fn row_of<'a>(v: &'a Value, name: &str) -> Option<&'a Value> {
    match v {
        Value::Object(o) if o.get("spell").and_then(Value::as_str) == Some(name) => Some(v),
        Value::Object(o) => o.values().find_map(|x| row_of(x, name)),
        Value::Array(a) => a.iter().find_map(|x| row_of(x, name)),
        _ => None,
    }
}

/// The coordinator's question (2026-12-15): with the late formulas applied at the landing instead of
/// mid-read, does a buff you cast before the launch still count down from the game's formula? A row
/// holds the numbers it was projected with (`buffs_restat.rs`), and the `buffTrust` define restates
/// every live row when the formulas change (`buffs_defines.rs`), so the landing's catch-up, before
/// the go-live beat, restates it. Shield of Lava, your cast at 45: the page says 15 minutes flat
/// (900 s), the game's formula 145 ticks (870 s); the cast is a minute and a half old at the launch.
#[test]
fn a_buff_cast_before_the_landing_counts_down_from_the_late_formula() {
    let dir = std::env::temp_dir().join(format!("engined-resume-lava-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(dir.join("profile")).expect("a scratch profile");
    let now = crate::ingest::wall_clock_ms();
    let log = dir.join("eqlog_Primitive_freeport.txt");
    let lines = [
        format!(
            "{} You have gained a level! Welcome to level 45!\n",
            utc_stamp(now - 120_000)
        ),
        format!(
            "{} You begin casting Shield of Lava.\n",
            utc_stamp(now - 94_000)
        ),
        format!("{} You are enveloped by lava.\n", utc_stamp(now - 90_000)),
    ];
    std::fs::write(&log, lines.concat()).expect("the log");
    let trust = |client: Value| {
        json!({ "externals": [], "procDebuffs": false, "procSpells": [], "unknownSource": true,
                "durations": {}, "clientDurations": client })
    };
    let first = vec![("buffTrust", trust(json!({})))];
    let then = vec![("buffTrust", trust(json!({ "shield of lava": [10, 150] })))];
    let hint = eqlog::ZoneHint {
        tz: Some("UTC".to_owned()),
        utc_offset_min: Some(0),
    };
    let world = launch_with(&log, &dir.join("profile"), (first, then), hint);
    let SnapshotAnswer::Snapshot(buffs) = world.module_snapshot("buffs") else {
        panic!("a buffs snapshot");
    };
    let row = row_of(buffs.state.as_json(), "Shield of Lava").expect("the buff is live");
    assert_eq!(row["estimatedMs"], json!(870_000), "{row}");
    drop(world);
    let _ = std::fs::remove_dir_all(&dir);
}
