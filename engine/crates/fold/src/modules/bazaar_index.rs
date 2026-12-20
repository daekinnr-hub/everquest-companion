//! The item names [`super::bazaar_parse`] reads trade chat against, each under the spellings chat gives it.

use super::bazaar_words::{loose, tokens, unglued, KUNARK_ITEM_TIER_CAP};
use std::collections::HashMap;

/// Item names keyed by [`loose`] spelling.
#[derive(Default)]
pub struct ItemIndex {
    names: HashMap<String, String>,
    pub(super) max_words: usize,
}

impl ItemIndex {
    pub fn new(names: impl IntoIterator<Item = String>) -> Self {
        let mut ix = ItemIndex::default();
        for name in names {
            // Also as the chat's tokens spell it once a glued link is split (`Mc Vaxius`).
            for key in [loose(&name), loose(&unglued(&name))] {
                if key.len() < 3 {
                    continue;
                }
                ix.max_words = ix.max_words.max(key.split(' ').count());
                // Two pages one hyphen apart are one item; the game writes the hyphen
                // ("Slime Blood of Cazic-Thule"), and so do rows an archive already holds.
                let kept = ix.names.entry(key).or_insert_with(|| name.clone());
                if !kept.contains('-') && name.contains('-') {
                    kept.clone_from(&name);
                }
            }
        }
        ix
    }

    pub fn is_empty(&self) -> bool {
        self.names.is_empty()
    }

    /// `name` keyed by the very tokens chat makes of it, for one whose spelling [`tokens`] parts:
    /// `Spell: Call of Flame` is read as `Spell`, `:`, `Call` ... ([`super::bazaar_offers`]).
    pub fn add_as_spoken(&mut self, name: &str) {
        for split in [false, true] {
            let t = tokens(name, split, KUNARK_ITEM_TIER_CAP);
            let words: Vec<&str> = t.iter().map(|x| x.n.as_str()).collect();
            self.max_words = self.max_words.max(words.len());
            (self.names.entry(words.join(" "))).or_insert_with(|| name.to_string());
        }
    }

    /// Every name read as a scroll's, so the offer words can be measured on all the items people give
    /// away and sell, not on the handful of scrolls ([`super::bazaar_offers`]).
    #[cfg(test)]
    pub fn all_as_scrolls(mut self) -> Self {
        for name in self.names.values_mut() {
            *name = format!("Spell: {name}");
        }
        self
    }

    /// The name a phrase spells, allowing a plural `s` and a leading article.
    pub(super) fn get(&self, phrase: &str) -> Option<&String> {
        let unplural = phrase.strip_suffix('s').unwrap_or(phrase);
        let plural = format!("{phrase}s");
        let bare = ["a ", "an ", "the "]
            .iter()
            .find_map(|a| phrase.strip_prefix(a))
            .unwrap_or(phrase);
        self.names
            .get(phrase)
            .or_else(|| self.names.get(unplural))
            .or_else(|| self.names.get(&plural).filter(|_| phrase.contains(' ')))
            .or_else(|| self.names.get(bare))
    }
}
