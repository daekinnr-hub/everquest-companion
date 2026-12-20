//! The agreed gap (three kills inside fifty seconds), the wiki floor it lowers, and the zone cap that
//! never pushes out the zone you stand in, on the parent test file's helpers (split out for the
//! factoring bar, 2026-12-06).

use super::*;

/// The owner's 31 measured Enynti gaps, in seconds (`tests/respawnLearn.test.mts`).
const ENYNTI_S: [i64; 31] = [
    558, 956, 1010, 656, 676, 550, 554, 669, 532, 533, 530, 618, 531, 544, 599, 543, 559, 608, 929,
    881, 530, 2035, 529, 2272, 1921, 542, 530, 1350, 1037, 1353, 2764,
];

/// What one mob's gaps (in seconds) agree on, with gaps under `floor` ms left out.
fn agreed_of(gaps_s: &[i64], floor: i64) -> Option<i64> {
    let mut store = LearnedStore::default();
    for g in gaps_s {
        store.record("z::m", ("m", "M", "z"), 0, g * 1000);
    }
    store.agreed("m", |_| true, floor)
}

/// Three gaps inside 50 s agree, and the lowest such cluster is the number (the Gaps tab's own rule).
#[test]
fn three_gaps_inside_fifty_seconds_agree_on_the_lowest_of_them() {
    assert_eq!(agreed_of(&ENYNTI_S, 0), Some(529_000));
    assert_eq!(agreed_of(&[527, 567, 529], 0), Some(527_000));
    assert_eq!(agreed_of(&[527, 529], 0), None, "two gaps are not enough");
    assert_eq!(
        agreed_of(&[527, 529, 600], 0),
        None,
        "nor three that sit apart"
    );
    assert_eq!(
        agreed_of(&[60, 75, 90, 720, 730, 740], 0),
        None,
        "under two minutes is two spawns sharing the name"
    );
    assert_eq!(
        agreed_of(&[60, 75, 90, 720, 730, 740], 600_000),
        Some(720_000),
        "a ten-minute floor leaves the short gaps out"
    );
}

/// The two numbers that decide when the clock drops under the wiki time, each on its boundary. The
/// same sets as `tests/respawnAgreed.test.mts` (`agreedGap`) and `tests/respawnLearn.test.mts`.
#[test]
fn the_fifty_second_window_and_the_two_minute_rule_sit_on_their_boundaries() {
    assert_eq!(
        agreed_of(&[600, 625, 650], 0),
        Some(600_000),
        "exactly 50 s apart agree"
    );
    assert_eq!(agreed_of(&[600, 625, 651], 0), None, "51 s do not");
    assert_eq!(
        agreed_of(&[120, 121, 122], 0),
        Some(120_000),
        "two minutes is not under two minutes"
    );
    // Stricter than the Gaps tab on purpose: it reads the peak (120 s here), this the lowest gap.
    assert_eq!(
        agreed_of(&[119, 120, 121], 0),
        None,
        "tested on the lowest gap, not the peak"
    );
    assert_eq!(
        agreed_of(&[100, 121, 122, 123], 0),
        None,
        "a lowest window that starts under two minutes offers nothing"
    );
}

/// The agreed gap lowers a longer wiki floor and does nothing else to the ladder (fork #8).
#[test]
fn an_agreed_gap_lowers_a_longer_wiki_floor_and_nothing_else() {
    let ladder = |observed: i64, wiki: Option<i64>, agreed: Option<i64>| {
        resolve_respawn(None, Some(observed), 3, floor_of(wiki, agreed))
    };
    assert_eq!(
        ladder(529_000, Some(1_320_000), Some(529_000)),
        (Some(529_000), "observed")
    );
    assert_eq!(
        ladder(529_000, Some(1_320_000), None),
        (Some(1_320_000), "observed"),
        "no agreement keeps the wiki floor"
    );
    assert_eq!(
        ladder(200_000, Some(1_320_000), Some(529_000)),
        (Some(529_000), "observed"),
        "an outlier under the agreed gap"
    );
    assert_eq!(
        ladder(529_000, Some(300_000), Some(529_000)),
        (Some(529_000), "observed"),
        "a wiki time under the kills"
    );
    assert_eq!(
        floor_of(Some(300_000), Some(529_000)),
        Some(300_000),
        "never raised"
    );
    assert_eq!(
        ladder(200_000, None, Some(529_000)),
        (Some(200_000), "observed"),
        "no wiki time, no floor"
    );
}

fn death_of(name: &str, ts: i64) -> String {
    serde_json::json!({ "kind": "death", "seq": 0, "ts": ts, "raw": "d", "name": name, "bySelf": true }).to_string()
}

/// fork #8: the page said 22 minutes, the kills 8:50 apart, and the clock kept the page's number.
/// Four kills 530 s apart in one stay are three agreeing gaps, and the clock is theirs.
#[test]
fn agreeing_kills_number_the_clock_under_a_longer_wiki_time() {
    // Any page stating more than ten minutes, picked at run time: never a named page.
    let page = wiki()
        .values()
        .filter(|w| w.seconds.is_some_and(|s| s > 600) && id_key(&w.key) == w.key)
        .min_by(|a, b| a.key.cmp(&b.key))
        .expect("a page with a stated respawn");
    let wiki_ms = page.seconds.unwrap_or_default() * 1000;
    let watch = RespawnWatchPref {
        key: page.key.clone(),
        display: page.key.clone(),
        custom_sec: None,
        shared_name: false,
    };
    let mut m = RespawnModule::new(
        NOW,
        RespawnPrefs {
            watches: vec![watch],
        },
    );
    m.on_event(&ev(&zone(T_ZONE)), false);
    for n in 0..3 {
        m.on_event(&ev(&death_of(&page.key, T_DEATH + n * 530_000)), false);
    }
    let two = only_row(&m);
    assert_eq!(
        (two.agreed_ms, two.estimate_ms),
        (None, Some(wiki_ms)),
        "two gaps keep the wiki floor"
    );
    assert!(
        m.snapshot()["state"]["rows"][0].get("agreedMs").is_none(),
        "absent, never null"
    );
    m.on_event(&ev(&death_of(&page.key, T_DEATH + 3 * 530_000)), false);
    let three = only_row(&m);
    assert_eq!(
        (three.estimate_ms, three.source, three.samples),
        (Some(530_000), "observed", 3)
    );
    assert_eq!(
        three.wiki_ms,
        Some(wiki_ms),
        "the row still states the page's own number"
    );
    assert_eq!(m.snapshot()["state"]["rows"][0]["agreedMs"], 530_000);
}

/// A watch marked "several mobs share this name" keeps its ten-minute floor under the agreed gap:
/// two spawns' short gaps agree with each other and must never lower the wiki time, while agreeing
/// gaps of ten minutes or more still do.
#[test]
fn a_shared_names_short_gaps_never_lower_the_wiki_floor() {
    // Any page stating more than fifteen minutes, picked at run time: never a named page.
    let page = wiki()
        .values()
        .filter(|w| w.seconds.is_some_and(|s| s > 900) && id_key(&w.key) == w.key)
        .min_by(|a, b| a.key.cmp(&b.key))
        .expect("a page with a stated respawn over fifteen minutes");
    let wiki_ms = page.seconds.unwrap_or_default() * 1000;
    let watch = RespawnWatchPref {
        key: page.key.clone(),
        display: page.key.clone(),
        custom_sec: None,
        shared_name: true,
    };
    let mut m = RespawnModule::new(
        NOW,
        RespawnPrefs {
            watches: vec![watch],
        },
    );
    m.on_event(&ev(&zone(T_ZONE)), false);
    // Three agreeing gaps of 130 s: over the two-minute rule, under the ten-minute floor.
    for n in 0..4 {
        m.on_event(&ev(&death_of(&page.key, T_DEATH + n * 130_000)), false);
    }
    let short = only_row(&m);
    assert_eq!(
        (short.agreed_ms, short.estimate_ms, short.source),
        (None, Some(wiki_ms), "wiki")
    );
    assert_eq!((short.observed_ms, short.samples), (None, 0));
    assert!(
        m.snapshot()["state"]["rows"][0].get("agreedMs").is_none(),
        "absent, never null"
    );
    // Three more of 720, 730 and 740 s: these agree above the floor, and the clock is theirs.
    let t = T_DEATH + 3 * 130_000;
    for after in [720_000, 1_450_000, 2_190_000] {
        m.on_event(&ev(&death_of(&page.key, t + after)), false);
    }
    let long = only_row(&m);
    assert_eq!(
        (long.agreed_ms, long.estimate_ms, long.source, long.samples),
        (Some(720_000), Some(720_000), "observed", 3)
    );
    assert_eq!(
        long.wiki_ms,
        Some(wiki_ms),
        "the row still states the page's own number"
    );
}

/// Gaps a closed private instance taught count toward the agreed gap, pooled as the estimate is.
#[test]
fn gaps_learned_in_a_closed_private_instance_count_toward_the_agreed_gap() {
    let mut m = RespawnModule::new(NOW, watching_without_a_number());
    m.on_event(
        &ev(&instance_created(T_ZONE - 1_000, "Lake Nerius", 17)),
        false,
    );
    m.on_event(&ev(&zone_named(T_ZONE, "Lake Nerius 4 (Refined)")), false);
    for n in 0..3 {
        m.on_event(&ev(&death(n, T_DEATH + n * 530_000)), false);
    }
    assert_eq!(only_row(&m).agreed_ms, None, "two gaps do not agree yet");
    // The zone's next instance closes the first; one more gap there is the third.
    let t_next = T_DEATH + 3 * 530_000;
    m.on_event(&ev(&instance_created(t_next, "Lake Nerius", 18)), false);
    m.on_event(&ev(&zone_named(t_next + 1_000, "Lake Nerius")), false);
    m.on_event(&ev(&death(4, t_next + 60_000)), false);
    m.on_event(&ev(&death(5, t_next + 60_000 + 540_000)), false);
    let row = only_row(&m);
    assert_eq!((row.agreed_ms, row.samples), (Some(530_000), 3));
    assert_eq!(
        row.estimate_ms,
        Some(530_000),
        "no wiki time: the smallest gap, as before"
    );
}

fn watching_mobs(n: usize) -> RespawnPrefs {
    let watch = |i: usize| RespawnWatchPref {
        key: format!("mob {i}"),
        display: format!("mob {i}"),
        custom_sec: None,
        shared_name: false,
    };
    RespawnPrefs {
        watches: (0..n).map(watch).collect(),
    }
}

/// Enter `zone` at `*ts` and kill `mob 0` .. `mob n-1` there, a second apart.
fn kill_mobs_in(m: &mut RespawnModule, zone: &str, n: usize, ts: &mut i64) {
    m.on_event(&ev(&zone_named(*ts, zone)), false);
    for i in 0..n {
        *ts += 1_000;
        m.on_event(&ev(&death_of(&format!("mob {i}"), *ts)), false);
    }
    *ts += 1_000;
}

/// The row cap is for the other zones. A clock per place of the zone you stand in is the promise
/// (owner, 2026-11-03), and a row cut by the cap read as "none killed here yet": 13 mobs across
/// five tiers are 65 clocks, and the tier killed longest ago is the one you came back to.
#[test]
fn the_zone_you_stand_in_keeps_every_clock_past_the_cap() {
    let mut m = RespawnModule::new(NOW, watching_mobs(13));
    let mut ts = T_ZONE;
    let tiers = [
        "Lake Nerius",
        "Lake Nerius 1 (Awakened)",
        "Lake Nerius 2 (Adaptive)",
        "Lake Nerius 3 (Fused)",
        "Lake Nerius 4 (Refined)",
    ];
    for tier in tiers {
        kill_mobs_in(&mut m, tier, 13, &mut ts);
    }
    m.on_event(&ev(&zone_named(ts, "Lake Nerius")), false);
    let rows = m.watch_rows(ts);
    assert_eq!(rows.len(), 65, "every tier's clocks");
    assert_eq!(
        rows.iter().filter(|r| r.zone == "Lake Nerius").count(),
        13,
        "the tier killed first lost none"
    );
    // A private instance of the zone is one of its places too.
    m.on_event(&ev(&instance_created(ts + 1_000, "Lake Nerius", 17)), false);
    m.on_event(
        &ev(&zone_named(ts + 2_000, "Lake Nerius 4 (Refined)")),
        false,
    );
    assert_eq!(m.watch_rows(ts).len(), 65);
}

/// Kills in other zones never push out the zone you stand in, and the other zones stay capped.
#[test]
fn kills_in_other_zones_never_push_out_the_zone_you_stand_in() {
    let mut m = RespawnModule::new(NOW, watching_mobs(70));
    let mut ts = T_ZONE;
    kill_mobs_in(&mut m, "Befallen", 2, &mut ts);
    kill_mobs_in(&mut m, "The Ruins of Old Guk", 70, &mut ts);
    m.on_event(&ev(&zone_named(ts, "Befallen")), false);
    let rows = m.watch_rows(ts);
    assert_eq!(
        rows.iter().filter(|r| r.zone == "Befallen").count(),
        2,
        "both clocks of the zone you came back to"
    );
    assert_eq!(
        rows.iter().filter(|r| r.zone != "Befallen").count(),
        60,
        "the other zones hold the cap"
    );
    // Standing elsewhere, Befallen's clocks are the oldest of the other zones and the cap cuts them.
    m.on_event(&ev(&zone_named(ts + 1_000, "Najena")), false);
    let away = m.watch_rows(ts);
    assert_eq!(
        (
            away.len(),
            away.iter().filter(|r| r.zone == "Befallen").count()
        ),
        (60, 0)
    );
}
