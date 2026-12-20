//! One character, several logs, over the wire (Rulers of Kunark aliases; `ingest/stitch.rs`).
//!
//! An attach naming `priorLogs` folds every log as one history: the event count is every file's
//! own, the mark and checkpoint are the live log's, and only the live log is tailed afterwards.

mod harness;

use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use harness::{attach_params, health, Client, Engine};
use protocol::generated::{
    EngineMessage, HealthResult, HealthResultStatus, ReplyResult, SessionAttachParams,
};

const FIXTURE: &str = "cw2-loadout-swap-aug2.log";
const PATIENCE: Duration = Duration::from_secs(60);

fn fixture() -> Vec<u8> {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .ancestors()
        .nth(3)
        .expect("repo root")
        .to_path_buf();
    std::fs::read(root.join("tests").join("fixtures").join(FIXTURE)).expect("the fixture")
}

fn events_in(path: &Path, name: &str) -> i64 {
    let bytes = std::fs::read(path).expect("the log");
    let parser = eqlog::parser_for(name, eqlog::host_timezone());
    i64::try_from(eqlog::scan::scan_bytes(
        &parser,
        &bytes,
        |_line, _payload| {},
    ))
    .expect("a count")
}

fn health_now(client: &mut Client, id: i64) -> HealthResult {
    client.send(&health(id));
    loop {
        if let EngineMessage::Reply(reply) = client.recv() {
            if *reply.id == id {
                let ReplyResult::HealthResult(h) = reply.result else {
                    panic!("session.health answers with a HealthResult");
                };
                return h;
            }
        }
    }
}

fn wait_live(client: &mut Client) -> HealthResult {
    let deadline = Instant::now() + PATIENCE;
    let mut id = 1000;
    loop {
        assert!(Instant::now() < deadline, "the fold never went live");
        id += 1;
        let h = health_now(client, id);
        if matches!(h.status, HealthResultStatus::Live) {
            return h;
        }
        std::thread::sleep(Duration::from_millis(10));
    }
}

#[test]
fn an_attach_with_prior_logs_folds_every_log_and_marks_the_live_one() {
    let dir: PathBuf = std::env::temp_dir().join(format!("engined-aliases-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).expect("scratch");
    let live = dir.join("eqlog_Primitive_freeport.txt");
    let prior = dir.join("eqlog_Altname_freeport.txt");
    let bytes = fixture();
    std::fs::write(&live, &bytes).expect("live log");
    std::fs::write(&prior, &bytes).expect("prior log");
    let expected = events_in(&live, "Primitive") + events_in(&prior, "Altname");

    let engine = Engine::start();
    let mut client = engine.connected();
    client.send(&attach_params(
        1,
        SessionAttachParams {
            log_path: live.to_string_lossy().into_owned(),
            state_dir: None,
            clock: None,
            prior_logs: vec![
                prior.to_string_lossy().into_owned(),
                dir.join("eqlog_Gone_freeport.txt")
                    .to_string_lossy()
                    .into_owned(),
            ],
            character_key: Some("primitive_freeport".to_owned()),
        },
    ));
    let landed = wait_live(&mut client);
    assert_eq!(
        landed.events,
        Some(expected),
        "both logs folded, a missing one left out"
    );
    let mark = landed.mark.expect("a mark");
    assert_eq!(
        mark.offset,
        bytes.len() as i64,
        "the mark is the live log's own offset"
    );
    assert_eq!(Path::new(&mark.log), live.as_path());

    // Only the live log is tailed: a line appended to the prior log is not read, one to the live log is.
    let line = b"[Tue Dec 08 11:30:00 2026] You have entered The Overthere.\r\n";
    std::fs::OpenOptions::new()
        .append(true)
        .open(&prior)
        .expect("prior")
        .write_all(line)
        .expect("append");
    std::fs::OpenOptions::new()
        .append(true)
        .open(&live)
        .expect("live")
        .write_all(line)
        .expect("append");
    let deadline = Instant::now() + PATIENCE;
    let mut id = 5000;
    loop {
        assert!(Instant::now() < deadline, "the live line never arrived");
        id += 1;
        let h = health_now(&mut client, id);
        if h.events == Some(expected + 1) {
            break;
        }
        assert!(
            h.events.unwrap_or(0) <= expected + 1,
            "the prior log is not tailed"
        );
        std::thread::sleep(Duration::from_millis(20));
    }
    drop(client);
    let _ = std::fs::remove_dir_all(&dir);
}
