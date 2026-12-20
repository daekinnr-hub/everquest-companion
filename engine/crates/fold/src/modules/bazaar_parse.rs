//! One trade-chat message → the offers in it. The parser behind [`super::bazaar`], kept apart so
//! it is tested without a fold.
//!
//! Measured on the owner's log (2026-10-06): 1,644 messages that open with WTS, WTB, WTT,
//! selling, buying or trading; an item is found in 86% of them. Re-measured on the archived log
//! (2026-08-12 to 2026-10-07, 1,687 such messages): 88% with the acronyms, spellings and glued
//! links of [`super::bazaar_words`]; most of the rest are not offers ("selling tomatoes would be a
//! lucrative business") or name an item no page spells that way. What it reads:
//!
//! * the direction word opens the message, or follows a separator ("WTS a 5k / WTB b 3k"); the
//!   acronyms switch direction anywhere. "anyone selling X?" opens with no direction, so it is not
//!   an offer.
//! * item names are the item database's, matched longest first, and only where a name can start:
//!   after the direction word, a separator, a price, a tier, a quantity or another item. A name
//!   found after unmatched words is the tail of something else ("Mithril Champ arrows" is not
//!   "Arrow"). Case and apostrophes never matter.
//! * prices: `5k`, `2.5k`, `500pp`, `10 000pp`, `1,500pp`, `4 pp`, `150g`, `20 copper`, `5kpp`,
//!   and a price glued to the name (`Cloak6k`). `3k each: A | B` prices both; so does
//!   `A, B 150g each`.
//! * a bare number (no `k`, `pp` or coin) is a price only right after the item, its tier or its
//!   count, or before `each`: "only have 1" and "- buying 100 10lb meatpies" are counts.
//! * "paying 4k" or "offering 4k" after several items prices each of them, as `each` does; as the
//!   message's first word it is a buy, and a price before "for" prices the one item after it
//!   ("paying 15k for fleeting quiver"); an item after that one takes its own price or none.
//! * an item right after "for" is what the offer is for ("Book of Scale for Fiery Avenger"), unless
//!   a price stands before the "for" or the offer is a barter.
//! * a bare number before a word that is no item and no price word counts ("6 left"), and one
//!   before a comma and a price with a unit is not the price ("Bone Chips 580, 10p each").
//! * a tier after a priced tier starts that item's next offer ("+7 20k, +6 11k").
//! * `+4` and `4+` are the upgrade tier; `x2`, `2x` and a bare count before the name are the
//!   quantity, as is a count before "for" (`Bone Chips 1000 for 10k`).
//! * a trade (WTT) is a barter: its numbers count the other thing, so it never carries a price.

pub use super::bazaar_index::ItemIndex;
use super::bazaar_words::{
    bare_at, mark_guesses, no_word, price_at, re, tokens, unglued, Tok, AFTER_BARE_PRICE,
};
use regex::Regex;
use std::sync::OnceLock;

#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, serde::Serialize, serde::Deserialize,
)]
pub enum Dir {
    Sell,
    Buy,
    Trade,
}

impl Dir {
    pub fn as_str(self) -> &'static str {
        match self {
            Dir::Sell => "sell",
            Dir::Buy => "buy",
            Dir::Trade => "trade",
        }
    }

    fn of(word: &str) -> Option<Dir> {
        match word {
            "wts" | "selling" => Some(Dir::Sell),
            "wtb" | "buying" => Some(Dir::Buy),
            "wtt" | "trading" => Some(Dir::Trade),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Offer {
    pub dir: Dir,
    /// The item page's own spelling.
    pub item: String,
    pub tier: u32,
    pub qty: Option<u32>,
    /// As stated, in platinum: per unit when `each`, else for the whole `qty`.
    pub price_pp: Option<f64>,
    pub each: bool,
    /// False when reading it took a guess: the line offers another price or count after `or`, the
    /// price has no unit, a second price stands right after the first ("4k - 5k"), or a count over
    /// one and a price come with neither `each` nor `for` (the lot, or each?). Such an offer is
    /// listed but never counted (owner, 2026-10-13: a wrong count is worse than a missing one).
    pub sure: bool,
}

impl Offer {
    /// Platinum per unit: a stated total over a stated count is divided.
    pub fn unit_pp(&self) -> Option<f64> {
        match (self.price_pp, self.qty) {
            (Some(p), Some(q)) if !self.each && q > 0 => Some(p / f64::from(q)),
            (p, _) => p,
        }
    }
}

const SEPARATORS: &[&str] = &["|", "/", ",", ";", ":", "!", "-", "(", ")"];
const FILLERS: &[&str] = &[
    "a", "an", "the", "my", "some", "few", "any", "your", "of", "for", "and", "or", "&",
];

struct Parser<'a> {
    t: Vec<Tok>,
    ix: &'a ItemIndex,
    out: Vec<Offer>,
    /// The token each offer in `out` began at, for [`mark_guesses`].
    starts: Vec<usize>,
    dir: Option<Dir>,
    lead_price: Option<f64>,
    /// `lead_price` stood before "for", so it prices the one item after it ("5k for A, B 3k").
    lead_once: bool,
    /// `lead_price` has no unit, so the offers it prices are a guess.
    lead_bare: bool,
    pending_qty: Option<u32>,
    /// Index into `out` of the offer the next tier, count or price belongs to.
    last: Option<usize>,
    /// May an item name start here.
    fresh: bool,
    /// May one start anywhere: the message's words already say what it does ([`parse_spoken`]).
    anywhere: bool,
    /// The price on `last` was stated after it, so a tier that follows starts the next tier's offer.
    priced_here: bool,
    /// The offer in `out` a price was last stated on, and the token just past that price.
    price_end: Option<(usize, usize)>,
}

impl<'a> Parser<'a> {
    fn item_at(&self, i: usize) -> Option<(String, usize)> {
        let max = self.ix.max_words.min(self.t.len().saturating_sub(i));
        (1..=max).rev().find_map(|w| {
            let words: Vec<&str> = self.t[i..i + w].iter().map(|x| x.n.as_str()).collect();
            let phrase = words.join(" ");
            let phrase = phrase.trim();
            if w == 1 && phrase.len() < 4 {
                return None;
            }
            self.ix.get(phrase).map(|name| (name.clone(), w))
        })
    }

    fn try_dir(&mut self, i: usize) -> Option<usize> {
        let opens = i == 0 || self.t[..i].iter().all(|x| x.n.is_empty());
        // "paying 15k for X" is a buy, but only as the opening word: after "WTB X." it is the price.
        let paying = opens && matches!(self.t[i].n.as_str(), "paying" | "offering");
        let d = if paying {
            Dir::Buy
        } else {
            Dir::of(&self.t[i].n)?
        };
        let acronym = self.t[i].n.starts_with("wt");
        let after_sep = i > 0 && [",", ".", "|", "/"].contains(&self.t[i - 1].raw.as_str());
        if !(opens || acronym || after_sep) {
            return None;
        }
        self.dir = Some(d);
        self.last = None;
        self.lead_price = None;
        self.fresh = true;
        Some(i + 1)
    }

    fn try_skip(&mut self, i: usize) -> Option<usize> {
        let tok = &self.t[i];
        if FILLERS.contains(&tok.n.as_str()) {
            return Some(i + 1);
        }
        if SEPARATORS.contains(&tok.raw.as_str()) || tok.n.is_empty() {
            self.fresh = true;
            return Some(i + 1);
        }
        None
    }

    fn try_item(&mut self, i: usize, dir: Dir) -> Option<usize> {
        if !self.fresh && !self.anywhere && !self.at_scroll(i) {
            return None;
        }
        let (item, used) = self.item_at(i)?;
        if self.is_purpose(i, dir) {
            return Some(i + used);
        }
        self.priced_here = false;
        let lead = self.lead_price;
        if self.lead_once {
            self.lead_price = None;
        }
        self.out.push(Offer {
            dir,
            item,
            tier: 0,
            qty: self.pending_qty.take(),
            price_pp: lead,
            each: lead.is_some(),
            sure: lead.is_none() || !self.lead_bare,
        });
        self.starts.push(i);
        self.last = Some(self.out.len() - 1);
        Some(i + used)
    }

    /// `Spell:` or `Song:` starts a name wherever it stands ("WTS a nice Spell: Torpor").
    fn at_scroll(&self, i: usize) -> bool {
        matches!(self.t[i].n.as_str(), "spell" | "song")
            && self.t.get(i + 1).is_some_and(|x| x.raw == ":")
    }

    /// "Book of Scale for Fiery Avenger 5k", "jewelry kit for White Dragonscale Cloak": an item after
    /// "for" names what the offer is for, not a second offer. Not in a barter, nor after a price
    /// ("paying 15k for X") or "trade for X".
    fn is_purpose(&self, i: usize, dir: Dir) -> bool {
        if dir == Dir::Trade || i < 2 || self.t[i - 1].n != "for" {
            return false;
        }
        // A price ends right before "for": `15k`, `400 plat`, `10 000 pp`.
        let priced = (1..=3).any(|span| {
            i > span && price_at(&self.t, i - 1 - span).is_some_and(|(_, used)| used == span)
        });
        let before = self.t[i - 2].n.as_str();
        !priced && !matches!(before, "trade" | "wtt" | "trading" | "swap")
    }

    fn next_tier_offer(&self, i: usize) -> bool {
        let after_sep = i > 0 && SEPARATORS.contains(&self.t[i - 1].raw.as_str());
        let after_price = (1..=3).any(|span| {
            i >= span && price_at(&self.t, i - span).is_some_and(|(_, used)| used == span)
        });
        (after_sep || after_price) && price_at(&self.t, i + 1).is_some()
    }

    /// `+4` or `4+` sets the tier; `x2` or `2x` the count; `each` marks the price per unit.
    fn try_modifier(&mut self, i: usize) -> Option<usize> {
        static TIER: OnceLock<Regex> = OnceLock::new();
        static QTY: OnceLock<Regex> = OnceLock::new();
        let raw = self.t[i].raw.as_str();
        if let Some(c) = re(&TIER, r"^(?:\+(\d{1,2})|(\d{1,2})\+)$").captures(raw) {
            let mut last = self.last?;
            let tier = c.get(1).or(c.get(2))?.as_str().parse().ok()?;
            // "+7 20k, +6 11k": a priced tier is done, so a tier after a separator or a price, with a
            // price of its own next, is the same item's next offer. Any other tier after the price
            // ("can make up to +5!", "2k if buying 3+") says nothing about this offer.
            if self.priced_here {
                if !self.next_tier_offer(i) {
                    return Some(i + 1);
                }
                let next = Offer {
                    tier,
                    qty: None,
                    price_pp: None,
                    each: false,
                    ..self.out[last].clone()
                };
                self.out.push(next);
                self.starts.push(i);
                last = self.out.len() - 1;
                self.last = Some(last);
                self.priced_here = false;
            }
            self.out[last].tier = tier;
            self.fresh = true;
            return Some(i + 1);
        }
        if let Some(c) = re(&QTY, r"(?i)^(?:x(\d+)|(\d+)x)$").captures(raw) {
            let qty = c.get(1).or(c.get(2))?.as_str().parse().ok();
            // `6k 100x Deepwater Ink`: a count right before a name, once the item before it is
            // priced (or there is none), counts that next item. `Jacinthx16, Black Sapphire`
            // keeps the count on the unpriced item it follows.
            if self.item_at(i + 1).is_some() && (self.last.is_none() || self.priced_here) {
                self.pending_qty = qty;
            } else if let Some(last) = self.last {
                self.out[last].qty = qty;
            }
            self.fresh = true;
            return Some(i + 1);
        }
        if matches!(self.t[i].n.as_str(), "each" | "ea" | "per") {
            if let Some(last) = self.last {
                self.out[last].each = true;
            }
            return Some(i + 1);
        }
        None
    }

    fn try_price(&mut self, i: usize, dir: Dir) -> Option<usize> {
        let (pp, used) = price_at(&self.t, i)?;
        let bare = used == 1 && self.t[i].raw.bytes().all(|b| b.is_ascii_digit());
        if bare {
            if let Some(verdict) = self.bare_number(i) {
                return verdict;
            }
        }
        self.fresh = true;
        if dir != Dir::Trade {
            self.apply_price(pp, i, dir);
        }
        Some(i + used)
    }

    /// A number with no `k`, `pp` or coin: `Some` when it is no price here (the inner value is
    /// where to go on, `None` when it is an unread word), `None` when it is one.
    fn bare_number(&mut self, i: usize) -> Option<Option<usize>> {
        let each_next = self
            .t
            .get(i + 1)
            .is_some_and(|x| matches!(x.n.as_str(), "each" | "ea" | "per"));
        if !self.fresh && !each_next && self.item_at(i + 1).is_none() || self.words_follow(i) {
            return Some(None);
        }
        // "Bone Chips 580, 10p each", "ssoy 4, 1k": the price with a unit is the price.
        if self.unit_price_follows(i) {
            return Some(Some(i + 1));
        }
        // "Deepwater Ink 40 100 each": the first number counts, the second prices each.
        if self.count_before_each(i) {
            return Some(Some(i + 1));
        }
        self.fresh = true;
        self.try_count(i).then_some(Some(i + 1))
    }

    /// "6 left", "2 black saphires": a bare number before a word that is no item and no price word
    /// counts something, so it prices nothing.
    fn words_follow(&self, i: usize) -> bool {
        let Some(next) = self.t.get(i + 1) else {
            return false;
        };
        let word = next
            .n
            .chars()
            .next()
            .is_some_and(|c| c.is_ascii_alphabetic());
        word && !AFTER_BARE_PRICE.contains(&next.n.as_str()) && self.item_at(i + 1).is_none()
    }

    fn count_before_each(&mut self, i: usize) -> bool {
        let bare = |x: &Tok| !x.raw.is_empty() && x.raw.bytes().all(|b| b.is_ascii_digit());
        let shape = self.t.get(i + 1).is_some_and(bare)
            && self
                .t
                .get(i + 2)
                .is_some_and(|x| matches!(x.n.as_str(), "each" | "ea" | "per"));
        let Some(last) = self.last.filter(|_| shape) else {
            return false;
        };
        self.out[last].qty = self.t[i].raw.parse().ok();
        true
    }

    fn unit_price_follows(&self, i: usize) -> bool {
        self.t.get(i + 1).is_some_and(|x| x.raw == ",")
            && price_at(&self.t, i + 2).is_some_and(|(_, used)| {
                self.t[i + 2..i + 2 + used]
                    .iter()
                    .any(|x| x.raw.bytes().any(|b| b.is_ascii_alphabetic()))
            })
    }

    /// A bare number that counts rather than prices: before an item ("WTS 400 Fruit 30k"), or
    /// before "for" and a price ("Bone Chips 1000 for 10k"); "250 for diamonds" is a price.
    fn try_count(&mut self, i: usize) -> bool {
        if self.item_at(i + 1).is_some() {
            self.pending_qty = self.t[i].raw.parse().ok();
            return true;
        }
        let for_price =
            self.t.get(i + 1).is_some_and(|x| x.n == "for") && self.item_at(i + 2).is_none();
        match (for_price, self.last) {
            (true, Some(last)) => {
                self.out[last].qty = self.t[i].raw.parse().ok();
                true
            }
            _ => false,
        }
    }

    /// The price starting at `at`: for the item before it, or with `each` after it or `paying`
    /// before it, for every unpriced item before it ("A +5/B +5 paying 4k").
    fn apply_price(&mut self, pp: f64, at: usize, dir: Dir) {
        let (_, used) = price_at(&self.t, at).unwrap_or((pp, 1));
        let bare = bare_at(&self.t, at, used);
        let each = self
            .t
            .get(at + used)
            .is_some_and(|x| matches!(x.n.as_str(), "each" | "ea" | "per"))
            || (at > 0 && matches!(self.t[at - 1].n.as_str(), "paying" | "offering"));
        // A price before "for" and an item prices that item, wherever it stands: "paying 15k for
        // A", "400 plat for black sapphires and 250 for diamonds". "3k for both" stays with the
        // item before it.
        let for_item = self.t.get(at + used).is_some_and(|x| x.n == "for")
            && self.item_at(at + used + 1).is_some();
        if for_item {
            self.lead_price = Some(pp);
            self.lead_once = true;
            self.lead_bare = bare;
            return;
        }
        let Some(last) = self.last else {
            // A price before any item: "3k each: A | B".
            if each {
                self.lead_price = Some(pp);
                self.lead_once = false;
                self.lead_bare = bare;
            }
            return;
        };
        if self.out[last].price_pp.is_some() {
            self.own_after_lead(last, pp, at);
            self.second_price(last, pp, at, at + used);
            return;
        }
        for (k, o) in self.out.iter_mut().enumerate() {
            let backfill = each && o.price_pp.is_none() && o.dir == dir;
            if k == last || backfill {
                self.priced_here |= k == last;
                o.price_pp = Some(pp);
                o.each |= each;
                o.sure &= !bare;
            }
        }
        self.price_end = Some((last, at + used));
    }

    /// "WTS 3k each: A | B | C 10k", "paying 15k for A 20k": an item a price BEFORE it priced (a
    /// lead, so `priced_here` is false) states a different price of its own right after its name,
    /// with nothing but a tier, a count or a separator between. Which one holds cannot be read, so
    /// that item is listed with no price and the line beneath it (owner, 2026-11-23: "if it's a
    /// weird non-formal scenario you can list the item as being sold or requested but just put no
    /// price, and show the line below"). The other items keep the lead. Words between leave the
    /// price to something else, as in [`Self::second_price`]; the lead's own price again is no
    /// second price.
    fn own_after_lead(&mut self, last: usize, pp: f64, at: usize) {
        let start = self.starts[last];
        let end = self.item_at(start).map_or(at + 1, |(_, w)| start + w);
        let right_after = end <= at && self.t[end..at].iter().all(no_word);
        if !self.priced_here && right_after && self.out[last].price_pp != Some(pp) {
            self.out[last].sure = false;
        }
    }

    /// A second, different price right after the first, with nothing but a separator, "to" or
    /// "now" between ("4k - 5k", "6k now 5k", "A / B 5k / 6k"): which one holds is a guess, so the
    /// offer is listed, not counted. Any other word between leaves the offer as it was: that price
    /// belongs to something else, often an item no page names ("A 5k, some other thing 6k"). So
    /// does a second price that says what it is for ("2500pp, 2000pp for multiples", 24 offers on
    /// the owner's log, 2026-11-19): the first is the price of one. `at..end` is the second price.
    fn second_price(&mut self, last: usize, pp: f64, at: usize, end: usize) {
        let right_after = self.price_end.is_some_and(|(k, first_end)| {
            k == last
                && first_end <= at
                && self.t[first_end..at].iter().all(|x| {
                    SEPARATORS.contains(&x.raw.as_str()) || matches!(x.n.as_str(), "to" | "now")
                })
        });
        let conditional = self
            .t
            .get(end)
            .is_some_and(|x| matches!(x.n.as_str(), "for" | "if"));
        if right_after && !conditional && self.out[last].price_pp != Some(pp) {
            self.out[last].sure = false;
        }
    }

    fn step(&mut self, i: usize) -> Option<usize> {
        if let Some(next) = self.try_dir(i) {
            return Some(next);
        }
        let Some(dir) = self.dir else {
            return self.t[i].n.is_empty().then_some(i + 1);
        };
        let next = self
            .try_skip(i)
            .or_else(|| self.try_item(i, dir))
            .or_else(|| self.try_modifier(i))
            .or_else(|| self.try_price(i, dir));
        Some(next.unwrap_or_else(|| {
            self.fresh = false;
            i + 1
        }))
    }
}

/// Every offer in one chat message. Empty when it does not open with a direction. `tier_cap` is the
/// item tier cap on the line's own day (`bazaar_words::item_tier_cap`): +10, then +11 from Kunark.
pub fn parse_trade(msg: &str, ix: &ItemIndex, tier_cap: u32) -> Vec<Offer> {
    parse(msg, ix, tier_cap, None)
}

/// The same reading of a message whose words already said it offers what it names ("free", "anyone
/// need"), so it needs no direction and a name may start anywhere. Every offer is a [`Dir::Sell`]
/// unless the message turns to another direction.
pub fn parse_spoken(msg: &str, ix: &ItemIndex, tier_cap: u32) -> Vec<Offer> {
    parse(msg, ix, tier_cap, Some(Dir::Sell))
}

fn parse(msg: &str, ix: &ItemIndex, tier_cap: u32, dir: Option<Dir>) -> Vec<Offer> {
    let whole = parse_tokens(tokens(msg, false, tier_cap), ix, dir);
    // Two item links pasted back to back ("Stonemelder's BandFleeting Quiver") read apart, kept
    // only when that finds more; "StoneMelders Band" is one item either way.
    if !unglued(msg).eq(msg) {
        let apart = parse_tokens(tokens(msg, true, tier_cap), ix, dir);
        if apart.len() > whole.len() {
            return apart;
        }
    }
    whole
}

fn parse_tokens(t: Vec<Tok>, ix: &ItemIndex, dir: Option<Dir>) -> Vec<Offer> {
    let mut p = Parser {
        t,
        ix,
        out: Vec::new(),
        starts: Vec::new(),
        dir,
        lead_price: None,
        lead_once: false,
        lead_bare: false,
        pending_qty: None,
        last: None,
        fresh: true,
        anywhere: dir.is_some(),
        priced_here: false,
        price_end: None,
    };
    let mut i = 0;
    while i < p.t.len() {
        match p.step(i) {
            Some(next) => i = next,
            None => break,
        }
    }
    mark_guesses(&p.t, &mut p.out, &p.starts);
    p.out
}

#[cfg(test)]
#[path = "bazaar_rules_tests.rs"]
mod rules_tests;
