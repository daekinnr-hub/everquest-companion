//! Spell scrolls another player offers in ordinary chat (owner, 2026-12-16: "just because a spell is
//! linked, doesn't mean they are offering to sell or give it away, we need to see FREE or WTS or
//! selling or something similar to the old bazaar logic"). Behind the `knowledge.trade` op.
//!
//! The reader is the Bazaar's ([`super::bazaar_parse`]): its directions, item names and prices. Two
//! things are added here and nowhere near the Bazaar's own counts:
//!
//! * the item list also holds `Spell: X` and `Song: X` for every spell the app knows. Only those are
//!   answered: a bare spell name in chat is a linked spell ("Touch of Night X"), a potion ("WTS
//!   Distillate of Clarity VI") or half an item's name far more often than a scroll;
//! * a message with no WTS is read for a giveaway ("free", "giving away", "up for grabs") and for a
//!   question that offers ("anyone need", "who wants").
//!
//! Anything that asks for a scroll is answered with nothing, and so is a link with no offer word.
//! The numbers behind each rule are in MEASURED.md, "Spells offered in ordinary chat".

use super::bazaar_parse::{parse_spoken, parse_trade, Dir, ItemIndex, Offer};
use super::bazaar_words::{loose, KUNARK_ITEM_TIER_CAP};

/// How a scroll is offered.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Deal {
    Sale,
    Free,
    /// "anyone need": offered, and for what is not said.
    Unsaid,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ScrollOffer {
    /// The spell's own name, with no `Spell:`.
    pub spell: String,
    pub deal: Deal,
    /// Platinum, when one price was plainly stated.
    pub price: Option<f64>,
}

const SCROLLS: [&str; 2] = ["Spell: ", "Song: "];

/// The Bazaar's item names and every spell's scroll, for [`scroll_offers`].
pub fn scroll_index<'a>(items: Vec<String>, spells: impl Iterator<Item = &'a str>) -> ItemIndex {
    let mut ix = ItemIndex::new(items);
    for spell in spells {
        add_scroll(&mut ix, spell);
    }
    ix
}

/// One spell's scroll, under both of the game's names for one.
pub fn add_scroll(ix: &mut ItemIndex, spell: &str) {
    for kind in SCROLLS {
        ix.add_as_spoken(&format!("{kind}{spell}"));
    }
}

/// The scrolls `msg` offers to whoever reads it; empty for a want, a question, or plain talk.
pub fn scroll_offers(msg: &str, ix: &ItemIndex) -> Vec<ScrollOffer> {
    let text = loose(msg);
    let words: Vec<&str> = text.split(' ').collect();
    let free = gives(&words);
    let traded = scrolls(parse_trade(msg, ix, KUNARK_ITEM_TIER_CAP));
    if !traded.is_empty() {
        // "WTS X 10k, also free Y": which one is free is a guess, so neither is said.
        let deal = if free { Deal::Unsaid } else { Deal::Sale };
        return answer(traded, deal);
    }
    let Some(deal) = intent(msg, &words, free) else {
        return Vec::new();
    };
    answer(scrolls(parse_spoken(msg, ix, KUNARK_ITEM_TIER_CAP)), deal)
}

/// The offers that name a scroll, with the spell's own name in `item`.
fn scrolls(offers: Vec<Offer>) -> Vec<Offer> {
    offers
        .into_iter()
        .filter_map(|o| {
            let spell = SCROLLS.iter().find_map(|k| o.item.strip_prefix(k))?;
            Some(Offer {
                item: spell.to_string(),
                ..o
            })
        })
        .collect()
}

fn answer(offers: Vec<Offer>, deal: Deal) -> Vec<ScrollOffer> {
    offers
        .into_iter()
        .filter(|o| o.dir == Dir::Sell)
        .map(|o| {
            let price = o.unit_pp().filter(|_| o.sure);
            let (deal, price) = match (deal, price) {
                (Deal::Free, Some(_)) => (Deal::Unsaid, None),
                // "anyone want this for 2k?"
                (Deal::Unsaid, Some(p)) => (Deal::Sale, Some(p)),
                other => other,
            };
            ScrollOffer {
                spell: o.item,
                deal,
                price,
            }
        })
        .collect()
}

/// Whether two words stand next to each other.
fn pair(words: &[&str], first: &[&str], second: &[&str]) -> bool {
    words
        .windows(2)
        .any(|w| first.contains(&w[0]) && second.contains(&w[1]))
}

fn has(words: &[&str], any: &[&str]) -> bool {
    words.iter().any(|w| any.contains(w))
}

/// What a message with no scroll after a WTS means to do with the one it names.
fn intent(msg: &str, words: &[&str], free: bool) -> Option<Deal> {
    let asked = question(words);
    if wants(words) || asked == Some(Asked::ForIt) {
        return None;
    }
    if free {
        return Some(Deal::Free);
    }
    if asked == Some(Asked::WhoWants) {
        return Some(if sells(words) {
            Deal::Sale
        } else {
            Deal::Unsaid
        });
    }
    // "any arrows for sale?", "no quivers for sale", "still selling that?"
    (sells(words) && !has(words, &["any", "no"]) && !msg.contains('?')).then_some(Deal::Sale)
}

/// The speaker is after something.
fn wants(words: &[&str]) -> bool {
    has(
        words,
        &["wtb", "ltb", "wtt", "lf", "iso", "buying", "paying"],
    ) || pair(words, &["looking"], &["for", "to"])
        || pair(words, &["i", "still"], &["need", "want"])
        || pair(
            words,
            &["ill", "will", "can"],
            &["buy", "pay", "trade", "take"],
        )
        || pair(words, &["giving", "gave", "give"], &["me"])
        || pair(words, &["can", "could", "may"], &["i"])
        || pair(words, &["me"], &["free"])
        || pair(words, &["youre"], &["giving"])
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Asked {
    /// "anyone need", "who wants"
    WhoWants,
    /// "anyone have", "anyone selling", "does anyone know"
    ForIt,
}

/// Words after "anyone" read for what is asked.
const REACH: usize = 4;

/// `anyone`, `any one`, `who`, `any shaman`, `if someone`: the first telling word after it decides.
/// "anyone want to trade" asks and "anyone want to buy" offers.
fn question(words: &[&str]) -> Option<Asked> {
    let at = words.iter().position(|w| {
        matches!(
            *w,
            "anyone" | "anybody" | "any" | "someone" | "somebody" | "who" | "any1"
        )
    })?;
    let after = &words[at + 1..];
    for (i, w) in after.iter().take(REACH).enumerate() {
        match *w {
            "need" | "needs" | "want" | "wants" => {
                let to = after.get(i + 1) == Some(&"to") && after.get(i + 2) != Some(&"buy");
                return Some(if to { Asked::ForIt } else { Asked::WhoWants });
            }
            "wanna" if after.get(i + 1) == Some(&"buy") => return Some(Asked::WhoWants),
            // not "any jewelcrafters interested in making me ..."
            "interested" if words[at] != "any" => return Some(Asked::WhoWants),
            "have" | "has" | "got" | "had" | "selling" | "sell" | "sells" | "know" | "knows"
            | "willing" | "giving" | "give" | "able" | "seen" | "find" | "found" | "get"
            | "getting" | "using" | "use" | "tried" | "can" | "could" | "drop" | "dropped"
            | "spare" | "with" | "told" | "said" | "no" | "wanna" => return Some(Asked::ForIt),
            _ => {}
        }
    }
    None
}

/// "free", "giving away", "to give away", "up for grabs", "first tell".
fn gives(words: &[&str]) -> bool {
    let free = words.iter().enumerate().any(|(i, w)| {
        *w == "free"
            && !(i > 0
                && matches!(
                    words[i - 1],
                    "feel" | "not" | "my" | "your" | "their" | "first"
                ))
            && !matches!(
                words.get(i + 1),
                Some(
                    &("time" | "slot" | "slots" | "carry" | "spell" | "spells" | "trial" | "port")
                )
            )
    });
    free || pair(words, &["giving", "give", "giveaway"], &["away", "out"])
        || has(words, &["giveaway", "freebie", "freebies"])
        || pair(words, &["for"], &["grabs"])
        || pair(words, &["first"], &["tell"])
}

/// "for sale", and "still selling" in the middle of a message, which the Bazaar leaves alone
/// ("people selling X" is talk). Not a question, and not where a vendor has it.
fn sells(words: &[&str]) -> bool {
    let stated = pair(words, &["for", "on", "flash", "fire"], &["sale"])
        || pair(words, &["still", "also", "now", "im", "am"], &["selling"]);
    let talk = has(
        words,
        &[
            "offering",
            "found",
            "saw",
            "see",
            "seen",
            "vendor",
            "vendors",
            "merchant",
            "merchants",
            "npc",
            "where",
            "not",
            "is",
            "are",
            "was",
            "were",
        ],
    );
    stated && !talk
}

#[cfg(test)]
#[path = "bazaar_offers_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "bazaar_offers_corpus_tests.rs"]
mod corpus_tests;
