//! THE CHECKPOINT LAW: a fold restored from a checkpoint taken at byte B and handed the rest of the
//! log equals a fold of the whole log — every module's published snapshot, every module's announce
//! cursor, the combat snapshot and every fight's own view, deep-equal, at many cut points of
//! committed logs (`docs/community/plans/2026-12-05-engine-checkpoint.md`, P1).
//!
//! The world is built as `parity` builds it (the spell catalog, the character off the log, the
//! combat engine) and split as the engine splits it (`TailCore`, cut at line ends). After the last
//! line both worlds take the same go-live: one wall-clock tick and the combat engine set live, then
//! are compared again, so state the tick or the live sweeps read is checked too.
//!
//! The cut points: deciles, and the line after the first zone line, the first session start, the
//! first melee hit, the first spell landing and the first group line, so a cut falls mid-session,
//! mid-fight and mid-buff. Every checkpoint is also restored, saved again and compared byte length
//! for byte length, which catches a field one side writes and the other drops.

use std::collections::HashSet;
use std::path::PathBuf;

use fold::checkpoint::{everything, feed, go_live};
use fold::combat::CombatEngine;
use fold::{ClusterDeps, Fold};
use serde_json::{json, Value};

const CHARACTER: &str = "Primitive";

fn parser() -> eqlog::Parser {
    eqlog::parser_for(CHARACTER, tz())
}

fn tz() -> eqlog::Tz {
    eqlog::Tz::get("America/Los_Angeles").expect("a zone")
}

/// A fold built the way `parity --snapshots` builds one. `construction_now_ms` is pinned (it is a
/// construction input, the same for both worlds by definition).
fn world(parser: &eqlog::Parser) -> Fold {
    let clock = eqlog::Clock::new(tz());
    let launch_ms = fold::epoch::launch_ms(&clock);
    let deps = ClusterDeps {
        known_spell: parser
            .spell_db()
            .map(|db| db.keys().map(str::to_string).collect::<HashSet<String>>())
            .unwrap_or_default(),
        spell_classes: parser
            .spell_db()
            .map(fold::modules::combo::evidence::spell_class_index)
            .unwrap_or_default(),
        launch_ms,
        construction_now_ms: 1_767_225_600_000,
        character: Some(json!({ "name": CHARACTER, "server": "freeport", "logPath": "fixture" })),
        self_name: None,
        respawn_prefs: fold::modules::respawn::RespawnPrefs::default(),
        facts: parser
            .spell_db()
            .map(fold::spell_facts::SpellFacts::project)
            .unwrap_or_default(),
    };
    let mut engine = CombatEngine::new();
    engine.reset();
    engine.set_player_name(CHARACTER);
    Fold::new(fold::registered(deps), launch_ms).with_combat(engine)
}

fn assert_same(full: &Value, resumed: &Value, what: &str) {
    if let Some(d) = fold::first_difference(full, resumed) {
        panic!("{what}: the resumed fold differs from the full read at {d}");
    }
}

/// Where a checkpoint saved again from its own restore differs in length from the first, part by
/// part, with the bytes around the first difference. Length, not bytes: a `HashMap` writes its
/// entries in its own order, which a fresh map does not repeat.
fn first_part_difference(a: &[u8], b: &[u8]) -> Option<String> {
    let parts =
        |x: &[u8]| -> Vec<Vec<u8>> { x.split(|&c| c == b'\n').map(<[u8]>::to_vec).collect() };
    for (p, q) in parts(a).iter().zip(parts(b).iter()) {
        if p.len() != q.len() {
            let id = String::from_utf8_lossy(&p[..p.iter().position(|&c| c == b' ').unwrap_or(0)])
                .into_owned();
            let at = p
                .iter()
                .zip(q.iter())
                .position(|(x, y)| x != y)
                .unwrap_or(p.len().min(q.len()));
            let from = at.saturating_sub(120);
            let show =
                |x: &[u8]| String::from_utf8_lossy(&x[from..(at + 120).min(x.len())]).into_owned();
            return Some(format!(
                "part {id}, {} vs {} bytes, at {at}: {} ||| {}",
                p.len(),
                q.len(),
                show(p),
                show(q)
            ));
        }
    }
    None
}

/// Line ends to cut at: deciles plus the line after the first of each shape named in the header.
fn cut_points(bytes: &[u8]) -> Vec<usize> {
    let mut ends = vec![0usize];
    let mut firsts: Vec<usize> = Vec::new();
    let marks = [
        "You have entered",
        "Welcome to EverQuest",
        " for ",
        "You feel",
        "has joined the group",
        "begins to cast",
    ];
    let mut seen = [false; 6];
    let mut start = 0usize;
    for (i, &b) in bytes.iter().enumerate() {
        if b == b'\n' {
            let line = String::from_utf8_lossy(&bytes[start..i]);
            for (k, m) in marks.iter().enumerate() {
                if !seen[k] && line.contains(m) {
                    seen[k] = true;
                    firsts.push(i + 1);
                }
            }
            ends.push(i + 1);
            start = i + 1;
        }
    }
    let mut cuts: Vec<usize> = (1..10).map(|d| ends[ends.len() * d / 10]).collect();
    cuts.extend(firsts);
    cuts.push(0);
    cuts.push(*ends.last().expect("a line end"));
    cuts.sort_unstable();
    cuts.dedup();
    cuts
}

/// The law over one log: the full read against a checkpoint at every cut point.
fn resumes_equal_the_full_read(bytes: &[u8]) -> usize {
    let parser = parser();
    let cuts = cut_points(bytes);
    // One prefix fold walks every cut and leaves a checkpoint at each; carried on to the end it IS
    // the full read.
    let mut full = world(&parser);
    let mut saved: Vec<(usize, i64, Vec<u8>)> = Vec::new();
    let (mut at, mut seq) = (0usize, 0i64);
    for &cut in &cuts {
        seq = feed(&mut full, &parser, at as u64, &bytes[at..cut], seq);
        at = cut;
        let mut body = Vec::new();
        full.save_checkpoint(&mut body).expect("a checkpoint");
        saved.push((cut, seq, body));
    }
    seq = feed(&mut full, &parser, at as u64, &bytes[at..], seq);
    let end_seq = seq;
    let want = everything(&full);
    go_live(&mut full);
    let want_live = everything(&full);

    for (cut, seq, body) in &saved {
        let mut resumed = world(&parser);
        resumed
            .restore_checkpoint(body)
            .unwrap_or_else(|e| panic!("restore at byte {cut}: {e}"));
        // Saved again at once: what was read back is what was written.
        let mut again = Vec::new();
        resumed.save_checkpoint(&mut again).expect("a checkpoint");
        if let Some(d) = first_part_difference(body, &again) {
            if let Ok(dir) = std::env::var("CHECKPOINT_DUMP") {
                let _ = std::fs::write(format!("{dir}/a-{cut}.txt"), body);
                let _ = std::fs::write(format!("{dir}/b-{cut}.txt"), &again);
            }
            panic!("byte {cut}: a restored checkpoint saves differently: {d}");
        }
        let next = feed(&mut resumed, &parser, *cut as u64, &bytes[*cut..], *seq);
        assert_eq!(next, end_seq, "byte {cut}: the event count");
        assert_same(&want, &everything(&resumed), &format!("cut at byte {cut}"));
        go_live(&mut resumed);
        assert_same(
            &want_live,
            &everything(&resumed),
            &format!("cut at byte {cut}, live"),
        );
    }
    cuts.len()
}

fn fixture(name: &str) -> Vec<u8> {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../tests/fixtures")
        .join(name);
    std::fs::read(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

macro_rules! law {
    ($name:ident, $file:literal) => {
        law!($name, $file, 10);
    };
    ($name:ident, $file:literal, $min_cuts:literal) => {
        #[test]
        fn $name() {
            let cuts = resumes_equal_the_full_read(&fixture($file));
            assert!(cuts >= $min_cuts, "{cuts} cut points");
        }
    };
}

// Combat, pets and procs.
law!(
    a_long_fight_log_resumes_exactly,
    "jos437-finishing-blow.log"
);
law!(
    a_pet_buff_and_kill_credit_log_resumes_exactly,
    "p4-pet-buff-kill-credit.log"
);
law!(a_proc_log_resumes_exactly, "w38-proc-ppm.log");

#[test]
fn restoring_between_earthquake_targets_keeps_the_volley_open() {
    let log = b"[Wed Dec 16 18:20:00 2026] You begin reciting the spellblade invocation.
[Wed Dec 16 18:20:00 2026] You slash a gorgon for 70 points of damage.
[Wed Dec 16 18:20:00 2026] You hit a gorgon for 246 points of magic damage by Earthquake.
[Wed Dec 16 18:20:01 2026] You hit a gorgon for 234 points of magic damage by Earthquake.
[Wed Dec 16 18:20:01 2026] You slash a gorgon for 70 points of damage.
[Wed Dec 16 18:20:01 2026] You hit a gorgon for 230 points of magic damage by Earthquake.
";
    assert_eq!(resumes_equal_the_full_read(log), 7);
}

#[test]
fn pet_casts_and_paired_proc_lines_survive_a_restore() {
    let log = b"[Thu Dec 17 03:20:39 2026] Kasobtik says, 'My leader is Primitive.'
[Thu Dec 17 03:20:40 2026] Kasobtik crushes a gorgon for 242 points of damage.
[Thu Dec 17 03:20:41 2026] Kasobtik begins casting Water Elemental Attack.
[Thu Dec 17 03:20:41 2026] Kasobtik hit a gorgon for 39 points of cold damage by Water Elemental Attack.
[Thu Dec 17 03:20:42 2026] Kasobtik tries to bash a gorgon, but misses!
[Thu Dec 17 03:20:42 2026] Kasobtik hit a gorgon for 105 points of magic damage by Lifedraw.
[Thu Dec 17 03:20:42 2026] Kasobtik healed itself for 105 hit points by Lifedraw.
";
    assert_eq!(resumes_equal_the_full_read(log), 8);
}

#[test]
fn group_proc_clocks_and_casts_survive_a_restore() {
    let log = b"[Wed Dec 16 18:20:00 2026] Malkil has joined the group.
[Wed Dec 16 18:20:00 2026] You slash a gorgon for 70 points of damage.
[Wed Dec 16 18:20:00 2026] Malkil slashes a gorgon for 52 points of damage.
[Wed Dec 16 18:20:01 2026] Malkil begins casting Earthquake.
[Wed Dec 16 18:20:03 2026] Malkil hit a gorgon for 246 points of magic damage by Earthquake.
[Wed Dec 16 18:20:04 2026] Malkil slashes a gorgon for 50 points of damage.
[Wed Dec 16 18:20:04 2026] Malkil hit a gorgon for 246 points of magic damage by Earthquake.
[Wed Dec 16 18:20:04 2026] Malkil hit a gorgon for 234 points of magic damage by Earthquake.
";
    assert_eq!(resumes_equal_the_full_read(log), 9);
}

law!(
    a_death_bound_log_resumes_exactly,
    "w70-dracoliche-death-bound.log"
);
// Class combo across loadout swaps, the who list, groups.
law!(
    a_loadout_swap_log_resumes_exactly,
    "cw2-loadout-swap-aug2.log"
);
law!(
    a_group_lifecycle_log_resumes_exactly,
    "g1-group-lifecycle.log"
);
// The app's own e2e logs: combat, the overlay, leveling.
law!(the_e2e_combat_log_resumes_exactly, "e2e-combat.log");
law!(the_e2e_overlay_log_resumes_exactly, "e2e-overlay.log");
law!(the_e2e_leveling_log_resumes_exactly, "e2e-leveling.log");
// Crawls, factions, the bind point, the launch epoch.
law!(a_crawl_log_resumes_exactly, "dc-sebilis-guard-kills.log");
law!(the_faction_log_resumes_exactly, "faction-log.log");
law!(the_bind_point_log_resumes_exactly, "bind-point.log");
law!(the_epoch_wipe_log_resumes_exactly, "epoch-beta-wipe.log");
// The buffs core's `level` (the caster level a level-formula duration is read at): four lines, a
// ding, a cast, the landing, the wear-off, so every line end is a cut, one between the ding and
// the landing among them.
law!(
    a_level_formula_buff_log_resumes_exactly,
    "kilva-skin-level.log",
    5
);

/// A checkpoint with a part missing or out of order, another format or another codec is refused,
/// never half-taken silently. The header is the first line, and it names the codec.
#[test]
fn a_damaged_body_is_refused() {
    let parser = parser();
    let mut fold = world(&parser);
    feed(&mut fold, &parser, 0, &fixture("bind-point.log"), 0);
    let mut body = Vec::new();
    fold.save_checkpoint(&mut body).expect("a checkpoint");
    let text = String::from_utf8(body).expect("utf-8");
    let lines: Vec<&str> = text.lines().collect();
    assert_eq!(lines[0], r#"header {"format":6,"codec":"json"}"#);
    let refused = |body: &str| world(&parser).restore_checkpoint(body.as_bytes()).is_err();
    // The header dropped, and the first module part.
    assert!(refused(&(lines[1..].join("\n") + "\n")));
    let mut no_combo = lines.clone();
    no_combo.remove(1);
    assert!(refused(&(no_combo.join("\n") + "\n")));
    // A stray part after the last.
    assert!(refused(&(text.clone() + "extra {}\n")));
    // Another format, another codec.
    assert!(refused(&text.replacen("\"format\":6", "\"format\":5", 1)));
    assert!(refused(&text.replacen(
        "\"codec\":\"json\"",
        "\"codec\":\"postcard\"",
        1
    )));
    // And the body untouched restores.
    assert!(!refused(&text));
}
