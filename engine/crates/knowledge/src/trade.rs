//! `knowledge.trade` — which spell scrolls one chat message offers, read by the Bazaar's parser
//! (`fold::modules::bazaar_offers`) against this corpus's items and the spell catalog.

use crate::Corpus;
use fold::knowledge::Knowledge;
use fold::modules::bazaar_offers::{add_scroll, scroll_index, scroll_offers, ScrollOffer};
use std::sync::PoisonError;

impl Corpus {
    /// The name list is built on the first message asked about: a player nobody offers a scroll to
    /// never pays for it. `spells` are the player's own file's names for spells the catalog lacks;
    /// each is kept once told, since the file is the same for the life of an install.
    #[must_use]
    pub fn offered_scrolls(&self, message: &str, spells: &[String]) -> Vec<ScrollOffer> {
        let mut held = (self.trade_names.lock()).unwrap_or_else(PoisonError::into_inner);
        let names = held.get_or_insert_with(|| {
            let db = eqlog::spelldb::shared();
            scroll_index(self.item_names(), db.spells.iter().map(|s| s.name.as_str()))
        });
        for spell in spells {
            add_scroll(names, spell);
        }
        scroll_offers(message, names)
    }
}

#[cfg(test)]
mod tests {
    use crate::Corpus;
    use fold::modules::bazaar_offers::Deal;

    #[test]
    fn a_scroll_is_read_among_the_real_items() {
        let corpus = Corpus::new();
        let read = |m: &str| {
            let offers = corpus.offered_scrolls(m, &[]);
            let rows = offers.into_iter().map(|o| (o.spell, o.deal, o.price));
            rows.collect::<Vec<_>>()
        };
        assert_eq!(
            read("WTS Rain Caller +2 11k / Spell: Call of Flame 9k"),
            [("Call of Flame".to_string(), Deal::Sale, Some(9000.0))]
        );
        // A price after an item is the item's own, never the scroll's.
        assert_eq!(
            read("WTS Spell: Call of Flame, Rain Caller +2 11k"),
            [("Call of Flame".to_string(), Deal::Sale, None)]
        );
        assert!(read("WTB Spell: Call of Flame 9k").is_empty());
        assert!(read("WTS Distillate of Clarity VI 500p a stack").is_empty());
    }

    /// A spell the committed catalog lacks, named by the player's own spell file.
    #[test]
    fn a_spell_only_the_players_file_has_is_read_once_told() {
        let corpus = Corpus::new();
        let msg = "WTS Spell: Wind of Nobody Knows 5k";
        assert!(corpus.offered_scrolls(msg, &[]).is_empty());
        let told = corpus.offered_scrolls(msg, &["Wind of Nobody Knows".to_string()]);
        assert_eq!(told.len(), 1);
        assert_eq!(told[0].spell, "Wind of Nobody Knows");
        assert_eq!(told[0].price, Some(5000.0));
    }
}
