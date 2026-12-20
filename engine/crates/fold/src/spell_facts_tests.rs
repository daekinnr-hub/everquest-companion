//! `spell_facts.rs`'s tests: the landing-message shapes the miner keeps or refuses, the duration
//! categories, the committed catalog's category counts, and the other-suffix test.

use super::*;

/// The two shapes the mining rule exists to tell apart.
#[test]
fn a_landing_message_is_about_you_and_carries_no_numbers() {
    assert!(looks_landing_message(
        "The symbol of Pinzarn flashes before your eyes."
    ));
    assert!(looks_landing_message("You feel much faster."));
    // A mob-subject line names nobody — combat spam, refused.
    assert!(!looks_landing_message("A revenant staggers."));
    // Numbers are damage/heal lines.
    assert!(!looks_landing_message(
        "You have taken 12 points of damage."
    ));
    // No terminal period, and too short.
    assert!(!looks_landing_message("You feel much faster"));
    assert!(!looks_landing_message("You."));
    // The casting-system family.
    assert!(!looks_landing_message("Your spell is interrupted."));
    assert!(!looks_landing_message("You have entered the wastes."));
    // A `by`/`from` marker is a combat sentence however it is dressed.
    assert!(!looks_landing_message("You are healed by your pet."));
}

/// System, UI and item lines a repeated nuke pairs with (2026-12-05), and the real landings
/// beside them that must stay minable.
#[test]
fn a_system_ui_or_item_line_is_never_a_spell_message() {
    for line in [
        "Your faction standing with Ring of Scale could not possibly get any better.",
        "Your Signet Ring of Fizzle (Exaltation) flickers with a pale light.",
        "Your Moonstone Band (Exaltation) pulses with light as your vision sharpens.",
        "Your Robe of Tests (Exaltation) begins to shine.",
        "Your Lockjaw Hide Vest sparkles.",
        "Your pet's will is not sufficient to command its weapon.",
        "Your will is not sufficient to command this weapon.",
        "You no longer have a target.",
        "A sand golem's magical skin absorbs the damage of YOUR flames.",
        "You have scrounged up Roots.",
        "You take a bite out of your Berries.",
        "Kedge Keep is now available to you.",
        "You earned a refund of your instance charge.",
        "You begin to change your stance.",
        "You avoid the stunning blow.",
        "You remain stunned, but another stun fails to take hold.",
        "Your Harmony of Nature VI spell has worn off of a sand golem.",
        "Your pet's Instill spell has worn off.",
        "Your Shield of Lava spell has worn off.",
    ] {
        assert!(never_a_spell_message(line), "{line}");
        assert!(!looks_landing_message(line), "{line}");
    }
    for line in [
        "Your hand begins to glow.",
        "Your technique becomes flawless.",
        "You reel from a stunning blow.",
        "Your skin shimmers.",
        "You feel much faster.",
        "Your skin stops tingling.",
    ] {
        assert!(!never_a_spell_message(line), "{line}");
    }
}

/// The category is read off the effect list, so a DoT filed as `Detrimental` is still a DoT and
/// a mana-regen buff is never a HoT.
#[test]
fn a_duration_category_is_what_the_effect_list_says() {
    let dot = |e: &[&str]| {
        category_of(
            "Heat Blood",
            Some("Detrimental"),
            Nature::Detrimental,
            &e.iter().map(|x| x.to_string()).collect::<Vec<_>>(),
        )
    };
    assert_eq!(
        dot(&["Decrease Hitpoints by 17 per tick"]),
        DurationCategory::DotHot
    );
    // The wiki's other spellings of the same line.
    for line in [
        "Decreases health by 290 per tick",
        "Increase HP by 10 per tick",
        "Increases Hitpoints by 20 per tick",
        "Decrease Hit Points by 8 per tick",
    ] {
        assert_eq!(dot(&[line]), DurationCategory::DotHot, "{line}");
    }
    // Mana per tick stays a debuff line.
    assert_eq!(
        dot(&["Decrease Mana by 8 per tick"]),
        DurationCategory::Debuff
    );
    assert_eq!(
        dot(&["Decrease Attack Speed by 30%"]),
        DurationCategory::Debuff
    );
    // Counter bookkeeping alone never said what the spell does.
    assert_eq!(
        dot(&["Increase Curse Counter by 8"]),
        DurationCategory::Unstated
    );
    assert_eq!(dot(&[]), DurationCategory::Unstated);
    // A mana regen line is a buff, not a HoT.
    assert_eq!(
        category_of(
            "Clarity",
            Some("Beneficial"),
            Nature::Beneficial,
            &["Increase Mana by 4 per tick (L29) to 7 per tick (L60)".to_string()]
        ),
        DurationCategory::Buff
    );
    // The hold heads are anchored: a melee proc named for a stun is not a stun.
    assert_eq!(
        category_of(
            "Blessing of Steel",
            Some("Beneficial"),
            Nature::Beneficial,
            &["Add Melee Proc: Stunning Strike".to_string()]
        ),
        DurationCategory::Buff
    );
    assert_eq!(
        category_of(
            "Engulfing Roots",
            Some("Detrimental"),
            Nature::Detrimental,
            &["Root".to_string()]
        ),
        DurationCategory::CrowdControl
    );
}

/// The membership over the COMMITTED catalog. Every category keeps at least 90% of its
/// 2026-10-28 count, so a wiki delta that adds a spell or two stays green and a rule or scrape
/// that re-files a real share of a category goes red (owner, 2026-10-29: no exact corpus
/// counts). Single re-filings are pinned by name below, where a player would see them.
#[test]
fn the_committed_catalog_falls_into_known_category_counts() {
    let facts = SpellFacts::project(&eqlog::spelldb::shared());
    let mut counts = std::collections::BTreeMap::new();
    for row in facts.by_key.values() {
        if row.duration_ms.unwrap_or(0) > 0 {
            *counts.entry(format!("{:?}", row.category)).or_insert(0) += 1;
        }
    }
    let measured = [
        ("Buff", 494),
        ("CrowdControl", 91),
        ("Debuff", 124),
        ("DotHot", 202),
        ("ProcBuff", 1),
        ("Unstated", 4),
    ];
    // Every category counted is one of the six. A category measured at 10 rows or more keeps its
    // floor; ProcBuff (1) and Unstated (4) are too small for a share, so one wiki edit to one of
    // their spells must not read as "a category vanished" (Odium, the reported Unstated spell, is
    // pinned by name below).
    for category in counts.keys() {
        assert!(
            measured.iter().any(|(k, _)| k == category),
            "a category appeared: {category}"
        );
    }
    for (category, at) in measured {
        if at < 10 {
            continue;
        }
        let got = counts.get(category).copied().unwrap_or(0);
        assert!(
            got >= at * 9 / 10,
            "{category}: {got}, under 90% of the {at} measured"
        );
    }
    // Named re-filings: the wiki's `Root` line is crowd control, a per-tick health line a DoT,
    // and a familiar's long timer a buff.
    for (name, category) in [
        ("Greater Immobilize", DurationCategory::CrowdControl),
        ("Night Fire", DurationCategory::DotHot),
        ("Funeral Pyre of Kelador", DurationCategory::DotHot),
        ("Summon Familiar: Werewolf", DurationCategory::Buff),
    ] {
        assert_eq!(
            facts.get(&spell_canon_key(name)).map(|r| r.category),
            Some(category),
            "{name}"
        );
    }
    // The reported spell: its page lists a curse counter and no damage line, so the catalog
    // never says it ticks and it takes the conservative rate rather than a debuff's.
    assert_eq!(
        facts.get(&spell_canon_key("Odium")).map(|r| r.category),
        Some(DurationCategory::Unstated)
    );
}

/// The suffix tail test refuses a line that is only the suffix, which stops a bare wiki
/// sentence from being read as a named-target landing.
#[test]
fn the_other_suffix_test_needs_something_in_front_of_the_tail() {
    assert!(message_matches_other_suffix(
        "A goblin looks less aggressive.",
        "looks less aggressive."
    ));
    assert!(!message_matches_other_suffix(
        "looks less aggressive.",
        "looks less aggressive."
    ));
    assert!(message_matches_other_suffix(
        "A goblin's eyes glow.",
        "'s eyes glow."
    ));
}

/// The missing-buff reminder's group rule (owner, 2026-12-17): a group or area target covers you,
/// one target does not.
#[test]
fn a_group_or_area_target_lands_on_a_group_and_one_target_does_not() {
    for t in [
        "Group",
        "Group v1",
        "Group v2",
        "Party",
        "PB AE",
        "Targeted AE",
        "AE Bard",
        "PBAOE",
    ] {
        assert!(lands_on_group(t), "{t}");
    }
    for t in [
        "Single",
        "Self",
        "Pet",
        "Group Member",
        "Target Group Member or Self",
        "Single Friendly (or Self)",
    ] {
        assert!(!lands_on_group(t), "{t}");
    }
}
