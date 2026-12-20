//! A starred named mob on the respawn clock (2026-12-17): the game writes `*Deep` on every line about
//! the mob, its page and the player's watch say `Deep`. The clock keys both through the mob key, so
//! the two meet; the row still draws the name as the log wrote it.

use super::{ev, zone, NOW, T_DEATH, T_SEEN, T_ZONE};
use crate::modules::respawn::{RespawnModule, RespawnPrefs};
use crate::EqModule;
use serde_json::json;

fn slain_deep(seq: i64, ts: i64) -> String {
    format!(
        r#"{{"kind":"death","seq":{seq},"ts":{ts},"raw":"You have slain *Deep!","name":"*Deep","bySelf":true}}"#
    )
}

/// `*Deep hits YOU for N points of damage.`: the starred name on a combat line.
fn deep_hits_you(seq: i64, ts: i64) -> String {
    format!(
        r#"{{"kind":"damage","seq":{seq},"ts":{ts},"raw":"h","attacker":"*Deep","target":"You","amount":40}}"#
    )
}

/// The watch list as the store pushes it: `key` as the surface sent it.
fn watching(key: &str) -> RespawnPrefs {
    RespawnPrefs::read(&json!({ "watches": [{ "key": key, "display": "Deep", "customSec": 600 }] }))
        .expect("an object")
}

fn deep_killed_under(prefs: RespawnPrefs) -> RespawnModule {
    let mut m = RespawnModule::new(NOW, prefs);
    m.on_event(&ev(&zone(T_ZONE)), false);
    m.on_event(&ev(&slain_deep(1, T_DEATH)), false);
    m
}

#[test]
fn a_watch_set_on_the_page_name_starts_on_the_starred_kill() {
    let mut m = deep_killed_under(watching("Deep"));
    let rows = m.watch_rows(NOW);
    assert_eq!(
        rows.len(),
        1,
        "the watch on Deep has a clock from `You have slain *Deep!`"
    );
    assert_eq!(rows[0].key, "deep");
    assert_eq!(rows[0].base_ts, T_DEATH);
    assert_eq!(
        rows[0].display, "*Deep",
        "the row draws the name as the log wrote it"
    );
    // A starred combat line is a sign of life for the same watch.
    m.on_event(&ev(&deep_hits_you(2, T_SEEN)), true);
    assert_eq!(m.watch_rows(NOW)[0].seen_ts, Some(T_SEEN));
}

#[test]
fn a_watch_stored_by_an_older_build_as_the_starred_key_reads_as_the_mob_key() {
    // A `*deep` watch came from a Recently-killed row before 2026-12-17; nothing rewrites it.
    let prefs = watching("*deep");
    assert_eq!(prefs.watches[0].key, "deep");
    assert_eq!(deep_killed_under(prefs).watch_rows(NOW).len(), 1);
    assert_eq!(
        watching("deep").watches[0].key,
        "deep",
        "a plain stored key is unchanged"
    );
}

#[test]
fn a_starred_kill_is_listed_under_the_page_name_and_draws_its_star() {
    let m = deep_killed_under(RespawnPrefs::default());
    let state = &m.snapshot()["state"];
    let recent = state["recent"].as_array().expect("recent kills");
    assert_eq!(recent.len(), 1);
    assert_eq!(
        recent[0]["key"], "deep",
        "one-click watch sends the page's key"
    );
    assert_eq!(
        recent[0]["display"], "*Deep",
        "the name as the log wrote it"
    );
    // The archive's learned rows, asked by either spelling.
    for asked in ["deep", "*deep"] {
        let rows = m.history_rows(&[asked.to_owned()]);
        assert_eq!(rows.len(), 1, "asked as {asked:?}");
        assert_eq!(rows[0].key, "deep");
        assert_eq!(rows[0].display, "*Deep");
    }
}
