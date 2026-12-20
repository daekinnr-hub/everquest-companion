//! The merge order of one character's several logs (aliases, `stitch.rs`).

use std::fs;
use std::path::PathBuf;

use eqlog::{Clock, Tz};

use super::Stitch;

fn utc() -> Clock {
    Clock::new(Tz::UTC)
}

/// A temp folder with these logs, removed when dropped.
struct Logs {
    dir: PathBuf,
}

impl Logs {
    fn new(name: &str, files: &[(&str, &str)]) -> Self {
        let dir =
            std::env::temp_dir().join(format!("engined-stitch-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("temp dir");
        for (file, text) in files {
            fs::write(dir.join(file), text).expect("write log");
        }
        Self { dir }
    }

    fn path(&self, file: &str) -> PathBuf {
        self.dir.join(file)
    }
}

impl Drop for Logs {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.dir);
    }
}

/// Every line of the merge as `(file index, line)`.
fn merged(stitch: &mut Stitch) -> Vec<(usize, String)> {
    let mut out = Vec::new();
    while let Some(next) = stitch.next_line().expect("read") {
        out.push(next);
    }
    out
}

const DRY: &str = "\
[Tue Dec 08 11:10:00 2026] You have entered New Sebilis Expedition.\r
[Tue Dec 08 11:15:21 2026] It will take you about 30 seconds to prepare your camp.\r
[Tue Dec 08 11:23:00 2026] Welcome to EverQuest!\r
[Tue Dec 08 11:23:05 2026] You have entered Old Sebilis.\r
";

const KAL: &str = "\
[Tue Dec 08 11:15:52 2026] You are not currently assigned to an adventure.\n\
[Tue Dec 08 11:15:52 2026] Welcome to EverQuest!\n\
[Tue Dec 08 11:19:00 2026] You have entered New Sebilis Expedition.\n\
";

#[test]
fn interleaved_sessions_fold_in_time_order() {
    let logs = Logs::new(
        "interleave",
        &[
            ("eqlog_Drywrought_oggok.txt", DRY),
            ("eqlog_Kaltinril_oggok.txt", KAL),
        ],
    );
    // Drywrought is live (written last); Kaltinril is the prior.
    let mut stitch = Stitch::open(
        &logs.path("eqlog_Drywrought_oggok.txt"),
        &[logs.path("eqlog_Kaltinril_oggok.txt")],
        utc(),
    )
    .expect("open");
    let order: Vec<usize> = merged(&mut stitch).into_iter().map(|(i, _)| i).collect();
    assert_eq!(order, vec![0, 0, 1, 1, 1, 0, 0]);
    // The live reader is handed back at the live log's own end, with the prior log read whole and
    // every one of its lines before the live log's last (a checkpoint may be written).
    let (live, folded) = stitch.into_live();
    assert_eq!(live.checkpoint_offset(), DRY.len() as u64);
    assert_eq!(folded.logs.len(), 1);
    assert_eq!(folded.logs[0].1, KAL.len() as u64);
    assert!(folded.live_last);
}

#[test]
fn a_file_keeps_its_own_order_and_an_unstamped_line_keeps_its_place() {
    let live = "\
[Tue Dec 08 12:00:00 2026] live one\n\
[Tue Dec 08 11:00:00 2026] live two, stamped earlier than live one\n\
";
    let prior = "\
[Tue Dec 08 11:30:00 2026] prior one\n\
a line with no stamp\n\
[Tue Dec 08 12:30:00 2026] prior two\n\
";
    let logs = Logs::new(
        "order",
        &[("eqlog_A_x.txt", live), ("eqlog_B_x.txt", prior)],
    );
    let mut stitch = Stitch::open(
        &logs.path("eqlog_A_x.txt"),
        &[logs.path("eqlog_B_x.txt")],
        utc(),
    )
    .expect("open");
    let lines: Vec<String> = merged(&mut stitch).into_iter().map(|(_, l)| l).collect();
    assert_eq!(
        lines,
        vec![
            "[Tue Dec 08 11:30:00 2026] prior one",
            "a line with no stamp",
            "[Tue Dec 08 12:00:00 2026] live one",
            "[Tue Dec 08 11:00:00 2026] live two, stamped earlier than live one",
            "[Tue Dec 08 12:30:00 2026] prior two",
        ]
    );
}

#[test]
fn equal_stamps_keep_the_file_last_read_from() {
    let live = "[Tue Dec 08 11:00:00 2026] a1\n[Tue Dec 08 11:00:01 2026] a2\n[Tue Dec 08 11:00:01 2026] a3\n";
    let prior = "[Tue Dec 08 11:00:01 2026] b1\n";
    let logs = Logs::new("ties", &[("eqlog_A_x.txt", live), ("eqlog_B_x.txt", prior)]);
    let mut stitch = Stitch::open(
        &logs.path("eqlog_A_x.txt"),
        &[logs.path("eqlog_B_x.txt")],
        utc(),
    )
    .expect("open");
    let lines: Vec<String> = merged(&mut stitch)
        .into_iter()
        .map(|(_, l)| l[27..].to_owned())
        .collect();
    assert_eq!(lines, vec!["a1", "a2", "a3", "b1"]);
}

#[test]
fn a_prior_log_that_will_not_open_is_left_out_and_a_partial_live_line_is_kept_back() {
    let logs = Logs::new(
        "missing",
        &[(
            "eqlog_A_x.txt",
            "[Tue Dec 08 11:00:00 2026] a1\n[Tue Dec 08 11:00:02 2026] mid-wri",
        )],
    );
    let mut stitch = Stitch::open(
        &logs.path("eqlog_A_x.txt"),
        &[logs.path("eqlog_Gone_x.txt")],
        utc(),
    )
    .expect("open");
    assert!(stitch.priors().is_empty());
    assert_eq!(merged(&mut stitch).len(), 1);
    let (live, folded) = stitch.into_live();
    assert!(folded.logs.is_empty() && folded.live_last);
    assert_eq!(
        live.checkpoint_offset(),
        "[Tue Dec 08 11:00:00 2026] a1\n".len() as u64
    );
    assert!(live.pending_bytes() > 0);
}

#[test]
fn the_live_log_failing_to_open_fails_the_attach() {
    let logs = Logs::new(
        "nolive",
        &[("eqlog_B_x.txt", "[Tue Dec 08 11:00:00 2026] b1\n")],
    );
    assert!(Stitch::open(
        &logs.path("eqlog_A_x.txt"),
        &[logs.path("eqlog_B_x.txt")],
        utc()
    )
    .is_err());
}
