//! Trade chat's words before [`super::bazaar_parse`] reads them: the message split into tokens,
//! its shorthands spelled out, and a price read off one to three tokens.
//!
//! The shorthands were measured on the owner's archived log (2026-08-12 to 2026-10-07, 58,890 chat
//! lines). An acronym is here only when one item fits it and the chat around it agrees: `CoF` is
//! dropped by Nagafen and called "cloak of flame" in the same breath, `RBB` was spelled out by its
//! seller ("Runed Bolster Belt +4 send tell saying RBB"). Acronyms that fit several items or none
//! (`KR`, `SBoZ`, `BoC`) are left out; reading one wrong prices the wrong item.

use crate::epoch::kunark_live_at;
use regex::Regex;
use std::sync::OnceLock;

/// Lowercase, apostrophes gone, anything but letters, digits and `:` a space, spaces single:
/// "Bone Clasped Girdle" is the Bone-Clasped Girdle.
pub fn loose(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars().flat_map(char::to_lowercase) {
        match c {
            '`' | '\'' | '\u{2019}' => {}
            'a'..='z' | '0'..='9' | ':' => out.push(c),
            _ => out.push(' '),
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// A name with a lowercase letter run into a capital split there (`McVaxius` → `Mc Vaxius`), the
/// spelling a name has once [`tokens`] has pulled two glued item links apart.
pub fn unglued(s: &str) -> String {
    static CAMEL: OnceLock<Regex> = OnceLock::new();
    re(&CAMEL, r"([a-z])([A-Z])")
        .replace_all(s, "$1 $2")
        .into_owned()
}

pub fn re(cell: &'static OnceLock<Regex>, pattern: &str) -> &'static Regex {
    cell.get_or_init(|| Regex::new(pattern).expect("a valid pattern"))
}

pub struct Tok {
    pub raw: String,
    pub n: String,
}

/// Word shorthands and item acronyms, each read as a whole word in any case.
const SHORTHAND: &[(&str, &str)] = &[
    ("champ", "champion"),
    ("mith", "mithril"),
    ("hq", "high quality"),
    ("mq", "medium quality"),
    ("lq", "low quality"),
    ("cof", "Cloak of Flames"),
    ("rbb", "Runed Bolster Belt"),
    ("fbss", "Flowing Black Silk Sash"),
    ("ssoy", "Short Sword of the Ykesha"),
    ("bcg", "Bone-Clasped Girdle"),
];

fn expand(s: &str) -> String {
    static SHORT: OnceLock<Regex> = OnceLock::new();
    let words = SHORTHAND
        .iter()
        .map(|(w, _)| *w)
        .collect::<Vec<_>>()
        .join("|");
    let rx =
        SHORT.get_or_init(|| Regex::new(&format!(r"(?i)\b({words})\b")).expect("a valid pattern"));
    rx.replace_all(s, |c: &regex::Captures| {
        let w = c[1].to_lowercase();
        SHORTHAND
            .iter()
            .find(|(k, _)| *k == w)
            .map_or(w, |(_, full)| (*full).to_string())
    })
    .into_owned()
}

/// `1,500pp` and `12,500 pp` with the commas out, so [`tokens`] does not part the number at them
/// and count 500pp. Left alone: a comma that groups no three digits ("580, 10p", "4, 1k"), and a
/// number after `+` or a letter, whose first digits are a tier or a count ("+4,500pp").
fn join_thousands(s: &str) -> String {
    static THOUSANDS: OnceLock<Regex> = OnceLock::new();
    re(&THOUSANDS, r"\b\d{1,3}(?:,\d{3})+")
        .replace_all(s, |c: &regex::Captures| {
            let m = c.get(0).expect("the whole match");
            let tier = s[..m.start()].ends_with('+');
            let longer = s[m.end()..].starts_with(|d: char| d.is_ascii_digit());
            if tier || longer {
                m.as_str().to_string()
            } else {
                m.as_str().replace(',', "")
            }
        })
        .into_owned()
}

/// The highest item tier before Rulers of Kunark.
pub const ITEM_TIER_CAP: u32 = 10;
/// The highest item tier from Rulers of Kunark on (+10 to +11 takes the Kunark raid item).
pub const KUNARK_ITEM_TIER_CAP: u32 = 11;

/// The item tier cap at `ts` (the line's epoch ms, read through the PC's zone): +10 before Rulers of
/// Kunark (`epoch::KUNARK_LAUNCH_MS`, 2026-12-08 14:00 UTC, the launch downtime's start), +11 from it,
/// the way `gaps_players::player_level_cap` reads the level cap off the line's time. An old log keeps
/// reading the old way; a line with no readable stamp (`ts` 0) reads +10.
pub fn item_tier_cap(ts: i64) -> u32 {
    if kunark_live_at(ts) {
        KUNARK_ITEM_TIER_CAP
    } else {
        ITEM_TIER_CAP
    }
}

/// Split glued prices, tiers and counts off words, expand the shorthands, and pad separators.
/// `tier_cap` is the item tier cap at the line's time ([`item_tier_cap`]): it decides how a glued
/// `+115k` parts.
pub fn tokens(msg: &str, split_glued: bool, tier_cap: u32) -> Vec<Tok> {
    static GLUED_PRICE: OnceLock<Regex> = OnceLock::new();
    static PRICE_WORD: OnceLock<Regex> = OnceLock::new();
    static GLUED_QTY: OnceLock<Regex> = OnceLock::new();
    static TIER_PRICE: OnceLock<Regex> = OnceLock::new();
    static TIER_PRICE_KUNARK: OnceLock<Regex> = OnceLock::new();
    static SEP: OnceLock<Regex> = OnceLock::new();
    // "Arrow(s)" is the plural.
    let s = msg.replace("(s)", "s");
    // Acronyms first: the split below would take `CoF` apart.
    let s = expand(&s);
    // Two item links pasted back to back lose the space between them: "Stonemelder's BandFleeting Quiver".
    let s = if split_glued { unglued(&s) } else { s };
    // A tier runs into its price: "+43k" is +4 at 3k, since no tier passes the day's cap. Before
    // Rulers of Kunark (a line stamped before 2026-12-08 14:00 UTC) the cap is +10, so a glued "+115k"
    // is +1 at 15k, as it always read; from launch it is +11 at 5k (owner, 2026-11-29: the reading
    // follows the line's date; kunark-readiness plan item 9).
    let s = if tier_cap >= KUNARK_ITEM_TIER_CAP {
        re(&TIER_PRICE_KUNARK, r"\+(11|10|[1-9])(\d+(?:\.\d+)?k)\b").replace_all(&s, "+$1 $2")
    } else {
        re(&TIER_PRICE, r"\+(10|[1-9])(\d+(?:\.\d+)?k)\b").replace_all(&s, "+$1 $2")
    };
    let s = re(&GLUED_PRICE, r"(?i)([a-z])(\d+(?:\.\d+)?k)\b").replace_all(&s, "$1 $2");
    let s = re(&PRICE_WORD, r"(?i)(\d(?:k|pp))([a-z]{2,})").replace_all(&s, "$1 $2");
    let s = re(&GLUED_QTY, r"(?i)([a-z]{3,})(x\d+)\b").replace_all(&s, "$1 $2");
    let s = join_thousands(&s);
    let s = re(&SEP, r"([|/,;:!?()]|\s-\s)").replace_all(&s, " $1 ");
    s.split_whitespace()
        .map(|raw| Tok {
            raw: raw.to_string(),
            n: loose(raw),
        })
        .collect()
}

fn unit_of(word: &str) -> f64 {
    match word {
        "g" | "gp" | "gold" => 0.1,
        "s" | "sp" | "silver" => 0.01,
        "c" | "cp" | "copper" => 0.001,
        _ => 1.0,
    }
}

/// A price starting at `t[i]`, in platinum, and how many tokens it spans.
pub fn price_at(t: &[Tok], i: usize) -> Option<(f64, usize)> {
    static PRICE: OnceLock<Regex> = OnceLock::new();
    let rx = re(
        &PRICE,
        r"(?i)^(\d{1,3}(?: \d{3})+|\d+(?:\.\d+)?)\s*(k|m|mil)?\s*(pp|p|plat|platinum|g|gp|gold|s|sp|silver|c|cp|copper)?$",
    );
    (1..=3)
        .rev()
        .filter(|span| i + span <= t.len())
        .find_map(|span| {
            let joined: Vec<&str> = t[i..i + span].iter().map(|x| x.raw.as_str()).collect();
            let s = joined.join(" ");
            let s = s.trim_end_matches(['.', '!']);
            let m = rx.captures(s)?;
            // Two bare numbers side by side are a count and a price, unless they are `10 000`.
            let lettered = s.chars().any(|c| c.is_ascii_alphabetic());
            let thousands = s.split(' ').skip(1).all(|g| g.len() == 3);
            // ...and `40 100 each` is forty at a hundred, not 40,100 (owner report, 2026-10-13).
            let each_after = t
                .get(i + span)
                .is_some_and(|x| matches!(x.n.as_str(), "each" | "ea" | "per"));
            if span > 1 && !lettered && (!thousands || each_after) {
                return None;
            }
            let num: f64 = m[1].replace(' ', "").parse().ok()?;
            let mult = m.get(2).map_or(1.0, |k| {
                if k.as_str().eq_ignore_ascii_case("k") {
                    1e3
                } else {
                    1e6
                }
            });
            let unit = m
                .get(3)
                .map_or(1.0, |u| unit_of(&u.as_str().to_lowercase()));
            // `0pp` is no price, and counting it would put a 0 in the day's low.
            if num <= 0.0 || m.get(2).is_none() && m.get(3).is_none() && num < 1.0 {
                return None;
            }
            Some((num * mult * unit, span))
        })
}

/// Words a bare number may stand before and still be a price ("2k" never needs this: its unit says so).
pub const AFTER_BARE_PRICE: &[&str] = &[
    "each", "ea", "per", "pst", "at", "in", "obo", "ono", "firm", "neg", "or", "and", "for",
    "total", "wts", "wtb", "wtt", "selling", "buying", "trading", "paying", "offering",
];

/// A price with no `k`, `pp` or coin, over all the tokens it spans: `40`, `100`, and `10 000` too,
/// which is 10,000 or ten for a thousand (review, 2026-10-13).
pub fn bare_at(t: &[Tok], i: usize, used: usize) -> bool {
    !t[i..i + used]
        .iter()
        .any(|x| x.raw.bytes().any(|b| b.is_ascii_alphabetic()))
}

/// A token with no word in it: a separator, a number, a tier (`+5`, `5+`) or a count (`x2`, `2x`).
pub fn no_word(x: &Tok) -> bool {
    x.raw
        .chars()
        .all(|c| !c.is_ascii_alphabetic() || c.eq_ignore_ascii_case(&'x'))
}

/// Mark the offers read through a guess `sure = false`: listed, never counted (owner, 2026-10-13).
/// An `or` before another price or count ("400p each or 700p for both", "20k or 2x Lion Skins")
/// makes the line a choice, where "or best offer" and "A or B 15pp each" do not; and a count over
/// one with a price but neither `each` nor a `for` total ("800x Powder 6k") is the lot or each.
/// `starts[k]` is the token where `out[k]` began: a `for` total is the offer's it follows, up to
/// where the next offer starts, so "800x Powder 6k, Bone Chips 1000 for 10k" leaves the powder a
/// guess (review, 2026-10-13).
pub fn mark_guesses(t: &[Tok], out: &mut [super::bazaar_parse::Offer], starts: &[usize]) {
    let number_after = |k: &str, span: &[Tok]| {
        span.windows(2)
            .any(|w| w[0].n == k && w[1].raw.bytes().next().is_some_and(|b| b.is_ascii_digit()))
    };
    let alternatives = number_after("or", t);
    for (k, o) in out.iter_mut().enumerate() {
        let from = if k == 0 { 0 } else { starts[k] };
        let to = starts.get(k + 1).copied().unwrap_or(t.len());
        let stated_total = number_after("for", &t[from..to]);
        let lot_or_each =
            o.qty.is_some_and(|q| q > 1) && o.price_pp.is_some() && !o.each && !stated_total;
        if alternatives || lot_or_each {
            o.sure = false;
        }
    }
}

#[cfg(test)]
mod tier_price_tests {
    use super::{item_tier_cap, tokens, ITEM_TIER_CAP, KUNARK_ITEM_TIER_CAP};

    /// The last second before Rulers of Kunark and its launch instant (`epoch::KUNARK_LAUNCH_MS`,
    /// 2026-12-08 14:00 UTC), as epoch ms.
    const DEC_7: i64 = crate::epoch::KUNARK_LAUNCH_MS - 1_000;
    const DEC_8: i64 = crate::epoch::KUNARK_LAUNCH_MS;

    fn raws_on(ts: i64, msg: &str) -> Vec<String> {
        tokens(msg, false, item_tier_cap(ts))
            .into_iter()
            .map(|t| t.raw)
            .collect()
    }

    /// A stamp read through `zone`, the way the parser reads a line before the fold sees it.
    fn at(zone: &str, stamp: &str) -> i64 {
        eqlog::Clock::new(eqlog::Tz::get(zone).unwrap()).parse_eq_timestamp(stamp)
    }

    #[test]
    fn the_tier_cap_follows_the_line_time() {
        let la = "America/Los_Angeles";
        assert_eq!(
            item_tier_cap(at(la, "Sat Nov 28 12:00:00 2026")),
            ITEM_TIER_CAP
        );
        assert_eq!(item_tier_cap(DEC_7), ITEM_TIER_CAP);
        assert_eq!(item_tier_cap(DEC_8), KUNARK_ITEM_TIER_CAP);
        assert_eq!(
            item_tier_cap(at(la, "Sat Jan 02 12:00:00 2027")),
            KUNARK_ITEM_TIER_CAP
        );
        // The same instant in two zones: 05:59:59 / 06:00 PST, 08:59:59 / 09:00 EST.
        assert_eq!(
            item_tier_cap(at(la, "Tue Dec 08 05:59:59 2026")),
            ITEM_TIER_CAP
        );
        assert_eq!(
            item_tier_cap(at(la, "Tue Dec 08 06:00:00 2026")),
            KUNARK_ITEM_TIER_CAP
        );
        let ny = "America/New_York";
        assert_eq!(
            item_tier_cap(at(ny, "Tue Dec 08 08:59:59 2026")),
            ITEM_TIER_CAP
        );
        assert_eq!(
            item_tier_cap(at(ny, "Tue Dec 08 09:00:00 2026")),
            KUNARK_ITEM_TIER_CAP
        );
        assert_eq!(item_tier_cap(0), ITEM_TIER_CAP);
    }

    #[test]
    fn a_glued_tier_and_price_part_up_to_plus_10_before_kunark() {
        assert_eq!(raws_on(DEC_7, "Arrows +43k"), ["Arrows", "+4", "3k"]);
        assert_eq!(raws_on(DEC_7, "Arrows +105k"), ["Arrows", "+10", "5k"]);
        // No +11 before launch: "+115k" is +1 at 15k, as it always read.
        assert_eq!(raws_on(DEC_7, "Arrows +115k"), ["Arrows", "+1", "15k"]);
        assert_eq!(raws_on(0, "Arrows +115k"), ["Arrows", "+1", "15k"]);
        assert_eq!(raws_on(DEC_7, "Arrows +11k"), ["Arrows", "+1", "1k"]);
    }

    #[test]
    fn a_glued_tier_and_price_part_up_to_plus_11_from_kunark() {
        assert_eq!(raws_on(DEC_8, "Arrows +43k"), ["Arrows", "+4", "3k"]);
        assert_eq!(raws_on(DEC_8, "Arrows +105k"), ["Arrows", "+10", "5k"]);
        // Rulers of Kunark's +11 (2026-12-08 14:00 UTC): "+115k" is +11 at 5k from launch.
        assert_eq!(raws_on(DEC_8, "Arrows +115k"), ["Arrows", "+11", "5k"]);
        assert_eq!(raws_on(DEC_8, "Arrows +1150k"), ["Arrows", "+11", "50k"]);
        // "+11k" is +1 at 1k: a tier needs a price after it.
        assert_eq!(raws_on(DEC_8, "Arrows +11k"), ["Arrows", "+1", "1k"]);
    }
}
