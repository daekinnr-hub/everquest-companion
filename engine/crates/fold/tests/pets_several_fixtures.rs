//! The several-pets switch (`petcap.rs`) changes nothing before Rulers of Kunark's launch instant
//! (2026-12-08 14:00 UTC, 06:00 PST), and from it changes only logs that claim a second summoned pet
//! while the first lives.
//!
//! Every fixture log under `tests/fixtures` is folded as written (read through Los Angeles), then
//! with every stamp moved by whole days: so that its last day is the eve of launch (2026-12-07, all of
//! it before 06:00 PST on Dec 8), and so that its first day is the day after launch (2026-12-09, all
//! of it after). The rows of every scope (each zone stay and each fight) must match the as-written
//! fold on the eve, and after launch for every log not listed in `RESUMMONS`.

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::combat::CombatEngine;
use fold::event::Event;
use std::path::PathBuf;

/// The fixtures that claim a second summoned pet while the first lives. Before launch the first is
/// retired by that claim; from launch it stays yours, so these logs read differently then. None
/// today (2026-12-02: one claim in all of them, `p2-pet-arc-bound.log`; the e2e's re-summon is
/// appended by the spec, not in the file). A new fixture that re-summons a pet belongs here.
const RESUMMONS: &[&str] = &[];

fn fixture_logs() -> Vec<(String, String)> {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../tests/fixtures");
    let mut paths: Vec<PathBuf> = std::fs::read_dir(&dir)
        .expect("tests/fixtures")
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.extension().is_some_and(|x| x == "log"))
        .collect();
    paths.sort();
    assert!(paths.len() > 20, "found {} fixture logs", paths.len());
    (paths.into_iter())
        .map(|p| {
            let name = p.file_name().unwrap().to_string_lossy().to_string();
            (name, std::fs::read_to_string(&p).expect("a fixture log"))
        })
        .collect()
}

/// Each scope's rows as (scope kind, row id, row kind, row name, total): what a player reads.
fn rows(text: &str) -> Vec<(String, String, String, String, i64)> {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Primitive".to_string()),
    );
    let mut engine = CombatEngine::new();
    engine.set_player_name("Primitive");
    for (seq, raw) in text.lines().enumerate() {
        let mut ev = Ev::new();
        if !parser.parse_event(raw, seq as i64, &mut ev) {
            continue;
        }
        let ev = Event::from_json(ev.finish()).expect("a JSON object");
        engine.on_event(&ev, false, None);
    }
    engine.set_live();
    let mut out = Vec::new();
    for scope in engine.walk_scopes(4_102_444_800_000, None) {
        let kind = scope["kind"].as_str().unwrap_or_default().to_string();
        for r in scope["selected"]["entities"]
            .as_array()
            .into_iter()
            .flatten()
        {
            out.push((
                kind.clone(),
                r["id"].as_str().unwrap_or_default().to_string(),
                r["kind"].as_str().unwrap_or_default().to_string(),
                r["name"].as_str().unwrap_or_default().to_string(),
                r["total"].as_i64().unwrap_or_default(),
            ));
        }
    }
    out
}

const MONTHS: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/// Days since 1970-01-01 of a civil date (proleptic Gregorian).
fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// The civil date of a day count from `days_from_civil`.
fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (
        if m <= 2 {
            yoe + era * 400 + 1
        } else {
            yoe + era * 400
        },
        m,
        d,
    )
}

/// The day number of a line's stamp, `[Www Mmm DD HH:MM:SS YYYY]`, and the rest of the stamp.
fn stamp(line: &str) -> Option<(i64, &str, &str, &str)> {
    let inner = line.strip_prefix('[')?.split(']').next()?;
    let parts: Vec<&str> = inner.split_whitespace().collect();
    let [weekday, month, day, time, year] = parts.as_slice() else {
        return None;
    };
    let m = MONTHS.iter().position(|x| x == month)? as i64 + 1;
    let days = days_from_civil(year.parse().ok()?, m, day.parse().ok()?);
    Some((days, weekday, time, &line[inner.len() + 2..]))
}

/// The log with every stamp moved by `shift` days (the weekday is left as written: nothing reads it).
fn redated(text: &str, shift: i64) -> String {
    let mut out = String::with_capacity(text.len());
    for line in text.lines() {
        match stamp(line) {
            Some((days, weekday, time, rest)) => {
                let (y, m, d) = civil_from_days(days + shift);
                let month = MONTHS[(m - 1) as usize];
                out.push_str(&format!("[{weekday} {month} {d:02} {time} {y}]{rest}"));
            }
            None => out.push_str(line),
        }
        out.push('\n');
    }
    out
}

fn stamped_days(text: &str) -> Vec<i64> {
    text.lines().filter_map(|l| stamp(l).map(|s| s.0)).collect()
}

#[test]
fn the_redating_round_trips() {
    for (y, m, d) in [(2026, 12, 8), (2026, 2, 28), (2024, 2, 29), (1970, 1, 1)] {
        assert_eq!(civil_from_days(days_from_civil(y, m, d)), (y, m, d));
    }
    let line = "[Tue Dec 08 00:00:01 2026] You slash a gnoll for 5 points of damage.";
    assert_eq!(
        redated(line, -1),
        "[Tue Dec 07 00:00:01 2026] You slash a gnoll for 5 points of damage.\n"
    );
}

#[test]
fn every_fixture_reads_the_same_on_the_eve_of_launch() {
    let eve = days_from_civil(2026, 12, 7);
    for (name, text) in fixture_logs() {
        let Some(&last) = stamped_days(&text).iter().max() else {
            continue;
        };
        let moved = redated(&text, eve - last);
        assert_eq!(
            rows(&moved),
            rows(&text),
            "{name} read differently on the eve"
        );
    }
}

#[test]
fn from_launch_only_the_fixtures_that_resummon_read_differently() {
    // Dec 9, not launch day: a line on Dec 8 before 06:00 PST is still before the launch instant.
    let launch = days_from_civil(2026, 12, 9);
    let mut differ = Vec::new();
    for (name, text) in fixture_logs() {
        let Some(&first) = stamped_days(&text).iter().min() else {
            continue;
        };
        let moved = redated(&text, launch - first);
        if rows(&moved) != rows(&text) {
            differ.push(name);
        }
    }
    assert_eq!(
        differ, RESUMMONS,
        "the fixtures that read differently after launch"
    );
}
