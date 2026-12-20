//! `src/main/data/spellDb.ts`, as the fold reads it — the per-line facts the buffs model asks the
//! spell catalog for, projected into an owned table at construction.
//!
//! A projection rather than a borrow, because nothing in `fold` borrows the parser: that is what
//! lets a `Fold` outlive, precede or be moved independently of the `Parser` that fed it. The whole
//! dependency is ~1,900 small rows copied once.
//!
//! Three facts are derived here, at projection time, because all are pure functions of a row and so
//! cannot disagree with themselves later:
//!
//!   * nature — the fold of the DB's `spellType` vocabulary onto beneficial / detrimental /
//!     unknown. It is the one answer to "buff or debuff", which never comes from the shape of the
//!     target.
//!   * calms target — the orthogonal question: does this spell's beneficial effect happen to an
//!     enemy (Pacify, Soothe, Calm, Lull)? Derived from the landing sentences rather than typed, so
//!     a re-scrape that adds a rank joins the family for free.
//!   * duration category — which rate an upgrade tier grows this spell's duration at, read off the
//!     effect list rather than the type column.
//!   * level formula — the two points of a `1.2 minutes @L1 to 13 minutes @L60` duration, so a
//!     caster's level can be read off the line instead of the top (`crate::level_duration`).
//!
//! `by_key` is keyed by the one spell key (`spell_canon_key`, since 2026-11-30 also the DB's) and
//! looked up with keys the modules built through the same function.

use crate::level_duration::{parse_level_duration, LevelDuration};
use eqlog::names::spell_canon_key;
use eqlog::spelldb::{cast_on_other_suffix, LandingIndex, SpellDb};
use std::collections::HashMap;
use std::sync::OnceLock;

/// `SpellNature` — what `spellNature` folds `spellType` onto.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Nature {
    Beneficial,
    Detrimental,
    Unknown,
}

/// Which of the upgrade system's duration-growth categories a spell belongs to.
///
/// Read off what the effect list says the spell DOES, because the type column answers
/// `Beneficial`/`Detrimental` for 1,795 of the 2,006 committed rows and cannot separate a DoT from
/// a slow.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DurationCategory {
    DotHot,
    Buff,
    Debuff,
    CrowdControl,
    ProcBuff,
    /// The page listed no effect beyond a counter, so it never said what the spell does.
    Unstated,
}

/// `BENEFICIAL_TYPES`. The counts beside each are the committed spells.json's, kept so the table is
/// auditable rather than a list somebody wrote down.
const BENEFICIAL_TYPES: &[&str] = &[
    "Beneficial",              // 1079
    "Statistic Buff",          // 34
    "Resist Buff",             // 11
    "Pet",                     // 9 — the pet summons; a friendly cast either way
    "Utility Beneficial",      // 6
    "Heal",                    // 6
    "Heal Over Time",          // 6
    "Pet Buff",                // 6
    "Pet Heal",                // 5
    "Haste",                   // 3
    "Cure",                    // 3
    "Movement Buff",           // 3
    "Remove Curse",            // 2
    "Vision",                  // 2
    "Summon Item",             // 2
    "Beneficial (Group only)", // 1
    "Invisibility",            // 1
    "Buff",                    // 1
    "Proc Buff",               // 1 — Spirit of the Puma
    "Regen",                   // 1
    "Damage Shield",           // 1 — cast on you/your pet, not on the mob
    "Block",                   // 1
];

/// `DETRIMENTAL_TYPES`.
const DETRIMENTAL_TYPES: &[&str] = &[
    "Detrimental",         // 713
    "Direct Damage",       // 8
    "Damage Over Time",    // 4
    "Utility Detrimental", // 2 — Cancel Magic, Flash of Light
    "Curse",               // 2
    "Slow",                // 2
    "Stun",                // 1
    "Root",                // 1
    "Statistic Debuff",    // 1
    "DD",                  // 1
];

/// `CALM_LANDING_MESSAGES` — the three sentences the calm roster is derived from. Nothing else in
/// the committed DB prints any of them, which is why the family is enumerable rather than typed.
const CALM_LANDING_MESSAGES: &[&str] = &[
    "Someone looks less aggressive.",
    "Someone calms down.",
    "Someone looks friendly.",
];

/// The type column's own word for an over-time spell. A subset of what [`hp_per_tick`] finds over
/// the committed catalog, kept because it is the wiki's own statement rather than our reading.
const DOT_HOT_TYPES: &[&str] = &["Damage Over Time", "Heal Over Time", "Regen"];

/// A hit-point change per tick — the one effect line separating a DoT or HoT from a debuff or buff.
/// Mana and endurance regen are deliberately not it: a mana regen line is a buff. The wiki writes
/// the hit points four ways (`Hitpoints`, `Hit Points`, `HP`, `health`) and the verb with or without
/// an `s` (`Decreases health by 290 per tick`, Funeral Pyre of Kelador, 2026-10-26).
fn hp_per_tick() -> &'static regex::Regex {
    static RE: OnceLock<regex::Regex> = OnceLock::new();
    RE.get_or_init(|| {
        regex::Regex::new(
            r"(?i)^(increase|decrease)s? (current )?(hit ?points|hitpoints|hp|health)\b.*\bper tick\b",
        )
        .unwrap()
    })
}

/// The hold effects, anchored at the head of the wiki's effect sentence the same way the app's
/// effect classifier anchors its rules — so `Add Melee Proc: Stunning Strike` is not a stun.
fn cc_effect_head() -> &'static regex::Regex {
    static RE: OnceLock<regex::Regex> = OnceLock::new();
    RE.get_or_init(|| {
        regex::Regex::new(r"(?i)^(charm|mesmerize|root|fear|stun|blind|pacify|memory blur)\b")
            .unwrap()
    })
}

/// Counter bookkeeping (`Increase Curse Counter by 8`) states a cure requirement, never a mechanic.
fn counter_line() -> &'static regex::Regex {
    static RE: OnceLock<regex::Regex> = OnceLock::new();
    RE.get_or_init(|| regex::Regex::new(r"(?i)^increase [a-z]+ counter by\b").unwrap())
}

/// Place a spell in a duration-growth category. Most specific evidence first, and a row the wiki
/// never described falls to `Unstated` rather than to its nature — the two rates differ, so an
/// undescribed spell must not be assumed into the faster-growing one.
///
/// Crowd control takes the UNION of the effect heads and the name rosters: both readings round to
/// the same conservative rate here, so the union costs nothing and needs no ruling between them.
fn category_of(
    name: &str,
    spell_type: Option<&str>,
    nature: Nature,
    effects: &[String],
) -> DurationCategory {
    if spell_type == Some("Proc Buff") {
        return DurationCategory::ProcBuff;
    }
    if spell_type.is_some_and(|t| DOT_HOT_TYPES.contains(&t))
        || effects.iter().any(|e| hp_per_tick().is_match(e))
    {
        return DurationCategory::DotHot;
    }
    if effects.iter().any(|e| cc_effect_head().is_match(e))
        || eqlog::stems::cc_stems_test(name)
        || eqlog::stems::charm_stems_test(name)
    {
        return DurationCategory::CrowdControl;
    }
    if effects.iter().all(|e| counter_line().is_match(e)) {
        return DurationCategory::Unstated;
    }
    match nature {
        Nature::Detrimental => DurationCategory::Debuff,
        _ => DurationCategory::Buff,
    }
}

fn nature_of(spell_type: Option<&str>) -> Nature {
    let Some(t) = spell_type else {
        return Nature::Unknown;
    };
    if BENEFICIAL_TYPES.contains(&t) {
        Nature::Beneficial
    } else if DETRIMENTAL_TYPES.contains(&t) {
        Nature::Detrimental
    } else {
        Nature::Unknown
    }
}

/// One catalog row, reduced to what the fold reads. Anything absent is a field the buffs model
/// never asks about, and leaving it out is what makes that claim checkable.
#[derive(Debug, Clone)]
pub struct SpellRow {
    /// The DB's own spelling — the identity a resolved landing carries.
    pub name: String,
    pub duration_ms: Option<i64>,
    /// Read verbatim and only ever compared against `"Permanent"`. `duration_ms == None` is not the
    /// same question: hundreds of rows carry a null duration and are instant nukes, while the
    /// permanents state the word.
    pub duration_text: Option<String>,
    /// The level formula the duration text states, when it states one. `duration_ms` is its top.
    pub level_duration: Option<LevelDuration>,
    pub illusion: bool,
    pub nature: Nature,
    /// Which rate this spell's duration grows at per upgrade tier — see [`category_of`].
    pub category: DurationCategory,
    pub calms_target: bool,
    pub msg_cast_on_you: Option<String>,
    /// `castOnOtherSuffix(msgCastOnOther)`, precomputed — the only form the miner's verdict rule
    /// ever uses it in.
    pub msg_cast_on_other_suffix: Option<String>,
    pub msg_wears_off: Option<String>,
    /// Where the catalog's target lands it, for the Buffs overlay's missing-buff reminder.
    pub target: TargetFacts,
}

/// Where the catalog's target type lands a spell, as the missing-buff reminder reads it. Flattened
/// into the buffs snapshot's `BuffStat`, each sent only when true.
#[derive(Debug, Clone, Copy, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TargetFacts {
    /// The catalog's `Pet` / `Summoned Pet` target: the game lands it on your pet and nothing else
    /// (Burnout). The reminder looks for it on the pet, never on you.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub pet_only: bool,
    /// A group or area target ([`lands_on_group`]): one cast covers you, so the reminder judges it
    /// on you and never remembers where it was cast (owner, 2026-12-17).
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub lands_on_group: bool,
}

impl TargetFacts {
    fn of(target_type: Option<&str>) -> Self {
        let t = target_type.unwrap_or("").trim();
        TargetFacts {
            pet_only: t.eq_ignore_ascii_case("pet") || t.eq_ignore_ascii_case("summoned pet"),
            lands_on_group: lands_on_group(t),
        }
    }
}

/// A target type that covers more than one: a group (`Group`, `Group v1`, `Group v2`, `Party`) or an
/// area (`PB AE`, `Targeted AE`, `AE Bard`, `PBAOE`). `Group Member` and `Target Group Member or
/// Self` are one target.
pub fn lands_on_group(target_type: &str) -> bool {
    let t = target_type.trim().to_ascii_lowercase();
    matches!(t.as_str(), "group" | "group v1" | "group v2" | "party")
        || t.split_whitespace().any(|w| w == "ae" || w == "pbaoe")
}

/// The projected catalog. An empty one is exactly the TS's absent `db?`: every read answers
/// nothing, so the fold has one code path where the TS has an optional.
#[derive(Debug, Clone, Default)]
pub struct SpellFacts {
    by_key: HashMap<String, SpellRow>,
    /// Which spells print a line: the parser's own landing tables (`crate::landing_owners`).
    owners: LandingIndex,
}

/// A construction input, never fold state: a checkpoint writes `null` where state holds the catalog
/// and the restore reads it back off the fold being restored into (`crate::persist::Context`).
impl serde::Serialize for SpellFacts {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_unit()
    }
}

impl<'de> serde::Deserialize<'de> for SpellFacts {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        <()>::deserialize(d)?;
        Ok(crate::persist::context_facts())
    }
}

impl SpellFacts {
    /// Project `db.byKey` — the first row per canonical name, which is what `buildSpellDb` keeps.
    pub fn project(db: &SpellDb) -> Self {
        let mut by_key = HashMap::new();
        for s in db.by_key_values() {
            let nature = nature_of(s.spell_type.as_deref());
            by_key.insert(
                spell_canon_key(&s.name),
                SpellRow {
                    name: s.name.clone(),
                    duration_ms: s.duration_ms,
                    duration_text: s.duration_text.clone(),
                    level_duration: s
                        .duration_ms
                        .and_then(|_| parse_level_duration(s.duration_text.as_deref())),
                    illusion: s.illusion,
                    nature,
                    category: category_of(
                        &s.name,
                        s.spell_type.as_deref(),
                        nature,
                        s.effects.as_deref().unwrap_or(&[]),
                    ),
                    calms_target: s
                        .msg_cast_on_other
                        .as_deref()
                        .is_some_and(|m| CALM_LANDING_MESSAGES.contains(&m)),
                    msg_cast_on_you: s.msg_cast_on_you.clone(),
                    msg_cast_on_other_suffix: s
                        .msg_cast_on_other
                        .as_deref()
                        .and_then(cast_on_other_suffix),
                    msg_wears_off: s.msg_wears_off.clone(),
                    target: TargetFacts::of(s.target_type.as_deref()),
                },
            );
        }
        SpellFacts {
            by_key,
            owners: db.landing_index(),
        }
    }

    /// The spells the catalog says print `text` in `role` (`landing` or `wearsOff`), by family key;
    /// empty when it names none. See [`crate::landing_owners`].
    pub fn message_owners(&self, text: &str, role: &str) -> Vec<String> {
        self.owners.owners(text, role)
    }

    /// `db.byKey.get(key)`.
    pub fn get(&self, key: &str) -> Option<&SpellRow> {
        self.by_key.get(key)
    }

    pub fn is_empty(&self) -> bool {
        self.by_key.is_empty()
    }
}

/// `messageOverlay.ts messageMatchesOtherSuffix` — the same tail test `eqlog`'s matcher makes,
/// ported a second time because the miner asks it of a line the DB never matched. The two copies
/// are pinned to each other by the goldens.
pub fn message_matches_other_suffix(text: &str, suffix: &str) -> bool {
    let tail = if suffix.starts_with("'s") {
        suffix.to_string()
    } else {
        format!(" {suffix}")
    };
    text.ends_with(&tail) && text.len() > tail.len()
}

/// `buffsShapes.ts looksLandingMessage` — is an un-catalogued line plausibly a self spell-landing
/// flavor message the DB missed?
///
/// It must be about the caster (contain "you"/"your"), a short sentence ending in a period, with no
/// digits (damage and heal lines carry numbers), no chat/tell/`by`/`from` markers, and not a
/// casting-system or UI line. That excludes third-person mob-subject lines, which are combat spam
/// that would poison the overlay with coincidental burst pairings.
///
/// Deliberately permissive: the miner's unambiguous-anchor and repeat-count rules reject
/// coincidental pairings, so a false candidate never earns a verified verdict.
///
/// The length bounds count UTF-16 units rather than bytes, because `text.length` does.
pub fn looks_landing_message(text: &str) -> bool {
    let len = text.encode_utf16().count();
    if !(6..=90).contains(&len) {
        return false;
    }
    if !text.ends_with('.') {
        return false;
    }
    if text.bytes().any(|b| b.is_ascii_digit()) {
        return false;
    }
    if !you_word().is_match(text) {
        return false;
    }
    !has_non_landing_marker(text)
}

/// `/\byou\b|\byour\b/i`, spelled as the two alternatives it is over there: a factored
/// `(?:you|your)\b` would depend on the engine's alternation preference.
fn you_word() -> &'static regex::Regex {
    static RE: OnceLock<regex::Regex> = OnceLock::new();
    RE.get_or_init(|| regex::Regex::new(r"(?i)(?-u:\b)you(?-u:\b)|(?-u:\b)your(?-u:\b)").unwrap())
}

/// Casting-system and UI feedback lines that are self-directed in shape but never a spell-landing
/// emote. They recur across every spell, so a coincidental burst pairing could otherwise verify
/// them.
fn casting_system() -> &'static regex::Regex {
    static RE: OnceLock<regex::Regex> = OnceLock::new();
    RE.get_or_init(|| {
        regex::Regex::new(concat!(
            r"(?i)can't use that command|regain your concentration|change your invocation",
            r"|begin reciting|cannot see your target|Auto attack|mend your wounds",
            r"|shimmers briefly|feels alive with power|begins casting|begin singing|You must",
            r"|Insufficient|You do not|not ready yet|too far|out of range|You have entered",
            r"|received any tells|cannot reply|mostly successful|has been overwritten",
            r"|You forget |memoriz|You can(not| ?'?t)|Your target|Your spell|Your .* spell",
            r"|You have finished|Beginning to|You are (?:no longer|now)|not enough",
            r"|you cannot reply"
        ))
        .unwrap()
    })
}

/// `hasNonLandingMarker` — the chat, combat and system markers that disqualify an otherwise
/// landing-shaped line.
fn has_non_landing_marker(text: &str) -> bool {
    if text.contains("' told you") || text.contains(" tells ") || text.contains(" says") {
        return true;
    }
    if text.contains(" by ") || text.contains(" from ") {
        return true;
    }
    // Combat cast spam.
    if text.contains(" spell ") || text.contains("attention") {
        return true;
    }
    casting_system().is_match(text) || never_a_spell_message(text)
}

/// A line that is never a spell's landing or wear-off message, whatever cast it follows: game
/// system, UI and item lines, and a wear-off that names its own spell.
///
/// The miner's anchor rule (one distinct spell in the window) does not keep them out for a caster
/// who repeats one spell. Measured 2026-12-05 on a Ranger/Wizard/Magician's log, casting a nuke
/// every few seconds: six "Your faction standing with ... could not possibly get any ..." lines
/// read as Garrison's Mighty Mana Shock's landing, "contradicts wiki", 447 times each; an item's
/// focus line (`Your <item> flickers with a pale light.`, eqstr 1230) 22,660 times across 104
/// spells; and "Your Harmony of Nature VI spell has worn off of ..." verified as Conflagration's
/// wear-off. The item lines are the client's focus family (eqstr 1230-1238 and 12444) bar 422,
/// `begins to glow`, which real spells print ("Your hand begins to glow.").
pub fn never_a_spell_message(text: &str) -> bool {
    static RE: OnceLock<regex::Regex> = OnceLock::new();
    RE.get_or_init(|| {
        regex::Regex::new(concat!(
            r"^Your faction standing with ",
            r"|^Your .+ (?:flickers with a pale light|pulses with light as your vision sharpens",
            r"|feeds you with power|seems drained of power|feels alive with power|sparkles",
            r"|grows dim|begins to shine|shimmers briefly)\.$",
            r"|will is not sufficient to command ",
            r"|^You no longer have a target\.$",
            r"|magical skin absorbs the damage of ",
            r"|^You have scrounged up |^You fail to locate any food nearby\.$",
            r"|^You take a bite out of ",
            r"| is now available to you\.$",
            r"|^You are not currently assigned to an adventure\.$",
            r"|^You earned a refund of your instance charge\.$",
            r"|^You begin to change your stance\.$",
            r"|^You avoid the stunning blow\.$|, but (?:another stun|it) fails to take hold\.$",
            r"|^Your (?:pet's )?.+ spell has worn off(?: of .+)?\.$"
        ))
        .unwrap()
    })
    .is_match(text)
}

#[cfg(test)]
#[path = "spell_facts_tests.rs"]
mod tests;
