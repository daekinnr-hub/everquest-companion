//! Spell ranks merged, apostrophes, scrolls, reward-chest tails, db keys, the loose fold and the
//! one-letter suggestion, on the parent test file's corpus (split out for the factoring bar,
//! 2026-12-06).

use super::*;

#[test]
fn a_spell_rank_merged_is_no_item_and_an_unknown_merge_is_a_fused_gap() {
    let mut m = module();
    // Real spells, as the merge line prints them: a rank, and a backtick where the catalog has an
    // apostrophe.
    feed(
        &mut m,
        1,
        json!({ "kind": "itemMerge", "item": "Odium IX", "tier": null }),
    );
    feed(
        &mut m,
        2,
        json!({ "kind": "itemMerge", "item": "Jaxan`s Jig o` Vigor V", "tier": null }),
    );
    assert!(rows(&m).is_empty());
    assert_eq!(
        m.snapshot()["state"]["seen"]["item"],
        json!(0),
        "a spell merged is not a name checked"
    );
    feed(
        &mut m,
        3,
        json!({ "kind": "itemMerge", "item": "Totally Made Up Thing +3", "tier": 3 }),
    );
    // A merge on Legends is a mote fusion, not a tradeskill (review 2026-10-19).
    assert_eq!(rows(&m), ["item Totally Made Up Thing x1 [fused]"]);
}

#[test]
fn a_backtick_and_an_apostrophe_are_one_name_and_the_row_keeps_the_log_spelling() {
    let mut m = module();
    feed(
        &mut m,
        1,
        json!({ "kind": "loot", "item": "10 Dose Ant`s Potion" }),
    );
    feed(
        &mut m,
        2,
        json!({ "kind": "castBegin", "spell": "Jaxan`s Jig o` Vigor V" }),
    );
    assert!(
        rows(&m).is_empty(),
        "the corpus spells both with an apostrophe"
    );
    assert_eq!(
        m.snapshot()["state"]["seen"],
        json!({ "item": 1, "mob": 0, "spell": 1, "merchant": 0, "notice": 0, "quest": 0 })
    );
    feed(
        &mut m,
        3,
        json!({ "kind": "loot", "item": "Teir`Dal Arcane Insignia" }),
    );
    feed(
        &mut m,
        4,
        json!({ "kind": "loot", "item": "Teir'Dal Arcane Insignia" }),
    );
    assert_eq!(rows(&m), ["item Teir`Dal Arcane Insignia x2 [looted]"]);
}

#[test]
fn a_scroll_is_known_by_its_spell_and_an_unknown_scroll_is_filed_whole() {
    let mut m = module();
    feed(
        &mut m,
        1,
        json!({ "kind": "loot", "item": "Spell: Odium IX", "source": "a nameless thing" }),
    );
    feed(
        &mut m,
        2,
        json!({ "kind": "purchase", "item": "Song: Jaxan`s Jig o` Vigor V", "npc": "Klok Koglin" }),
    );
    assert_eq!(
        rows(&m),
        ["mob a nameless thing x1 [dropped-by]"],
        "the scrolls' spells are in the catalog, so the scrolls are known"
    );
    assert_eq!(
        m.snapshot()["state"]["seen"]["item"],
        json!(2),
        "a known scroll is a name checked"
    );
    feed(
        &mut m,
        3,
        json!({ "kind": "itemReceived", "item": "Spell: Totally Made Up Spell", "via": "inventory" }),
    );
    assert_eq!(
        rows(&m),
        [
            "item Spell: Totally Made Up Spell x1 [received]",
            "mob a nameless thing x1 [dropped-by]"
        ]
    );
}

#[test]
fn a_reward_chest_tail_and_an_exaltation_tail_are_keyed_away() {
    let mut m = module();
    feed(
        &mut m,
        1,
        json!({ "kind": "loot", "item": "Bone Chips from Reward Chest", "count": 3 }),
    );
    feed(
        &mut m,
        2,
        json!({ "kind": "loot", "item": "Bone Chips (Exaltation)" }),
    );
    feed(
        &mut m,
        3,
        json!({ "kind": "loot", "item": "Bone Chips +2 (Exaltation)" }),
    );
    assert!(rows(&m).is_empty(), "the base is a known item");
    assert_eq!(
        m.snapshot()["state"]["seen"]["item"],
        json!(1),
        "one name, three spellings"
    );
    // An unknown base keeps the whole spelling, so the row says where it came from.
    feed(
        &mut m,
        4,
        json!({ "kind": "loot", "item": "Glowing Widget from Reward Chest" }),
    );
    assert_eq!(
        rows(&m),
        ["item Glowing Widget from Reward Chest x1 [looted]"]
    );
}

#[test]
fn a_known_item_is_known_by_the_db_key_not_the_page_title() {
    let mut m = module();
    feed(
        &mut m,
        1,
        json!({ "kind": "loot", "item": "Copper Ring", "source": "a nameless thing" }),
    );
    assert_eq!(
        rows(&m),
        ["mob a nameless thing x1 [dropped-by]"],
        "the page is `Copper Ring (Ring of Opolla)`"
    );
}

#[test]
fn the_loose_fold_matches_a_dropped_apostrophe_a_dash_a_comma_and_vs_and_nothing_more() {
    let mut m = module();
    feed(
        &mut m,
        1,
        json!({ "kind": "loot", "item": "Torn, Frost-Covered Book" }),
    );
    feed(
        &mut m,
        2,
        json!({ "kind": "loot", "item": "Song: Angstlichs Appalling Screech" }),
    );
    feed(
        &mut m,
        3,
        json!({ "kind": "loot", "item": "Spell: Elnericks Entombment of Ice" }),
    );
    feed(
        &mut m,
        4,
        json!({ "kind": "purchase", "item": "Spell: Garrisons Mighty Mana Shock", "npc": "Klok Koglin" }),
    );
    feed(
        &mut m,
        5,
        json!({ "kind": "loot", "item": "Spell: Illusion: Half-Elf" }),
    );
    feed(
        &mut m,
        6,
        json!({ "kind": "loot", "item": "Spell: Invisibility versus Undead" }),
    );
    feed(
        &mut m,
        7,
        json!({ "kind": "castBegin", "spell": "Elnericks Entombment of Ice" }),
    );
    feed(
        &mut m,
        8,
        json!({ "kind": "itemMerge", "item": "Garrisons Mighty Mana Shock II" }),
    );
    assert!(
        rows(&m).is_empty(),
        "every one is a loose match: {:?}",
        rows(&m)
    );
    assert_eq!(m.snapshot()["state"]["seen"]["item"], json!(6));
    feed(
        &mut m,
        9,
        json!({ "kind": "loot", "item": "Glowing Widget" }),
    );
    feed(
        &mut m,
        10,
        json!({ "kind": "loot", "item": "Spell: Totally Made Up" }),
    );
    assert_eq!(
        rows(&m),
        [
            "item Glowing Widget x1 [looted]",
            "item Spell: Totally Made Up x1 [looted]"
        ]
    );
}

fn suggest_of(m: &GapsModule, name: &str) -> Value {
    m.snapshot()["state"]["rows"]
        .as_array()
        .expect("rows")
        .iter()
        .find(|r| r["name"] == name)
        .map(|r| r["suggest"].clone())
        .expect("the row")
}

#[test]
fn a_name_one_character_from_one_known_name_suggests_that_page_and_nothing_else_does() {
    let mut m = module();
    feed(
        &mut m,
        1,
        json!({ "kind": "loot", "item": "Teir`Dal Arcane Insignia" }),
    );
    feed(
        &mut m,
        2,
        json!({ "kind": "loot", "item": "Glowing Widget" }),
    );
    feed(
        &mut m,
        3,
        json!({ "kind": "castBegin", "spell": "Elnericks Entombment of Ise" }),
    );
    assert_eq!(
        suggest_of(&m, "Teir`Dal Arcane Insignia"),
        json!({ "name": "Tier'Dal Arcane Insignia", "page": "Tier'Dal Arcane Insignia", "distance": 1 })
    );
    assert_eq!(
        suggest_of(&m, "Glowing Widget"),
        Value::Null,
        "far from everything"
    );
    assert_eq!(
        suggest_of(&m, "Elnericks Entombment of Ise"),
        json!({ "name": "Elnerick's Entombment of Ice", "page": "Elnerick's Entombment of Ice", "distance": 1 })
    );
}

#[test]
fn a_doubtful_suggestion_is_silence() {
    let mut m = module();
    // One off from both Bone Chips and Bone Chops: not unique.
    feed(&mut m, 1, json!({ "kind": "loot", "item": "Bone Chaps" }));
    // Two off from Bone Chips, and ten characters is too short for two.
    feed(&mut m, 2, json!({ "kind": "loot", "item": "Bane Chaps" }));
    // One off from Bone Chips but a word more: not the same shape.
    feed(&mut m, 3, json!({ "kind": "loot", "item": "Bone Chip s" }));
    assert_eq!(suggest_of(&m, "Bone Chaps"), Value::Null);
    assert_eq!(suggest_of(&m, "Bane Chaps"), Value::Null);
    assert_eq!(suggest_of(&m, "Bone Chip s"), Value::Null);
}

#[test]
fn one_substituted_letter_in_a_short_name_is_a_different_word_but_a_dropped_letter_is_not() {
    let mut m = module();
    feed(&mut m, 1, json!({ "kind": "loot", "item": "Bat Meat" }));
    feed(
        &mut m,
        2,
        json!({ "kind": "loot", "item": "Giant Scarab Egg Sac" }),
    );
    feed(
        &mut m,
        3,
        json!({ "kind": "loot", "item": "Desecrated Kejaar Tatem" }),
    );
    assert_eq!(
        suggest_of(&m, "Bat Meat"),
        Value::Null,
        "a real item, one letter from Rat Meat"
    );
    assert_eq!(
        suggest_of(&m, "Giant Scarab Egg Sac"),
        json!({ "name": "Giant Scarab Egg Sack", "page": "Giant Scarab Egg Sack", "distance": 1 })
    );
    assert_eq!(
        suggest_of(&m, "Desecrated Kejaar Tatem"),
        json!({ "name": "Desecrated Kejaar Totem", "page": "Desecrated Kejaar Totem", "distance": 1 }),
        "a substitution counts in a long name"
    );
}
