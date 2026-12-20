//! Name normalization: the canonical `You` fold, identity keys, and spell canon keys.
//!
//! The app's `spellCanonKey` memo table is deliberately not ported — it is behaviour-identical
//! either way, and here it would be a global outliving a parse.

use crate::jsstr::js_trim;
use regex::Regex;
use std::borrow::Cow;
use std::sync::OnceLock;

/// 'you'/'yourself'/'your' fold to the canonical `You`; everything else is trimmed.
///
/// Borrowed, and the fold is the ASCII one, which is exact: `to_lowercase` reaches `you`,
/// `yourself` or `your` from their ASCII spellings alone, because the one non-ASCII character
/// that lowercases into ASCII (the Kelvin sign) becomes `k`. Every damage, miss and heal line
/// asked this twice, and each answer was an allocation thrown away after one write.
pub fn norm(name: &str) -> Cow<'_, str> {
    let n = js_trim(name);
    if n.eq_ignore_ascii_case("you")
        || n.eq_ignore_ascii_case("yourself")
        || n.eq_ignore_ascii_case("your")
    {
        return Cow::Borrowed("You");
    }
    Cow::Borrowed(n)
}

/// The lowercased identity key. Unicode default case conversion, not ASCII-only.
///
/// The owned spelling, for call sites that retain the key. A site that only compares or looks up
/// should reach for [`id_key_ref`]; this is that function plus the copy.
pub fn id_key(name: &str) -> String {
    id_key_ref(name).into_owned()
}

/// The character in EQ's possessive warder name. NPC names containing "warder" don't qualify.
pub fn warder_owner(name: &str) -> Option<&str> {
    let (owner, suffix) = name.trim().rsplit_once(['\'', '`', '’'])?;
    (suffix.eq_ignore_ascii_case("s warder")
        && !owner.is_empty()
        && owner.bytes().all(|c| c.is_ascii_alphabetic()))
    .then_some(owner)
}

#[test]
fn warder_names_require_a_single_character_and_the_full_possessive_suffix() {
    for name in ["Bullets's warder", "Bullets`s Warder", " Bullets’s WARDER "] {
        assert_eq!(warder_owner(name), Some("Bullets"));
    }
    for name in [
        "a warder",
        "a guard's warder",
        "Bullets's warder (2)",
        "'s warder",
    ] {
        assert_eq!(warder_owner(name), None);
    }
}

/// The identity key, borrowed where the name is already its own key. The fold asks this several
/// times per damage line and throws almost every answer away after one comparison, so the
/// allocation was the whole cost.
///
/// The fast path is exact rather than approximate: `to_lowercase` is Unicode default case
/// conversion, whose only non-per-character rule is the Greek final sigma, so for a string that is
/// all ASCII with no `A`–`Z` lowercasing is the identity and the trimmed slice is the key.
/// Everything else falls through to the same `to_lowercase` the owned spelling runs.
///
/// The `you`/`yourself`/`your` fold answers with a `'static` slice, so it allocates nothing either.
pub fn id_key_ref(name: &str) -> std::borrow::Cow<'_, str> {
    use std::borrow::Cow;
    let n = js_trim(name);
    if n.bytes().all(|b| b.is_ascii() && !b.is_ascii_uppercase()) {
        // Already lowercase, so `to_lowercase` would have handed back these same bytes.
        return match n {
            "yourself" | "your" => Cow::Borrowed("you"),
            _ => Cow::Borrowed(n),
        };
    }
    let l = n.to_lowercase();
    if l == "you" || l == "yourself" || l == "your" {
        return Cow::Borrowed("you");
    }
    Cow::Owned(l)
}

/// The rank numerals EQ Legends prints, I to XI; index + 1 is the rank. The one table on this side,
/// the twin of `src/shared/spellKey.ts RANK_NUMERALS` (`tests/fixtures/spell-key-parity.json` holds
/// the two keys equal). XI since 2026-12-07: Rulers of Kunark adds rank 11 (the 2026-12-08 notes),
/// and XI is the plain Roman numeral after X; no other spelling is assumed.
pub const RANK_NUMERALS: [&str; 11] = [
    "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI",
];

/// A trailing, word-bounded I–XI at the end of a name, any case; group 1 is the numeral.
///
/// The one rank tail since 2026-11-30. It used to come in two copies, a case-sensitive one for
/// [`spell_canon_key`] and a case-insensitive one for the spell DB's key; no name in the catalog or
/// the client's spell file ends in a lowercase numeral word, so merging them moved no real key, and
/// the insensitive one gives `key(lowercase(x)) == key(x)`.
pub fn rank_tail() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(&format!("(?i) ({})$", RANK_NUMERALS.join("|"))).unwrap())
}

/// The ordinal of one numeral (`iv` or `IV` -> 4), or 0 for anything not on the I–XI ladder.
pub fn rank_of_numeral(numeral: &str) -> i64 {
    let upper = js_trim(numeral).to_ascii_uppercase();
    RANK_NUMERALS
        .iter()
        .position(|n| *n == upper)
        .map_or(0, |i| i as i64 + 1)
}

/// Every trailing rank word, for the key (2026-12-06): see [`spell_canon_key`].
fn rank_tails() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(&format!("(?i)(?: (?:{}))+$", RANK_NUMERALS.join("|"))).unwrap())
}

/// THE ONE SPELL KEY (2026-11-30): trim, strip the trailing Roman rank words (any case), trim, drop
/// the three apostrophe marks (`` ` ``, `'`, U+2019), lowercase. Inner whitespace is kept as it is.
///
/// The app's `spellCanonKey` (`src/shared/spellKey.ts`), exactly; both are checked against
/// `tests/fixtures/spell-key-parity.json`. Until 2026-11-30 this kept apostrophes, so 191 catalog
/// names keyed differently on the two sides (`O`Keil's Radiation`: here `o`keil's radiation`, there
/// `okeils radiation`). A key persisted by an older engine re-folds to the new one through this same
/// function, which is how the resist ledger is read back (`resist::ledger::ResistBucket::seed_row`).
///
/// EVERY trailing rank word since 2026-12-06, not one: a spell whose own name ends in a numeral
/// prints a second when upgraded (`Burnout III X`, `Yaulp II I`, the owner's and Malkil's logs) while
/// its fade, block and memorize lines print the name alone (`Your Burnout III spell has worn off.`),
/// so cutting one left the cast at `burnout iii` and the fade at `burnout`. This is the FAMILY key
/// (`Burnout`, `Burnout III`, `Burnout III X` share it); which spell and upgrade a cast names is
/// [`spell_upgrade`]'s answer. No name with fewer than two rank words keys differently.
pub fn spell_canon_key(spell: &str) -> String {
    let stripped = rank_tails().replace(js_trim(spell), "");
    fold_name(&stripped)
}

/// A name folded the way the key folds it, nothing cut: trimmed, apostrophe marks dropped, lowercase.
fn fold_name(name: &str) -> String {
    js_trim(name)
        .replace(['`', '\'', '\u{2019}'], "")
        .to_lowercase()
}

/// `src/shared/spellNumeralNames.json`, the app's list of spells whose own name ends in a numeral
/// (`scripts/gen-spell-numeral-names.mts`): the catalog's `Burnout III`, `Rune I`, `Clarity II` and
/// the spells activated AAs cast (`Cannibalization I`). One file, read by both languages.
const NUMERAL_NAMES_JSON: &str = include_str!("../../../../src/shared/spellNumeralNames.json");

fn numeral_names() -> &'static std::collections::HashSet<String> {
    static SET: OnceLock<std::collections::HashSet<String>> = OnceLock::new();
    SET.get_or_init(|| {
        let v: serde_json::Value =
            serde_json::from_str(NUMERAL_NAMES_JSON).expect("spellNumeralNames.json parses");
        v["names"]
            .as_array()
            .expect("names")
            .iter()
            .filter_map(|n| n.as_str().map(str::to_string))
            .collect()
    })
}

/// Whether a spell's own name ends in a numeral (`Burnout III`, `Cannibalization I`), any spelling.
pub fn name_owns_numeral(name: &str) -> bool {
    numeral_names().contains(&fold_name(name))
}

/// One spell as a cast or merge line names it. The app's `SpellUpgrade` (`src/shared/spellKey.ts`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SpellUpgrade {
    /// The spell's own name as the line spelled it, its own numeral kept (`Burnout III`, `Yaulp`).
    pub spell: String,
    /// `spell` folded, nothing cut (`burnout iii`): the observed-ranks row key.
    pub key: String,
    /// The upgrade numeral, 1 to 10; 0 for a spell never upgraded or a name that cannot say.
    pub rank: i64,
}

fn upgrade_of(spell: &str, rank: i64) -> SpellUpgrade {
    SpellUpgrade {
        spell: spell.to_string(),
        key: fold_name(spell),
        rank,
    }
}

/// The name before its last rank word and that word's rank, or `None` without one.
fn split_last_rank(name: &str) -> Option<(&str, i64)> {
    let c = rank_tail().captures(name)?;
    let at = c.get(0).expect("whole match").start();
    Some((js_trim(&name[..at]), rank_of_numeral(&c[1])))
}

/// WHICH SPELL A CAST NAMES, AND AT WHICH UPGRADE (2026-12-06): the app's `spellUpgrade`, which
/// carries the log lines. Two numerals: the spell before the last, at the last (`Burnout III X`).
/// One numeral: the spell named whole when that name owns its numeral (`Burnout III`,
/// `Cannibalization I`), else the name before it at that upgrade (`Cannibalize V`). The one-numeral
/// case is ambiguous where both readings name a spell (`Yaulp II` is Yaulp II, or Yaulp at II); the
/// catalog's own spell wins and no upgrade is claimed. A merge line has no doubt:
/// [`spell_upgrade_merged`].
pub fn spell_upgrade(name: &str) -> SpellUpgrade {
    let trimmed = js_trim(name);
    let Some((base, rank)) = split_last_rank(trimmed) else {
        return upgrade_of(trimmed, 0);
    };
    if name_owns_numeral(base) {
        return upgrade_of(base, rank);
    }
    if name_owns_numeral(trimmed) {
        return upgrade_of(trimmed, 0);
    }
    upgrade_of(base, rank)
}

/// The same for a MERGE line: a merge always upgrades, so its last numeral is the upgrade whatever
/// the name before it owns (`create a new item: Yaulp II` is Yaulp at II). The app's
/// `spellUpgradeMerged`.
pub fn spell_upgrade_merged(name: &str) -> SpellUpgrade {
    let trimmed = js_trim(name);
    match split_last_rank(trimmed) {
        Some((base, rank)) => upgrade_of(base, rank),
        None => upgrade_of(trimmed, 0),
    }
}

/// The rank strip on its own, without the lowercasing [`spell_canon_key`] adds: the display path
/// needs the same "a trailing Roman numeral" semantic without the fold. `js_trim` is deliberately
/// not applied — the callers trim differently, so each keeps its own trimming.
pub fn strip_rank_tail(name: &str) -> std::borrow::Cow<'_, str> {
    rank_tail().replace(name, "")
}

/// The rank the key throws away: `Scorching Arrow IV` -> 4, a name with no numeral -> 0.
///
/// A second function rather than a change to [`spell_canon_key`], because every consumer of the
/// canonical key depends on a rank-IV and a rank-0 cast being one spell and only the resist model
/// needs to know they carry different resist adjusts. The same tail the key strips.
pub fn spell_rank(spell: &str) -> i64 {
    rank_tail()
        .captures(js_trim(spell))
        .map_or(0, |c| rank_of_numeral(&c[1]))
}

/// Drop a possessive `'s` tail (three apostrophe variants), trim, and answer `None` for what is
/// left of nothing.
pub fn clean_mob(s: Option<&str>) -> Option<String> {
    let s = s?;
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| Regex::new(r"(?i)['`\u{2019}]s$").unwrap());
    let cut = re.replace(s, "");
    let out = js_trim(&cut);
    if out.is_empty() {
        None
    } else {
        Some(out.to_string())
    }
}

/// The leading article, the mob-name marker EQ prints, sentence-initial or not. JS's `\s`
/// ([`crate::jsstr::JS_S`]), not Rust's; the two differ.
pub fn mob_article_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(&format!(r"(?i)^(?:a|an|the){}", crate::jsstr::JS_S)).unwrap())
}

/// EQ gives players a single capitalized word with no space, and mobs an article plus a noun
/// phrase. The log capitalizes a sentence-initial article (`A fire giant warrior begins singing …`),
/// so the word count discriminates and capitalization does not.
///
/// The article test is stated separately from the single-word test even though `a ` could never
/// satisfy it, because the article is the mob marker and a reader looking for it should find it.
/// The word is a letter, then letters/apostrophes/backticks: EQ names carry backticks and
/// apostrophes (``T`Kail``, `N'Kari`) and never spaces, digits or other punctuation. Anchored at
/// both ends, so any multi-word phrase is refused outright.
///
/// The one definition: the pet-leader parse, the ally/others folds, the resist target verdict and
/// the con card all ask this same question.
pub fn is_player_shaped_name(name: &str) -> bool {
    static WORD: OnceLock<Regex> = OnceLock::new();
    let n = js_trim(name);
    if n.is_empty() {
        return false;
    }
    if mob_article_re().is_match(n) {
        return false;
    }
    let word = WORD.get_or_init(|| Regex::new(r"^[A-Z][A-Za-z`']*$").unwrap());
    word.is_match(n)
}

/// The last word of a pet the game names after its owner, `<Owner>`s <word>` (a backtick for the
/// apostrophe, as the log prints it). `warder` is the beastlord's; 33,214 lines in the owner's logs
/// (Aug 12 to Dec 13) were one group mate's warder alone.
const OWNER_NAMED_PET_WORDS: [&str; 4] = ["warder", "pet", "ward", "familiar"];

/// The owner a pet's own name states: `Brindle`s warder` is Brindle's (EQLogParser
/// `DamageLineParser.CheckOwner`). `None` unless the name is exactly a player-shaped owner, the
/// backtick possessive and one of [`OWNER_NAMED_PET_WORDS`].
pub fn owner_named_by_pet(name: &str) -> Option<&str> {
    let (owner, word) = js_trim(name).split_once("`s ")?;
    let pet_word = OWNER_NAMED_PET_WORDS
        .iter()
        .any(|w| w.eq_ignore_ascii_case(word));
    (pet_word && is_player_shaped_name(owner)).then_some(owner)
}

/// The four parts the game builds a summoned pet's name from, in order. The second and third may
/// be empty. 7 x 9 x 5 x 4 combinations, 1,204 different names (`ar` and `ob` can come from
/// either middle part).
const PET_NAME_FIRST: &[u8] = b"gjklvxz";
const PET_NAME_SECOND: &[&str] = &["", "ab", "ar", "as", "eb", "en", "ib", "ob", "on"];
const PET_NAME_THIRD: &[&str] = &["", "an", "ar", "ek", "ob"];
const PET_NAME_LAST: &[&str] = &["ab", "er", "n", "tik"];

/// Is this a name the game gives a SUMMONED pet (`Xabantik`, `Gebarn`, `Xekn`)?
///
/// The game draws those names from the fixed table above, so the same few names come round again
/// and again, for your pets and for everyone else's. Measured on the owner's logs, 2026-11-20:
/// all 57 different names that ever said `My leader is ...` are in the table, and none of the
/// names that spoke in a channel or joined a group is.
///
/// It is evidence, not proof: a player may pick `Karn` or `Garn`, which the table also holds. So a
/// caller uses it to refuse a GUESS (a name admitted to the group because a buff landed on it),
/// never to overrule a statement the log made outright (a join line, a `/who` line, a leader
/// line). A charmed pet keeps its mob name and is not asked about here.
///
/// Case is ignored, so a display name and an identity key give the same answer.
pub fn is_summoned_pet_name(name: &str) -> bool {
    let n = js_trim(name);
    let bytes = n.as_bytes();
    // The longest name is 1 + 2 + 2 + 3 letters.
    if bytes.len() < 2 || bytes.len() > 8 || !n.is_ascii() {
        return false;
    }
    if !PET_NAME_FIRST.contains(&bytes[0].to_ascii_lowercase()) {
        return false;
    }
    let rest = n[1..].to_ascii_lowercase();
    PET_NAME_SECOND.iter().any(|second| {
        rest.strip_prefix(second).is_some_and(|after| {
            PET_NAME_THIRD.iter().any(|third| {
                after
                    .strip_prefix(third)
                    .is_some_and(|last| PET_NAME_LAST.contains(&last))
            })
        })
    })
}

#[cfg(test)]
mod pet_name_tests {
    use super::is_summoned_pet_name;

    #[test]
    fn the_pets_the_owner_reported_are_all_pet_names() {
        // The four that were listed as group members on 2026-11-19, and Malkil's pet.
        for name in ["Jasekab", "Gebarn", "Genober", "Xekn", "Xabantik"] {
            assert!(is_summoned_pet_name(name), "{name}");
        }
    }

    #[test]
    fn the_shortest_and_the_longest_names_fit() {
        assert!(is_summoned_pet_name("Zn"));
        assert!(is_summoned_pet_name("Xabantik"));
        assert!(is_summoned_pet_name("Gonobtik"));
    }

    #[test]
    fn a_key_and_a_display_name_agree() {
        assert!(is_summoned_pet_name("xabantik"));
        assert!(is_summoned_pet_name(" Xabantik "));
    }

    #[test]
    fn players_and_mobs_are_not_pet_names() {
        for name in [
            "Malkil",
            "Drywrought",
            "Primitive",
            "Scooba",
            "T`Kail",
            "a gnoll",
            "Gabe",
            "Xabanti",
            "Xabantiks",
            "Babantik",
            "",
        ] {
            assert!(!is_summoned_pet_name(name), "{name}");
        }
    }

    #[test]
    fn the_table_holds_1204_different_names() {
        let mut names = std::collections::HashSet::new();
        for first in super::PET_NAME_FIRST {
            for second in super::PET_NAME_SECOND {
                for third in super::PET_NAME_THIRD {
                    for last in super::PET_NAME_LAST {
                        let name = format!("{}{second}{third}{last}", *first as char);
                        assert!(is_summoned_pet_name(&name), "{name}");
                        names.insert(name);
                    }
                }
            }
        }
        assert_eq!(names.len(), 1204);
    }
}

#[cfg(test)]
mod id_key_tests {
    use super::{id_key, id_key_ref};
    use std::borrow::Cow;

    /// The names the fold asks about plus the fast path's edges: the three self-words in both
    /// cases, an uppercase name, a name needing a trim, and two non-ASCII spellings whose
    /// lowercasing is not byte-wise (Turkish dotted capital I, Greek capital sigma).
    const CASES: &[&str] = &[
        "you",
        "You",
        "YOU",
        "your",
        "Your",
        "yourself",
        "Yourself",
        "a large rat",
        "A Large Rat",
        "  Primitive  ",
        "Innoruuk`s Chosen",
        "",
        "   ",
        "İstanbul",
        "ΣΟΦΟΣ",
        "Straße",
    ];

    /// The borrowed spelling is the owned one. Stated as an identity over every case rather than a
    /// table of expected strings, which would let the two drift and still pass.
    #[test]
    fn the_borrowed_key_is_the_owned_key() {
        for name in CASES {
            assert_eq!(
                id_key_ref(name).as_ref(),
                id_key(name).as_str(),
                "id_key_ref disagreed with id_key on {name:?}"
            );
        }
    }

    /// …and it is a borrow where the point was to avoid the allocation, so an edit that turns the
    /// fast path into a copy fails here rather than regressing silently.
    #[test]
    fn an_already_lowercase_name_allocates_nothing() {
        assert!(matches!(id_key_ref("a large rat"), Cow::Borrowed(_)));
        assert!(matches!(id_key_ref("you"), Cow::Borrowed(_)));
        // The self-word rewrite answers with a 'static slice, so it does not allocate either.
        assert!(matches!(id_key_ref("yourself"), Cow::Borrowed(_)));
        assert_eq!(id_key_ref("yourself"), "you");
        // An uppercase name is the case that genuinely has to build a new string.
        assert!(matches!(id_key_ref("A Large Rat"), Cow::Owned(_)));
    }
}

#[cfg(test)]
mod spell_key_tests {
    use super::{rank_of_numeral, spell_canon_key, spell_rank, strip_rank_tail, RANK_NUMERALS};

    /// The fixture the app's `tests/spellKeyParity.test.mts` reads too: the two languages must give
    /// the same key for every name in it.
    const FIXTURE: &str = include_str!("../../../../tests/fixtures/spell-key-parity.json");

    fn rows() -> Vec<(String, String)> {
        let v: serde_json::Value = serde_json::from_str(FIXTURE).expect("fixture parses");
        v["names"]
            .as_array()
            .expect("names")
            .iter()
            .map(|r| {
                (
                    r["name"].as_str().expect("name").to_string(),
                    r["key"].as_str().expect("key").to_string(),
                )
            })
            .collect()
    }

    #[test]
    fn every_fixture_name_keys_as_the_app_keys_it() {
        let rows = rows();
        assert!(rows.len() > 300);
        for (name, key) in &rows {
            assert_eq!(&spell_canon_key(name), key, "{name:?}");
        }
    }

    /// What an engine before 2026-11-30 persisted (case-sensitive tail, apostrophes kept) re-folds to
    /// today's key, which is what lets `ResistBucket::seed_row` read an old ledger back.
    #[test]
    fn an_old_engine_key_re_folds_to_the_new_one() {
        let old = regex::Regex::new(r" (?:I|II|III|IV|V|VI|VII|VIII|IX|X)$").unwrap();
        for (name, key) in rows() {
            // The one shape the key is not idempotent on (`Spell IV IV`), which no real name has.
            if rank_tail_matches(key.as_str()) {
                continue;
            }
            let t = crate::jsstr::js_trim(&name);
            let old_key = crate::jsstr::js_trim(&old.replace(t, "")).to_lowercase();
            assert_eq!(spell_canon_key(&old_key), key, "{name:?}");
        }
    }

    fn rank_tail_matches(s: &str) -> bool {
        super::rank_tail().is_match(s)
    }

    /// The fixture's `upgrades`: which spell and upgrade a cast or merge names, as the app reads it.
    #[test]
    fn every_fixture_upgrade_reads_as_the_app_reads_it() {
        let v: serde_json::Value = serde_json::from_str(FIXTURE).expect("fixture parses");
        let rows = v["upgrades"].as_array().expect("upgrades");
        assert!(rows.len() > 10);
        for r in rows {
            let name = r["name"].as_str().expect("name");
            let got = if r["merged"].as_bool() == Some(true) {
                super::spell_upgrade_merged(name)
            } else {
                super::spell_upgrade(name)
            };
            let want = super::SpellUpgrade {
                spell: r["spell"].as_str().expect("spell").to_string(),
                key: r["key"].as_str().expect("key").to_string(),
                rank: r["rank"].as_i64().expect("rank"),
            };
            assert_eq!(got, want, "{r}");
        }
    }

    #[test]
    fn the_one_numeral_table() {
        for (i, n) in RANK_NUMERALS.iter().enumerate() {
            let rank = i as i64 + 1;
            assert_eq!(rank_of_numeral(n), rank);
            assert_eq!(rank_of_numeral(&n.to_lowercase()), rank);
            assert_eq!(spell_rank(&format!("Rune {n}")), rank);
            assert_eq!(spell_rank(&format!("Rune {}", n.to_lowercase())), rank);
        }
        assert_eq!(RANK_NUMERALS.len(), 11);
        assert_eq!(rank_of_numeral("XI"), 11);
        assert_eq!(spell_rank("Clarity XI"), 11);
        assert_eq!(spell_canon_key("Clarity XI"), "clarity");
        assert_eq!(rank_of_numeral("XII"), 0);
        assert_eq!(spell_rank("Clarity XII"), 0);
        assert_eq!(spell_rank("Clarity"), 0);
        assert_eq!(
            strip_rank_tail("O`Keil's Radiation iv"),
            "O`Keil's Radiation"
        );
    }
}
