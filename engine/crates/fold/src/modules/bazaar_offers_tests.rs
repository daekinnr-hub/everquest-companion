//! Offers of spell scrolls in ordinary chat: what is one, what it is offered for, and what is not.
//! The lines are real ones from the owner's and Malkil's logs, speakers left out.

use super::{scroll_index, scroll_offers, Deal};

fn read(msg: &str) -> Vec<(String, Deal, Option<f64>)> {
    let items = ["Rain Caller", "Cloak of Flames", "Distillate of Clarity VI"];
    let spells = [
        "Call of Flame",
        "Spirit of the Howler",
        "Spirit of Khati Sha",
        "Emissary of Thule",
        "Clarity II",
        "Recant Magic",
        "Vocarate: Fire",
        "Vocarate: Air",
        "Aegis of Ro",
        "Banishment",
        "Envenomed Bolt",
        "Touch of Night",
        "Blessed Armor of the Risen",
        "Gangrenous Touch of Zum`uul",
        "Selo's Accelerando",
    ];
    let ix = scroll_index(
        items.iter().map(|s| (*s).to_string()).collect(),
        spells.into_iter(),
    );
    (scroll_offers(msg, &ix).into_iter())
        .map(|o| (o.spell, o.deal, o.price))
        .collect()
}

fn one(spell: &str, deal: Deal, price: Option<f64>) -> Vec<(String, Deal, Option<f64>)> {
    vec![(spell.to_string(), deal, price)]
}

#[test]
fn a_sale_names_its_scrolls_and_a_plain_price() {
    assert_eq!(
        read("wts Spell: Spirit of the Howler 70k"),
        one("Spirit of the Howler", Deal::Sale, Some(70_000.0))
    );
    assert_eq!(
        read("WTS Rain Caller +2 11k / Spell: Call of Flame 9k"),
        one("Call of Flame", Deal::Sale, Some(9_000.0))
    );
    let names = |m: &str| read(m).into_iter().map(|o| (o.0, o.2)).collect::<Vec<_>>();
    assert_eq!(
        names("wts Spell: Spirit of Khati Sha / Spell: Emissary of Thule"),
        [
            ("Spirit of Khati Sha".into(), None),
            ("Emissary of Thule".into(), None)
        ]
    );
    assert_eq!(
        names("selling Spell: Clarity II and Spell: Recant Magic way cheaper in AH than others"),
        [("Clarity II".into(), None), ("Recant Magic".into(), None)]
    );
    assert_eq!(
        names("WTS Spell: Vocarate: Fire and Spell: Vocarate: Air much cheaper than AH"),
        [
            ("Vocarate: Fire".into(), None),
            ("Vocarate: Air".into(), None)
        ]
    );
    assert_eq!(
        read("Spell: Banishment for sale 5k"),
        one("Banishment", Deal::Sale, Some(5_000.0))
    );
    assert_eq!(
        read("anyone want Spell: Banishment for 2k?"),
        one("Banishment", Deal::Sale, Some(2_000.0))
    );
    assert_eq!(
        read("WTS a nice Song: Selo`s Accelerando 500p"),
        one("Selo's Accelerando", Deal::Sale, Some(500.0))
    );
    // A price with no unit is a guess, so it is not said.
    assert_eq!(
        read("WTS Spell: Banishment 500"),
        one("Banishment", Deal::Sale, None)
    );
}

#[test]
fn a_giveaway_is_free() {
    for msg in [
        "FREE Spell: Banishment",
        "Free x2 Spell: Banishment",
        "Spell: Banishment free to first tell",
        "giving away Spell: Banishment",
        "have 2 Spell: Banishment to give away",
        "Spell: Banishment first tell",
        "anyone need Spell: Banishment? its free",
        "Spell: Banishment still up for grabs",
    ] {
        assert_eq!(read(msg), one("Banishment", Deal::Free, None), "{msg}");
    }
}

#[test]
fn anyone_need_is_an_offer_for_something_unsaid() {
    for msg in [
        "anyone want Spell: Envenomed Bolt lvl 49 shammy/lvl 50 necro, i bought by accident",
        "Spell: Envenomed Bolt if anyone needs",
        "any shm need Spell: Envenomed Bolt",
        "who wants Spell: Envenomed Bolt",
        "anyone want to buy Spell: Envenomed Bolt?",
    ] {
        assert_eq!(
            read(msg),
            one("Envenomed Bolt", Deal::Unsaid, None),
            "{msg}"
        );
    }
}

#[test]
fn a_sale_and_a_giveaway_in_one_line_are_not_mixed_up() {
    assert_eq!(
        read("WTS Spell: Call of Flame 9k / free Spell: Banishment"),
        [
            ("Call of Flame".to_string(), Deal::Sale, Some(9_000.0)),
            ("Banishment".to_string(), Deal::Unsaid, None)
        ]
    );
}

#[test]
fn a_wanted_scroll_is_never_an_offer() {
    for msg in [
        "Paying 100k for Spell: Blessed Armor of the Risen",
        "WTB Spell: Banishment 5k",
        "WTB CLR Spells: Blessed Armor of the Risen, Aego/Blessing of Aego paying 150k each",
        "Hey there, would you take 25k for, Spell: Gangrenous Touch of Zum`uul",
        "anyone have Spell: Banishment for sale?",
        "anyone selling Spell: Banishment?",
        "does anyone have a free Spell: Banishment",
        "any friends out there with a free Spell: Banishment?",
        "any Spell: Banishment for sale?",
        "still have Spell: Banishment for sale?",
        "LF Spell: Banishment, will pay",
        "looking for Spell: Banishment",
        "i need Spell: Banishment, anyone giving it away?",
        "please send me free Spell: Banishment",
        "can i have Spell: Banishment for free",
        "anyone want to trade Spell: Banishment for Spell: Aegis of Ro",
        "ill take any Spell: Banishment no one wants",
    ] {
        assert!(read(msg).is_empty(), "{msg}: {:?}", read(msg));
    }
}

#[test]
fn a_link_with_no_offer_word_is_talk() {
    for msg in [
        "Spell: Banishment",
        "woot! Spell: Banishment",
        "Is this a bug? Spell: Banishment",
        "Spell: Banishment 10k",
        "this spell on the vendors? Spell: Banishment",
        "found Spell: Banishment for sale in Firiona Vie",
        "dont feel free to sell Spell: Banishment",
        "Greetings, Genektik. You look like you could use a Spell: Banishment.",
        "That'll be 5 silver 1 copper per Spell: Banishment.",
    ] {
        assert!(read(msg).is_empty(), "{msg}: {:?}", read(msg));
    }
}

/// A linked spell prints as its bare name ("Touch of Night X"), and potions carry spell names.
#[test]
fn only_the_item_name_is_a_scroll() {
    for msg in [
        "buying Touch of Night",
        "free Touch of Night X",
        "WTS Distillate of Clarity VI 500p a stack",
        "WTS Potions! Clarity II, Haste",
        "free Spell: Not A Spell Anybody Knows",
    ] {
        assert!(read(msg).is_empty(), "{msg}: {:?}", read(msg));
    }
}
