//! The checkpoint file on its own: names, the log's print, a damaged or foreign file, the sweep.
//! The wiring is `tests/checkpoint.rs` (a real engine); the fold state is `foldsink_checkpoint_tests.rs`.

use super::*;

fn scratch(tag: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "engined-checkpoint-file-{}-{tag}",
        std::process::id()
    ));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).expect("a scratch dir");
    dir
}

fn log_bytes(len: usize) -> Vec<u8> {
    (0..len).map(|i| b'a' + (i % 26) as u8).collect()
}

#[test]
fn one_file_per_character_log_and_none_for_a_file_that_is_not_one() {
    let dir = Path::new("C:/profile");
    assert_eq!(
        path_for(dir, Path::new("C:/EQ/Logs/eqlog_Drywrought_oggok.txt")),
        Some(dir.join(DIR).join("drywrought_oggok.json"))
    );
    for name in [
        "notes.txt",
        "eqlog_.txt",
        "eqlog_a.b_c.txt",
        "eqlog_Drywrought_oggok.log",
    ] {
        assert_eq!(path_for(dir, Path::new(name)), None, "{name}");
    }
}

#[test]
fn the_print_holds_while_the_log_only_grows_and_breaks_on_an_edit_or_a_cut() {
    let dir = scratch("print");
    let log = dir.join("eqlog_A_b.txt");
    let mut bytes = log_bytes(300_000);
    fs::write(&log, &bytes).expect("a log");
    let print = print_of(&File::open(&log).expect("open"), 200_000).expect("a print");

    // Grown: the live log passes, a prior log does not.
    assert!(check_print(&log, &print, true).is_ok());
    assert_eq!(
        check_print(&log, &print, false).err(),
        Some("another log of the character grew")
    );
    // An edit in the head, before the covered end, and inside a sampled block.
    for at in [10, 199_990, (200_000 * 3 / 17) as usize] {
        let mut edited = bytes.clone();
        edited[at] ^= 1;
        fs::write(&log, &edited).expect("edited");
        assert_eq!(
            check_print(&log, &print, true).err(),
            Some("the log is not the one the checkpoint was written for"),
            "edit at {at}"
        );
    }
    // An edit past the covered end is new log, not a change.
    bytes[250_000] ^= 1;
    fs::write(&log, &bytes).expect("grown");
    assert!(check_print(&log, &print, true).is_ok());
    // Cut shorter.
    fs::write(&log, &bytes[..150_000]).expect("cut");
    assert_eq!(
        check_print(&log, &print, true).err(),
        Some("the log is shorter than the checkpoint")
    );
    let _ = fs::remove_dir_all(&dir);
}

fn header(log: &Path) -> Header {
    Header {
        file: FILE_FORMAT,
        key: Key {
            body_format: 1,
            engine: "e".into(),
            log: log.to_string_lossy().into_owned(),
            character: "A".into(),
            bucket: String::new(),
            zone: "UTC".into(),
            defines: [
                ("alerts".to_owned(), "a".to_owned()),
                ("buffTrust".to_owned(), "b".to_owned()),
            ]
            .into(),
            priors: Vec::new(),
        },
        live: Print {
            len: 0,
            created: None,
            sample: String::new(),
        },
        priors: Vec::new(),
        events: 7,
        body_len: 0,
        body_sha256: String::new(),
    }
}

#[test]
fn a_written_file_reads_back_and_a_damaged_one_is_refused() {
    let dir = scratch("write");
    let log = dir.join("eqlog_A_b.txt");
    fs::write(&log, b"x\n").expect("a log");
    let path = path_for(&dir, &log).expect("a path");
    assert_eq!(read(&path).err(), Some(Refused::None));

    write_off_thread(path.clone(), header(&log), b"header {}\nfold {}\n".to_vec())
        .expect("a writer")
        .join()
        .expect("written");
    let (h, body) = read(&path).expect("reads back");
    assert_eq!(
        (h.events, body.as_slice()),
        (7, &b"header {}\nfold {}\n"[..])
    );

    let mut bytes = fs::read(&path).expect("the file");
    let last = bytes.len() - 3;
    bytes[last] ^= 1;
    fs::write(&path, &bytes).expect("damaged");
    assert_eq!(read(&path).err(), Some(Refused::Damaged));
    bytes.truncate(bytes.len() - 5);
    fs::write(&path, &bytes).expect("torn");
    assert_eq!(read(&path).err(), Some(Refused::Damaged));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn the_key_names_what_changed() {
    let a = header(Path::new("x")).key;
    let mut b = a.clone();
    assert_eq!(key_difference(&a, &b), None);
    b.defines.insert("buffTrust".into(), "other".into());
    b.defines.insert("roster".into(), "new".into());
    assert_eq!(key_difference(&a, &b), Some("a setting changed"));
    assert_eq!(settings_changed(&a, &b), ["buffTrust", "roster"]);
    b.engine = "new".into();
    assert_eq!(key_difference(&a, &b), Some("the engine was updated"));
    let mut c = a.clone();
    c.zone = "Europe/Berlin".into();
    assert_eq!(key_difference(&a, &c), Some("the time zone changed"));
    let mut d = a.clone();
    d.log = "y".into();
    assert_eq!(key_difference(&a, &d), Some("another log or character"));
}

#[test]
fn a_marker_is_another_engines_only_when_another_process_left_it() {
    let dir = scratch("marker");
    let path = dir.join("a_b.json");
    assert!(!interrupted(&path));
    fs::write(marker_of(&path), marker_text(3)).expect("ours");
    assert!(
        !interrupted(&path),
        "this process's own marker is a generation, not a death"
    );
    clear_marker(&path, 4);
    assert!(
        marker_of(&path).exists(),
        "another generation's marker is left"
    );
    clear_marker(&path, 3);
    assert!(!marker_of(&path).exists());
    // Another process, even one Windows gave this pid again.
    fs::write(marker_of(&path), format!("{} 3", std::process::id())).expect("another's");
    assert!(interrupted(&path));
    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn the_sweep_takes_a_checkpoint_whose_log_is_gone_and_keeps_the_rest() {
    let dir = scratch("sweep");
    let kept_log = dir.join("eqlog_A_b.txt");
    fs::write(&kept_log, b"x\n").expect("a log");
    let gone_log = dir.join("eqlog_Gone_b.txt");
    let kept = path_for(&dir, &kept_log).expect("a path");
    let gone = path_for(&dir, &gone_log).expect("a path");
    for (path, log) in [(&gone, &gone_log), (&kept, &kept_log)] {
        write_off_thread(path.clone(), header(log), b"x\n".to_vec())
            .expect("a writer")
            .join()
            .expect("written");
    }
    assert!(!gone.exists(), "its log does not exist");
    assert!(kept.exists());
    let _ = fs::remove_dir_all(&dir);
}

/// The app's object key order is not part of a setting: the same payload in two orders keys alike.
#[test]
fn a_payloads_key_order_does_not_move_the_key() {
    let one: serde_json::Value =
        serde_json::from_str(r#"{"externals":["a"],"unknownSource":true,"clientDurations":{}}"#)
            .expect("json");
    let two: serde_json::Value =
        serde_json::from_str(r#"{"clientDurations":{},"unknownSource":true,"externals":["a"]}"#)
            .expect("json");
    assert_eq!(
        defines_hash(&[("buffTrust".into(), one)]),
        defines_hash(&[("buffTrust".into(), two)])
    );
}
