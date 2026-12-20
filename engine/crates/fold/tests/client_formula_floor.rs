//! The game's own duration formula, from the player's `spells_us.txt`, read at your level (owner,
//! 2026-12-05: "scales with the CASTER's level"; only spells_us.txt plus the level from the log).
//!
//! The app pushes `clientDurations` (catalog key to `[formula, cap]`) in `buffTrust.define`. The
//! pairs below are hand-copied from the owner's file for the spells named, the way the engine's
//! reader tests author their rows: nothing here reads Daybreak's file.
use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::event::Event;
use fold::modules::buffs::{shared_core, BuffsModule, SharedCore};
use fold::modules::buffs_shapes::{spell_key, SELF_CASTER, UNKNOWN_CASTER};
use fold::modules::buffs_view::ActiveBuff;
use fold::spell_facts::SpellFacts;
use fold::{Defines, EqModule};
use serde_json::{json, Value};

/// A spell per code the engine reads, each one the catalog already states right at level 50:
/// (name, code, cap, the catalog's number).
const ALREADY_RIGHT: [(&str, i64, i64, i64); 10] = [
    ("Asystole", 1, 7, 42_000),
    ("Auspice", 2, 9, 54_000),
    ("Aanya's Quickening", 3, 240, 1_440_000),
    ("Bone Melt", 4, 3, 18_000),
    ("Amplification", 6, 5, 30_000),
    ("Berserker Madness I", 7, 5, 30_000),
    ("Calm", 8, 7, 42_000),
    ("Alacrity", 9, 110, 660_000),
    ("Allure", 10, 205, 960_000),
    ("Accuracy", 11, 300, 1_800_000),
];

fn setup() -> (BuffsModule, SharedCore) {
    let facts = SpellFacts::project(&eqlog::spelldb::shared());
    let core = shared_core(facts.clone());
    (BuffsModule::new(facts, core.clone()), core)
}

fn feed(module: &mut BuffsModule, lines: &[&str]) {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        Some(eqlog::spelldb::shared()),
        Some("Primitive".to_string()),
    );
    for (seq, raw) in lines.iter().enumerate() {
        let mut ev = Ev::new();
        if parser.parse_event(raw, seq as i64, &mut ev) {
            module.on_event(&Event::from_json(ev.finish()).unwrap(), false);
        }
    }
}

fn ding(level: i64) -> String {
    format!("[Sat Dec 05 18:00:00 2026] You have gained a level! Welcome to level {level}!")
}

/// The `buffTrust` payload the app sends, with the client's formulas for `spells`.
fn trust(spells: &[(&str, i64, i64)]) -> Value {
    let client: serde_json::Map<String, Value> = spells
        .iter()
        .map(|(name, code, cap)| (spell_key(name), json!([code, cap])))
        .collect();
    json!({
        "externals": [], "procDebuffs": false, "procSpells": [], "unknownSource": true,
        "clientDurations": client,
    })
}

fn lava(module: &BuffsModule) -> Option<ActiveBuff> {
    module
        .active_buffs()
        .into_iter()
        .find(|r| r.spell == "Shield of Lava")
}

const LAVA_CAST: [&str; 2] = [
    "[Sat Dec 05 18:01:00 2026] You begin casting Shield of Lava.",
    "[Sat Dec 05 18:01:04 2026] You are enveloped by lava.",
];

/// Shield of Lava's page says `15 Min` flat; the game says three ticks a level plus ten, capped at
/// 150. Your own cast at 44 is 142 ticks; a landing with no cast line keeps the top.
#[test]
fn your_cast_reads_the_games_formula_at_your_level() {
    let (mut module, _) = setup();
    module.define(&trust(&[("Shield of Lava", 10, 150)]));
    feed(&mut module, &[&ding(44), LAVA_CAST[0], LAVA_CAST[1]]);
    assert_eq!(lava(&module).unwrap().estimated_ms, Some(852_000));
    let (mut module, _) = setup();
    module.define(&trust(&[("Shield of Lava", 10, 150)]));
    feed(&mut module, &[&ding(44), LAVA_CAST[1]]);
    let buff = lava(&module).unwrap();
    assert_eq!(buff.caster.as_deref(), Some(UNKNOWN_CASTER));
    assert_eq!(buff.estimated_ms, Some(900_000));
}

/// The formulas arrive after the replay (the app reads the file after the fold starts): a live row
/// is restated when they land, as a duration choice restates it.
#[test]
fn formulas_that_arrive_late_restate_a_live_row() {
    let (mut module, _) = setup();
    feed(&mut module, &[&ding(45), LAVA_CAST[0], LAVA_CAST[1]]);
    assert_eq!(
        lava(&module).unwrap().estimated_ms,
        Some(900_000),
        "no file yet"
    );
    module.define(&trust(&[("Shield of Lava", 10, 150)]));
    assert_eq!(
        lava(&module).unwrap().estimated_ms,
        Some(870_000),
        "145 ticks at 45"
    );
    // The same set again changes nothing; an empty one (no file) gives the old number back.
    module.define(&trust(&[("Shield of Lava", 10, 150)]));
    assert_eq!(lava(&module).unwrap().estimated_ms, Some(870_000));
    module.define(&trust(&[]));
    assert_eq!(lava(&module).unwrap().estimated_ms, Some(900_000));
}

/// No regression: at level 50 every sampled code gives the number the catalog already states, and
/// below its cap each scales the way its code says.
#[test]
fn spells_already_right_stay_right_and_scale_below_their_cap() {
    let (mut module, core) = setup();
    let sample: Vec<(&str, i64, i64)> = ALREADY_RIGHT.iter().map(|s| (s.0, s.1, s.2)).collect();
    module.define(&trust(&sample));
    feed(&mut module, &[&ding(50)]);
    for (name, _, _, catalog) in ALREADY_RIGHT {
        let stats = &core.borrow().stats;
        assert_eq!(
            stats.db_duration_for(&spell_key(name)),
            Some(catalog),
            "{name} in the catalog"
        );
        assert_eq!(
            stats.floor_for(&spell_key(name), SELF_CASTER),
            Some(catalog),
            "{name} at 50"
        );
    }
    // A fresh character at 5 (the highest level stated is kept, so a second ding could not lower it).
    let (mut module, core) = setup();
    module.define(&trust(&sample));
    feed(&mut module, &[&ding(5)]);
    let stats = &core.borrow().stats;
    let at_5 = |name: &str| stats.floor_for(&spell_key(name), SELF_CASTER);
    assert_eq!(at_5("Alacrity"), Some(20 * 6_000), "code 9: 2 x 5 + 10");
    assert_eq!(
        at_5("Aanya's Quickening"),
        Some(150 * 6_000),
        "code 3: 30 x 5"
    );
    assert_eq!(at_5("Accuracy"), Some(240 * 6_000), "code 11: 30 x 5 + 90");
    assert_eq!(at_5("Allure"), Some(25 * 6_000), "code 10: 3 x 5 + 10");
    assert_eq!(at_5("Auspice"), Some(7 * 6_000), "code 2: 5 / 2 + 5");
    assert_eq!(at_5("Asystole"), Some(2 * 6_000), "code 1: 5 / 2");
    assert_eq!(
        at_5("Bone Melt"),
        Some(18_000),
        "code 4: the cap at any level"
    );
    // A named caster's level is not known: the catalog's number.
    assert_eq!(
        stats.floor_for(&spell_key("Alacrity"), "kamas"),
        Some(660_000)
    );
}

/// A code the engine leaves to the page (a bard song's 5, the blessings' 15, the 3600 of the
/// elixirs) changes nothing, and a spell the file does not state falls back to the wiki's range.
#[test]
fn codes_left_to_the_page_and_spells_the_file_lacks_fall_back() {
    let (mut module, core) = setup();
    module.define(&trust(&[
        ("Alacrity", 5, 2),
        ("Shield of Lava", 15, 150),
        ("Accuracy", 3600, 300),
    ]));
    feed(&mut module, &[&ding(30)]);
    let stats = &core.borrow().stats;
    assert_eq!(
        stats.floor_for(&spell_key("Alacrity"), SELF_CASTER),
        Some(660_000)
    );
    assert_eq!(
        stats.floor_for(&spell_key("Shield of Lava"), SELF_CASTER),
        Some(900_000)
    );
    assert_eq!(
        stats.floor_for(&spell_key("Accuracy"), SELF_CASTER),
        Some(1_800_000)
    );
    // Kilva's Skin of Flame is not in this set: the wiki's `1.2 minutes @L1 to 13 minutes @L60`.
    assert_eq!(
        stats.floor_for(&spell_key("Kilva's Skin of Flame"), SELF_CASTER),
        Some(70 * 6_000)
    );
}

/// The owner's Alacrity (owner's log, 2026-12-05): his capped loadout's `/who` said 50, a new class
/// then dinged to 23, and Alacrity cast from the level-50 class still ran 692-829 s, the 110-tick
/// cap with his focus. The log's level is the loadout's lowest class, so the floor reads the
/// HIGHEST stated since the last rebirth: 110 ticks, not the 56 a stated 23 gives. A rebirth clears
/// it, and the next statement starts again.
#[test]
fn a_lower_class_dinging_does_not_lower_your_casts() {
    const ALACRITY: [&str; 2] = [
        "[Sat Dec 05 18:05:00 2026] You begin casting Alacrity.",
        "[Sat Dec 05 18:05:04 2026] You feel much faster.",
    ];
    let alacrity = |m: &BuffsModule| {
        m.active_buffs()
            .into_iter()
            .find(|r| r.spell == "Alacrity")
            .and_then(|r| r.estimated_ms)
    };
    let (mut module, core) = setup();
    module.define(&trust(&[("Alacrity", 9, 110)]));
    feed(
        &mut module,
        &[
            "[Sat Dec 05 18:00:00 2026] [50 WAR/MNK/SHM] Primitive (Iksar)  ZONE: Oasis of Marr (oasis)  ",
            &ding(23),
            ALACRITY[0],
            ALACRITY[1],
        ],
    );
    assert_eq!(
        alacrity(&module),
        Some(660_000),
        "110 ticks, the level-50 class's"
    );
    module.on_event(
        &Event::from_json(r#"{"kind":"epoch","seq":90,"ts":1,"raw":"x"}"#).unwrap(),
        false,
    );
    feed(&mut module, &[&ding(23)]);
    let floor = core
        .borrow()
        .stats
        .floor_for(&spell_key("Alacrity"), SELF_CASTER);
    assert_eq!(floor, Some(56 * 6_000), "after a rebirth, 2 x 23 + 10");
}

const ARCH_LICH_CAST: [&str; 2] = [
    "[Sat Dec 05 18:01:00 2026] You begin casting Arch Lich.",
    "[Sat Dec 05 18:01:06 2026] You feel the skin peel from your bones.",
];

fn arch_lich(module: &BuffsModule) -> Option<ActiveBuff> {
    module
        .active_buffs()
        .into_iter()
        .find(|r| r.spell == "Arch Lich")
}

/// Code 50 is "until cancelled". The Rulers of Kunark client (2026-12-07) moved Arch Lich from code
/// 3 to code 50 (cap 600 kept) while its page still says 19 minutes: with the player's file the row
/// is permanent; without it (or with the old code) it counts down as before.
#[test]
fn code_50_in_your_file_makes_the_buff_permanent() {
    let (mut module, _) = setup();
    module.define(&trust(&[("Arch Lich", 50, 600)]));
    feed(&mut module, &[&ding(60), ARCH_LICH_CAST[0], ARCH_LICH_CAST[1]]);
    let buff = arch_lich(&module).unwrap();
    assert_eq!(buff.permanent, Some(true), "the client says until cancelled");

    let (mut module, _) = setup();
    module.define(&trust(&[("Arch Lich", 3, 600)]));
    feed(&mut module, &[&ding(60), ARCH_LICH_CAST[0], ARCH_LICH_CAST[1]]);
    assert_ne!(arch_lich(&module).unwrap().permanent, Some(true), "the pre-Kunark code counts down");

    let (mut module, _) = setup();
    feed(&mut module, &[&ding(60), ARCH_LICH_CAST[0], ARCH_LICH_CAST[1]]);
    assert_ne!(arch_lich(&module).unwrap().permanent, Some(true), "no file: the page's 19 minutes");
}
