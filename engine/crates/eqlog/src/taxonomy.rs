//! The paren-modifier splitter and the damage category.

use crate::jsstr::{is_js_space, js_trim};

/// The modifiers of more than one word, pulled out before the remainder is split on whitespace.
/// The order is load-bearing: the pull is greedy and runs first. `Double Bow Shot` (a ranger's
/// second arrow; 108,261 lines in the owner's logs, Aug 12 to Dec 13) was three tokens until
/// 2026-12-13. `Twincast` is one word and needs no entry.
const PHRASES: [&str; 4] = [
    "Slay Undead",
    "Finishing Blow",
    "Crippling Blow",
    "Double Bow Shot",
];

/// `"Riposte Critical"` → `["Riposte", "Critical"]`, each token borrowed from the modifier (or
/// one of the [`PHRASES`]).
///
/// `Riposte` beside `Strikethrough` is dropped: `(Riposte Strikethrough)` marks a swing that
/// struck through the DEFENDER's riposte, so it is the attacker's own landed swing and no riposte
/// of theirs (EQLogParser `LineModifiersParser.IsRiposte`). In the owner's logs (Aug 12 to Dec 13)
/// 17,713 of 17,738 `You ... (Riposte)` hits follow `... but YOU riposte!` within a second; only
/// 122 of 918 `(Riposte Strikethrough)` hits do.
pub fn parse_modifiers(modifier: Option<&str>) -> Vec<&str> {
    let mut mods = split_modifiers(modifier);
    if mods.iter().any(|m| m.eq_ignore_ascii_case("strikethrough")) {
        mods.retain(|m| !m.eq_ignore_ascii_case("riposte"));
    }
    mods
}

/// The paren modifier as tokens, every word kept.
fn split_modifiers(modifier: Option<&str>) -> Vec<&str> {
    // The app's falsy test covers undefined and the empty string, hence two checks rather than one.
    let Some(modifier) = modifier else {
        return Vec::new();
    };
    if modifier.is_empty() {
        return Vec::new();
    }
    let raw = js_trim(modifier);
    if raw.is_empty() {
        return Vec::new();
    }
    if !PHRASES.iter().any(|tw| raw.contains(tw)) {
        return raw.split(is_js_space).filter(|t| !t.is_empty()).collect();
    }
    parse_with_phrases(raw)
}

/// The rare annotation carrying a phrase: the app's algorithm verbatim on an owned copy,
/// each token then mapped back onto `raw`. Every token is a run of the original characters, since
/// the only character the pull inserts is a space and a token holds none, so the map always lands.
fn parse_with_phrases(raw: &str) -> Vec<&str> {
    let mut mods: Vec<&str> = Vec::new();
    let mut rest = raw.to_string();
    for tw in PHRASES {
        if let Some(at) = rest.find(tw) {
            mods.push(tw);
            // The app's string `replace` cuts the first occurrence only.
            let mut s = String::with_capacity(rest.len());
            s.push_str(&rest[..at]);
            s.push(' ');
            s.push_str(&rest[at + tw.len()..]);
            rest = js_trim(&s).to_string();
        }
    }
    for tok in rest.split(is_js_space) {
        if tok.is_empty() {
            continue;
        }
        let at = raw
            .find(tok)
            .expect("a token is a run of the original characters");
        mods.push(&raw[at..at + tok.len()]);
    }
    mods
}

pub fn has_critical<S: AsRef<str>>(mods: &[S]) -> bool {
    mods.iter()
        .any(|m| m.as_ref().eq_ignore_ascii_case("critical"))
}

/// Element-generic so the parser's owned token list and the fold's borrowed one can both ask
/// without either allocating a list in the other's spelling.
pub fn has_slay_undead<S: AsRef<str>>(mods: &[S]) -> bool {
    mods.iter()
        .any(|m| m.as_ref().eq_ignore_ascii_case("slay undead"))
}

/// A melee swing carrying Slay Undead is its own category; every other dtype maps 1:1.
pub fn damage_category<S: AsRef<str>>(dtype: &str, mods: &[S]) -> &'static str {
    if dtype == "melee" && has_slay_undead(mods) {
        return "slay";
    }
    match dtype {
        "melee" => "melee",
        "spell" => "spell",
        "dot" => "dot",
        "ds" => "ds",
        other => unreachable!("unknown damage type {other}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_riposte_struck_through_is_no_riposte() {
        assert_eq!(parse_modifiers(Some("Riposte")), ["Riposte"]);
        assert_eq!(
            parse_modifiers(Some("Riposte Critical")),
            ["Riposte", "Critical"]
        );
        assert_eq!(
            parse_modifiers(Some("Riposte Strikethrough")),
            ["Strikethrough"]
        );
        assert_eq!(
            parse_modifiers(Some("Riposte Strikethrough Finishing Blow")),
            ["Finishing Blow", "Strikethrough"]
        );
        assert_eq!(
            parse_modifiers(Some("Strikethrough Critical")),
            ["Strikethrough", "Critical"]
        );
    }
    #[test]
    fn double_bow_shot_is_one_modifier_and_twincast_another() {
        assert_eq!(
            parse_modifiers(Some("Double Bow Shot")),
            ["Double Bow Shot"]
        );
        assert_eq!(
            parse_modifiers(Some("Critical Double Bow Shot")),
            ["Double Bow Shot", "Critical"]
        );
        assert_eq!(
            parse_modifiers(Some("Finishing Blow Double Bow Shot")),
            ["Finishing Blow", "Double Bow Shot"]
        );
        assert_eq!(
            parse_modifiers(Some("Strikethrough Critical Double Bow Shot")),
            ["Double Bow Shot", "Strikethrough", "Critical"]
        );
        assert_eq!(
            parse_modifiers(Some("Critical Twincast")),
            ["Critical", "Twincast"]
        );
    }
}
