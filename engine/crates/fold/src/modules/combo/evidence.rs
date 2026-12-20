//! `src/main/modules/comboEvidence.ts` + `src/main/data/spellClasses.ts` — evidence intake.
//!
//! Pure: one event in, at most one `ClassObservation` out, plus the two committed tables it looks
//! classes up in. No state; the module shell owns the ring.
//!
//! The tables are not interchangeable, and that is the load-bearing rule here. `Frenzy`, `Smite`
//! and `Feign Death` are measured to be BOTH client skill names AND Template:Spellpage spell names
//! with different class sets (Feign Death: a MNK skill, a NEC/SHD spell). So a `skillUp` resolves
//! against classes.json `skills` and only that, and a `castBegin` resolves against spells.json
//! (then classes.json `abilities`) and only that. Unioning them would misattribute a whole family
//! of skill-ups.
//!
//! There is no clicky suppression, and its absence is deliberate. `Your <item> shimmers briefly.`
//! does NOT mean an item cast the next line's spell: every item measured that prints it is a FOCUS
//! item, worn, announcing itself when it modifies a spell YOU are casting. Reading it the other way
//! discarded 44% of the player's own casts in a whole-log sweep and left one class with zero
//! observations. A genuine stray item cast is rejected by the admission ranking in `score.rs`, not
//! by an intake rule, and `itemActivate` is simply not evidence about the player's classes.
//!
//! WHAT IS WITHHELD BY NAME INSTEAD (2026-12-06, owner: "illusion can be cast by MANY classes, and
//! there are ITEMS that can cast things"): a family is no class evidence when any item's catalog row
//! clicks it, when it is a zone port, an illusion, an invisibility or a levitation, or when four or
//! more classes share it ([`spell_class_index`], [`withhold_item_clicks`]). Not every cast: EQ
//! Legends prints no line when a loadout is swapped, so between two /who rows a class's own spells
//! are the only witness of a swap (the owner's Lifedraw and Vampiric Embrace on Warrior/Shadow
//! Knight/Monk); casts within 5 minutes of a /who row agree with it 99% of the time once these are
//! withheld (requirements/class-detection.md has the numbers).
//!
//! The spell → class table involves no scrape: `spells.json` already carries a `classes` field per
//! spell, straight from Template:Spellpage, so this is a pure parse of committed data. It is keyed
//! by `spellCanonKey` because casts print a Roman rank, and two spells canonicalizing to one key
//! UNION their class sets — union is the conservative direction, so a collision can only make an
//! inference less certain, never wrong.
//!
//! The rows are read through the same removals+corrections pipeline the parser's DB is built from,
//! so a spell EQ Legends does not have places nobody and a row the scrape misnamed is a row no cast
//! can reach. `eqlog::spelldb::load()` applies both in order, so this reads the finished
//! `db.spells` rather than re-running the chain.
//!
//! Measured coverage is a hard "say what the log cannot say" boundary: BER, MNK and WAR have
//! literally zero spells and ROG has nine, so three of sixteen classes are invisible to cast
//! evidence. Skill-ups, stances and poison coats are the only way to see them.

use super::{as_class_abbr, ClassAbbr};
use crate::event::{Event, Kind};
use eqlog::names::{spell_canon_key, spell_rank, strip_rank_tail};
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

/// Source weights (§ 4.2). `who` is zero on purpose: a `/who` row is not scored, it OVERRIDES.
///
/// The ordering encodes how much each family can lie — a poison coat is ROG by game design, a
/// stance or skill is class-gated by the client, an invocation is class-gated but several span a
/// dozen classes, and a cast is weakest of all (items cast, charmed pets cast, volume overwhelms
/// truth).
fn source_weight(source: &str) -> f64 {
    match source {
        "who" => 0.0,
        "poisonCoat" => 3.0,
        "stance" => 2.5,
        "skillUp" => 2.5,
        "invocation" => 1.5,
        _ => 1.0, // 'cast'
    }
}

/// One atomic piece of evidence, before it is folded into a slot.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ClassObservation {
    pub ts: i64,
    pub seq: i64,
    #[serde(with = "crate::persist::static_str")]
    pub source: crate::persist::Static,
    /// display key: `Frenzy`, `berserker`, `Mesmerization`.
    pub label: String,
    /// Classes consistent with this observation. Exactly one ⇒ exclusive ⇒ decisive.
    #[serde(with = "crate::persist::static_str_vec")]
    pub candidates: Vec<ClassAbbr>,
    /// Source weight, precomputed so scoring is a pure sum.
    pub weight: f64,
}

#[derive(Deserialize)]
struct ClassesJson {
    stances: HashMap<String, Vec<String>>,
    invocations: HashMap<String, Vec<String>>,
    skills: HashMap<String, Vec<String>>,
    /// Abilities that are NOT Template:Spellpage pages — `Lay on Hands`, `Holy Steed`, `Harm
    /// Touch` and some seventy more. They print an ordinary `You begin casting …` line, so without
    /// this table the strongest PAL signal in a real log resolves to nothing.
    abilities: HashMap<String, Vec<String>>,
}

// `gaps_keys`' copy of the text: one in the binary.
use crate::modules::gaps_keys::CLASSES_JSON;

struct Tables {
    stances: HashMap<String, Vec<ClassAbbr>>,
    invocations: HashMap<String, Vec<ClassAbbr>>,
    skills: HashMap<String, Vec<ClassAbbr>>,
    /// Keyed by `spellCanonKey`, because casts carry a Roman rank the table does not.
    abilities: HashMap<String, Vec<ClassAbbr>>,
    /// Data availability, not health: classes.json ships as an empty stub before the scrape runs,
    /// and an empty stance table would silently turn every inference into an unknown slot.
    ready: bool,
}

/// `classes.json` list → the closed `ClassAbbr` set. An unknown code is dropped, never coerced.
fn abbrs(list: &[String]) -> Vec<ClassAbbr> {
    list.iter().filter_map(|s| as_class_abbr(s)).collect()
}

fn tables() -> &'static Tables {
    static T: OnceLock<Tables> = OnceLock::new();
    T.get_or_init(|| {
        let raw: ClassesJson =
            serde_json::from_str(CLASSES_JSON).expect("classes.json is not readable");
        let conv = |m: &HashMap<String, Vec<String>>| -> HashMap<String, Vec<ClassAbbr>> {
            m.iter().map(|(k, v)| (k.clone(), abbrs(v))).collect()
        };
        Tables {
            ready: !raw.stances.is_empty(),
            stances: conv(&raw.stances),
            invocations: conv(&raw.invocations),
            skills: conv(&raw.skills),
            abilities: raw
                .abilities
                .iter()
                .map(|(k, v)| (spell_canon_key(k), abbrs(v)))
                .collect(),
        }
    })
}

/// `TABLES_READY` — see `Tables::ready`.
pub fn tables_ready() -> bool {
    tables().ready
}

/// The classes classes.json `skills` says hold `skill`, or empty for a skill it does not list (and
/// for every skill while the table is the empty stub). Empty means "not known", never "nobody".
pub fn skill_classes(skill: &str) -> &'static [ClassAbbr] {
    tables().skills.get(skill).map_or(&[], Vec::as_slice)
}

/// `parseSpellClassString` — one `classes` field → the classes it names, deduped and sorted. The
/// bullet grammar and the wiki-name table are [`crate::jsfn`]'s, shared with the resist catalog.
pub fn parse_spell_class_string(classes: Option<&str>) -> Vec<ClassAbbr> {
    crate::jsfn::parse_spell_class_string(classes)
}

/// `spellClasses.ts INDEX` — canon key → the classes that can cast it, built once from the DB the
/// parser already loaded, with removals and corrections applied.
pub type SpellClassIndex = HashMap<String, Vec<ClassAbbr>>;

/// A spell that moves its caster to another zone: its one effect is `Teleport group to <x,y,z> in
/// <zone>` (the Druid rings and circles, the Wizard gates and portals, Alter Plane).
///
/// Such a cast says nothing about the loadout in force: on EQ Legends a port any of the
/// character's loadouts learned is cast from the Rituals tab on every loadout (owner, 2026-12-04,
/// K1 in requirements/map-improvements.md), and the Port Ring casts them too. Measured 2026-12-05:
/// a Warrior/Monk/Shaman log casts North Ro Gate, Toxxulia Gate, North Karana Portal, Ring of South
/// Ro and seven more ports; a Ranger/Wizard/Magician log casts Ring of Lavastorm right after "You
/// must be in a resting state to use the Port Ring." and twelve Druid circles, and those casts
/// alone opened a Wizard/Magician/Druid loadout an hour after a /who said Ranger/Wizard/Magician.
/// Alter Plane goes with them, since a withheld observation can only leave a slot less certain.
fn is_zone_port(spell: &eqlog::spelldb::SpellEntry) -> bool {
    match spell.effects.as_deref() {
        Some([only]) => only.starts_with("Teleport group to ") && !only.ends_with(" in same zone"),
        _ => false,
    }
}

/// An illusion, an invisibility or a levitation: the catalog's `illusion` flag or an `Illusion:`
/// name, an effect that IS invisibility (`Invisibility`, `Improved Invisibility versus Undead`; not
/// `See Invisible`), or one that is `Levitate`.
///
/// Owner, 2026-12-06: "illusion can be cast by MANY classes, and there are ITEMS that can cast
/// things. So we should not assume someone is a specific class based on the spells cast." These are
/// cast from the Rituals tab on any loadout, like the ports. Measured on both players' histories
/// (casts within 5 minutes of a /who row): Illusion: Dark Elf disagreed with the /who on 7 of 21
/// of the owner's casts and 2 of 12 of Malkil's; one of Malkil's stretches read Magician/Enchanter
/// from Illusion: Dark Elf and Invisibility Versus Undead where the /who rows say Wizard/Magician.
fn is_utility_spell(spell: &eqlog::spelldb::SpellEntry) -> bool {
    let effects = spell.effects.as_deref().unwrap_or(&[]);
    spell.illusion
        || spell.name.starts_with("Illusion:")
        || spell.spell_type.as_deref() == Some("Invisibility")
        || effects.iter().any(|e| {
            e.starts_with("Invisibility")
                || e.starts_with("Improved Invisibility")
                || e.starts_with("Levitate")
        })
}

/// How many classes a spell may share and still be class evidence: one that four or more classes
/// cast says little about which three are in force (owner, 2026-12-06, "spells many classes
/// share"). Measured: no such cast is ever exclusive, and 0 to 1 of the ~1,100 judged against a
/// nearby /who row disagreed with it, so withholding them costs the inference nothing it decides by.
const SHARED_BY_MANY: usize = 4;

/// Built once from the DB the parser already loaded. A family withheld from class evidence keeps an
/// EMPTY entry, which [`cast_candidates`] reads as "no classes" before it would ever fall back to
/// the ability table: a zone port, an illusion, an invisibility or a levitation in it (any row), or
/// a family four or more classes share. [`withhold_item_clicks`] adds the spells an item clicks.
pub fn spell_class_index(db: &eqlog::spelldb::SpellDb) -> SpellClassIndex {
    let mut index: HashMap<String, HashSet<ClassAbbr>> = HashMap::new();
    let mut withheld: HashSet<String> = HashSet::new();
    for spell in &db.spells {
        let key = spell_canon_key(&spell.name);
        if is_zone_port(spell) || is_utility_spell(spell) {
            withheld.insert(key);
            continue;
        }
        let classes = parse_spell_class_string(spell.classes.as_deref());
        if classes.is_empty() {
            continue;
        }
        let set = index.entry(key).or_default();
        for abbr in classes {
            set.insert(abbr);
        }
    }
    withheld.extend(
        index
            .iter()
            .filter(|(_, set)| set.len() >= SHARED_BY_MANY)
            .map(|(k, _)| k.clone()),
    );
    // `classesForSpell` sorts on the way out, so the stored form is sorted once instead.
    let mut out: SpellClassIndex = index
        .into_iter()
        .filter(|(k, _)| !withheld.contains(k))
        .map(|(k, v)| {
            let mut out: Vec<ClassAbbr> = v.into_iter().collect();
            out.sort_unstable();
            (k, out)
        })
        .collect();
    out.extend(withheld.into_iter().map(|k| (k, Vec::new())));
    out
}

/// Withhold every spell an item clicks (the item catalog's `click` effects; `engined`'s foldsink and
/// the parity runner hand them over from the knowledge corpus). A click prints `You begin casting
/// <S>.` like a spell (Malkil's `Spirit Tap` off a Charge Clicky, `Shrink`, `Pillage Enchantment`),
/// so such a cast proves no class. A proc or a worn effect prints no cast line and is not withheld.
pub fn withhold_item_clicks<S: AsRef<str>>(
    index: &mut SpellClassIndex,
    spells: impl IntoIterator<Item = S>,
) {
    for spell in spells {
        index.insert(spell_canon_key(spell.as_ref()), Vec::new());
    }
}

/// AA names a class spell also has, folded, with the highest numeral the AA's own cast prints (its rank
/// count; 0 for a passive AA, never cast). The app's `src/shared/aaSpellNames.ts` `AA_SPELL_CAST_TOPS`,
/// which `tests/aaList.test.mts` holds this copy to. `You begin casting Rampage II.` is the Warrior and
/// Berserker AA at rank 2 as often as the Enchanter spell at tier 2, and Rampage's only spell class is
/// Enchanter, so read as the spell every AA use was an Enchanter-only label (2026-12-05). Rampage has 4
/// ranks since the Kunark patch (the owner's AA window, 2026-12-08); the Cleric's Divine Aura 4 (the wiki, 2026-12-14).
const AA_SPELL_CAST_TOPS: [(&str, i64); 3] = [("divine aura", 4), ("rampage", 4), ("stoicism", 0)];

/// Whether this cast may be an AA's own (a shared name, a numeral within the AA's count): then it says
/// nothing about class. A bare cast (the spell's tier 1) or a numeral past the count is the spell.
fn aa_may_have_cast(spell: &str) -> bool {
    let rank = spell_rank(spell);
    let key = spell_canon_key(spell);
    rank >= 1
        && AA_SPELL_CAST_TOPS
            .iter()
            .any(|(name, top)| *name == key && rank <= *top)
}

/// The classes that can cast `spell`. spells.json first — it is the authority on anything with a
/// spell page — then the ability table. Never a union: where the two disagree, the spell page wins.
/// An empty entry is a withheld family ([`spell_class_index`]) and answers no classes.
fn cast_candidates(index: &SpellClassIndex, spell: &str) -> Vec<ClassAbbr> {
    let key = spell_canon_key(spell);
    if let Some(from_db) = index.get(&key) {
        return from_db.clone();
    }
    tables().abilities.get(&key).cloned().unwrap_or_default()
}

/// One observation, or `None` when the event says nothing about class.
fn make(
    ev: &Event,
    source: &'static str,
    label: String,
    candidates: Vec<ClassAbbr>,
) -> Option<ClassObservation> {
    if candidates.is_empty() {
        return None;
    }
    // `[...new Set(candidates)].sort()` — dedupe in first-seen order, then sort.
    let mut deduped: Vec<ClassAbbr> = Vec::with_capacity(candidates.len());
    for c in candidates {
        if !deduped.contains(&c) {
            deduped.push(c);
        }
    }
    deduped.sort_unstable();
    Some(ClassObservation {
        ts: ev.ts(),
        seq: ev.seq(),
        source,
        label,
        candidates: deduped,
        weight: source_weight(source),
    })
}

/// `ev.classes.filter(isClassAbbr)` — the `/who` row's own three-letter codes.
pub fn who_classes(ev: &Event) -> Vec<ClassAbbr> {
    ev.arr_str("classes")
        .into_iter()
        .filter_map(|s| as_class_abbr(s))
        .collect()
}

/// Turn one event into class evidence. Context-free — every input it needs is on the event, which
/// is what keeps it pure.
pub fn class_observation(index: &SpellClassIndex, ev: &Event) -> Option<ClassObservation> {
    match ev.kind_of() {
        Kind::SelfWho => make(ev, "who", "who".to_string(), who_classes(ev)),
        Kind::StanceChange => {
            let stance = ev.str("stance").unwrap_or_default().to_string();
            let cands = tables().stances.get(&stance).cloned().unwrap_or_default();
            make(ev, "stance", stance, cands)
        }
        Kind::InvocationChange => {
            let inv = ev.str("invocation").unwrap_or_default().to_string();
            let cands = tables().invocations.get(&inv).cloned().unwrap_or_default();
            make(ev, "invocation", inv, cands)
        }
        Kind::SkillUp => {
            // `skills` only — see the header. An unlisted skill (every `Specialize <school>`, which
            // the wiki carries as one "Specialization" row) yields nothing rather than a guess.
            let skill = ev.str("skill").unwrap_or_default().to_string();
            let cands = tables().skills.get(&skill).cloned().unwrap_or_default();
            make(ev, "skillUp", skill, cands)
        }
        Kind::PoisonCoat => {
            // Only rogue poison disciplines exist on Legends (eqlwiki Disciplines). Somebody else's
            // blades — the third-person shapes — say nothing about this character.
            if ev.str("who") != Some("you") {
                return None;
            }
            make(
                ev,
                "poisonCoat",
                ev.str("poison").unwrap_or_default().to_string(),
                vec!["ROG"],
            )
        }
        Kind::CastBegin => {
            let spell = ev.str("spell").unwrap_or_default();
            if aa_may_have_cast(spell) {
                return None;
            }
            // The display label strips the Roman rank and trims; `spellCanonKey` does the same and
            // lowercases, which is why the two are separate calls.
            let label = eqlog::jsstr::js_trim(&strip_rank_tail(spell)).to_string();
            let cands = cast_candidates(index, spell);
            make(ev, "cast", label, cands)
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cast(spell: &str) -> Event<'static> {
        Event::from_json(&format!(
            r#"{{"kind":"castBegin","seq":1,"ts":1000,"raw":"c","spell":"{spell}"}}"#
        ))
        .expect("event")
    }

    fn index() -> SpellClassIndex {
        [
            ("rampage", vec!["ENC"]),
            ("divine aura", vec!["CLR", "PAL"]),
            ("stoicism", vec!["SHM"]),
            ("alacrity", vec!["ENC"]),
        ]
        .into_iter()
        .map(|(k, v)| {
            (
                k.to_string(),
                v.into_iter().filter_map(as_class_abbr).collect(),
            )
        })
        .collect()
    }

    fn classes(spell: &str) -> Option<Vec<ClassAbbr>> {
        class_observation(&index(), &cast(spell)).map(|o| o.candidates)
    }

    #[test]
    fn an_aa_cast_a_spell_shares_the_name_of_is_no_class_evidence() {
        // The Warrior and Berserker AA (4 ranks) and the Cleric AA (4 ranks): not the spells' classes.
        assert_eq!(classes("Rampage I"), None);
        assert_eq!(classes("Rampage II"), None);
        assert_eq!(classes("Rampage IV"), None);
        assert_eq!(classes("Divine Aura I"), None);
        // A bare cast is the spell's tier 1; a numeral past the AA's count is the spell's tier.
        let enc = as_class_abbr("ENC").into_iter().collect::<Vec<_>>();
        assert_eq!(classes("Rampage"), Some(enc.clone()));
        assert_eq!(classes("Rampage V"), Some(enc.clone()));
        assert_eq!(classes("Divine Aura IV"), None);
        assert_eq!(classes("Divine Aura V").map(|c| c.len()), Some(2));
        // Stoicism's AA is passive: every cast is the Shaman spell.
        assert_eq!(classes("Stoicism IV").map(|c| c.len()), Some(1));
        assert_eq!(classes("Stoicism I").map(|c| c.len()), Some(1));
        // A name no AA shares is untouched.
        assert_eq!(classes("Alacrity II"), Some(enc));
    }

    #[test]
    fn a_zone_port_the_port_ring_casts_is_no_class_evidence() {
        let index = spell_class_index(&eqlog::spelldb::shared());
        let of = |spell: &str| class_observation(&index, &cast(spell)).map(|o| o.candidates);
        // The Druid ring and circle and the Wizard gate and portal every character can cast.
        assert_eq!(of("Ring of Lavastorm"), None);
        assert_eq!(of("Circle of West Commons"), None);
        assert_eq!(of("North Ro Gate"), None);
        assert_eq!(of("Toxxulia Portal"), None);
        // An in-zone evacuate is not a zone port; a nuke is still its class. (The bind gate is no
        // port either, but seven classes cast it: the many-class rule withholds it, next test.)
        assert!(of("Lesser Evacuate").is_some());
        let wiz = as_class_abbr("WIZ").into_iter().collect::<Vec<_>>();
        assert_eq!(of("Garrison's Mighty Mana Shock X"), Some(wiz));
    }

    /// Owner, 2026-12-06: illusions and many-class spells are cast on any loadout, and items cast.
    #[test]
    fn an_illusion_invisibility_levitation_or_many_class_spell_is_no_class_evidence() {
        let index = spell_class_index(&eqlog::spelldb::shared());
        let of = |spell: &str| class_observation(&index, &cast(spell)).map(|o| o.candidates);
        for spell in [
            "Illusion: Dark Elf",
            "Invisibility Versus Undead",
            "Invisibility",
            "Levitate",
            // Gate is seven classes' spell, Minor Healing six.
            "Gate",
            "Minor Healing",
        ] {
            assert_eq!(of(spell), None, "{spell}");
        }
        // A class's own spells still count: two classes, one, and an upgraded name (`Burnout III X`).
        assert_eq!(of("Lifedraw").map(|c| c.len()), Some(2));
        assert_eq!(of("Burnout III X").map(|c| c.len()), Some(1));
    }

    #[test]
    fn a_spell_an_item_clicks_is_no_class_evidence_and_no_ability_answers_for_it() {
        let mut index = spell_class_index(&eqlog::spelldb::shared());
        let of = |index: &SpellClassIndex, spell: &str| {
            class_observation(index, &cast(spell)).map(|o| o.candidates)
        };
        assert!(of(&index, "Spirit Tap").is_some());
        assert!(
            of(&index, "Lay on Hands").is_some(),
            "an ability-table name"
        );
        withhold_item_clicks(&mut index, ["Spirit Tap", "Lay on Hands"]);
        assert_eq!(of(&index, "Spirit Tap"), None);
        assert_eq!(of(&index, "Spirit Tap IV"), None, "any upgrade of it");
        assert_eq!(
            of(&index, "Lay on Hands"),
            None,
            "withheld before the ability table"
        );
        assert!(
            of(&index, "Lifedraw").is_some(),
            "a proc prints no cast line, so it still counts"
        );
    }
}
