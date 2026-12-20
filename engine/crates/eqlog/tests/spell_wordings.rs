//! The wording sweep of 2026-12-12 (`spellCorrectionsWording.ts`, after fork issue #30): the sentences
//! the game prints where the wiki words them differently. Each row is a line counted in the owner's or
//! a second player's log (names changed), the spell it belongs to, and the wiki's sentence for it.
use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use serde_json::Value;
use Line::{OnOther, OnYou, WearsOff};

#[derive(Clone, Copy, PartialEq)]
enum Line {
    OnYou,
    OnOther,
    WearsOff,
}

/// Spell, which of its sentences, the line the game prints, the wiki's wording of it.
#[rustfmt::skip]
const ROWS: &[(&str, Line, &str, &str)] = &[
    ("Ice Comet", OnYou, "Your skin is rent by massive shards of deadly ice.", "You feel your skin freeze."),
    ("Ice Comet", OnOther, "Orrinth's skin is rent by massive shards of deadly ice.", "Orrinth's skin freezes."),
    ("Frost Dagger", OnYou, "You stagger as a dagger of frost slams into you.", "You stagger as spirits of frost slam against you."),
    ("Frost Dagger", OnOther, "Orrinth staggers as a dagger of frost slams into them.", "Orrinth staggers as spirits of frost slam against them."),
    ("Frost Shard", OnYou, "You stagger as a frost shard slams against you.", "You stagger as spirits of frost slam against you."),
    ("Frost Shard", OnOther, "Orrinth staggers as a frost shard slams against them.", "Orrinth staggers as spirits of frost slam against them."),
    ("Supernova", OnOther, "Orrinth is immolated by flame.", "Orrinth is immolated in flame."),
    ("Flame Song of Ro", OnOther, "Orrinth is immolated by flame.", "Orrinth is immolated in flame."),
    ("Shield of Flame", OnYou, "You are enveloped by flame.", "You are enveloped in flame."),
    ("Inferno Shield", OnOther, "Orrinth is enveloped by flame.", "Orrinth is enveloped in flame."),
    ("Shield of Flame", OnOther, "Orrinth is enveloped by flame.", "Orrinth is enveloped in flame."),
    ("Shield of Lava", OnOther, "Orrinth is enveloped by flame.", "Orrinth is enveloped in flame."),
    ("Ro's Fiery Sundering", OnOther, "Orrinth is immolated by blazing flames.", "Orrinth is immolated in blazing flames."),
    ("Jyll's Wave of Heat", OnOther, "Orrinth is incinerated by an intense wave of heat.", "Orrinth is ashed by an intense wave of heat."),
    ("Inferno of Al`Kabor", OnYou, "You burn within the inferno of Al`Kabor.", "You burn within the inferno of Al'Kabor."),
    ("Inferno of Al`Kabor", OnOther, "Orrinth burns within the inferno of Al`Kabor.", "Orrinth burns within the inferno of Al'Kabor."),
    ("Fury of Air", OnYou, "You are stunned by a gust of air.", "Lightning surges through your body."),
    ("Fury of Air", OnOther, "Orrinth has been stunned by a gust of air.", "Orrinth has been struck by lightning."),
    ("Thunder Strike", OnOther, "Orrinth has been struck by a thunderbolt.", "Orrinth has been struck by a Thunder Bolt."),
    ("Thunderclap", OnOther, "Orrinth has been thunderstruck.", "Orrinth has been thunder struck."),
    ("Spirit of Lightning Strike", OnOther, "Orrinth is consumed by lightning.", "Orrinth has been consumed by lightning."),
    ("Elemental Mastery Strike", OnOther, "Orrinth is stunned by a gust of pure elemental magic.", "Orrinth is stunned a gust of pure elemental magic."),
    ("Cascading Darkness", OnYou, "You are engulfed by darkness.", "You are engulfed in darkness."),
    ("Dooming Darkness", OnYou, "You are engulfed by darkness.", "You are engulfed in darkness."),
    ("Ensnaring Roots", OnOther, "Orrinth is entwined by roots.", "Orrinth's feet become entwined."),
    ("Engulfing Roots", OnOther, "Orrinth is entwined by roots.", "Orrinth's feet become entwined."),
    ("Grasping Roots", OnOther, "Orrinth is entwined by roots.", "Orrinth's feet become entwined."),
    ("Enveloping Roots", OnOther, "Orrinth becomes entwined in roots.", "Orrinth's feet become entwined."),
    ("Engorging Roots", OnOther, "Orrinth is entangled by roots.", "Orrinth's feet become entangled."),
    ("Bonds of Force", OnOther, "Orrinth is bound by strands of force.", "Orrinth's feet are bound by strands of force."),
    ("Winged Death", OnOther, "Orrinth is engulfed by a swarm of deadly insects.", "Orrinth is engulfed in a swarm of deadly insects."),
    ("Torbas' Poison Blast", OnOther, "Orrinth is blasted by a jet of Poison.", "Orrinth is blasted by a jet of poison."),
    ("Rotting Flesh", OnYou, "Your flesh begins to rot.", "Your flesh beings to rot. You have taken 100 points of damage"),
    ("Strong Poison", OnYou, "You have been poisoned.", "You have been poisoned. (?)"),
    ("Strong Poison", OnOther, "Orrinth has been poisoned.", "Orrinth has been poisoned. (?)"),
    ("Strong Poison", WearsOff, "The poison has run its course.", "The poison has run its course. (?)"),
    ("Oathbreaker's Curse", OnYou, "You feel torn between life and death.", "You feel your skin combust."),
    ("Oathbreaker's Curse", OnOther, "Orrinth is torn between life and death.", "Orrinth combusts."),
    ("Soul Orb", OnYou, "You soul shivers in pain.", "Your soul shivers in pain."),
    ("Sonic Scream", OnYou, "You are wracked with pain.", "You let out a high pitched scream."),
    ("Sonic Scream", OnOther, "Orrinth writhes in pain.", "Orrinth lets out a high pitched scream."),
    ("Reckoning", OnOther, "Orrinth has been struck by the judgment of the gods.", "Orrinth has been struck by the judgement of the gods."),
    ("Holy Might", OnOther, "Orrinth is struck by a sudden force.", "Orrinth is stunned."),
    ("Steelskin", OnOther, "Orrinth's skin gleams like steel.", "Orrinth's skin looks like steel."),
    ("Guardian", OnYou, "The protective presence of a guardian spirit reassures you.", "The protective presence of a guardian spirit surrounds you."),
    ("Turtle Skin", OnYou, "Your skin becomes as hard as turtle shell.", "Your skin turns hard as turtle shell."),
    ("Riotous Health", OnYou, "Your body glows with riotous health.", "Your body shines with riotous health."),
    ("Riotous Health", OnOther, "Orrinth's body glows with riotous health.", "Orrinth's body shines with riotous health."),
    ("Glamour", OnYou, "You feel glamorous.", "You feel charismatic."),
    ("Glamour", OnOther, "Orrinth looks glamorous.", "Orrinth looks charismatic."),
    ("Radiant Visage", OnOther, "Orrinth's face glows radiantly.", "Orrinth's face takes on a radiant visage."),
    ("Levitate", OnOther, "Orrinth floats into the air.", "Orrinth's feet leave the ground."),
    ("O`Keil's Levity", OnOther, "Orrinth rises on a gust of hot wind.", "Orrinth rises on a gust of hot air."),
    ("Blessing of the Squire", OnOther, "Orrinth's hands gain a subdued gold glow.", "Orrinth's hands have a subdued gold glow."),
    ("Symbol of Naltron", OnYou, "The symbol of Naltron flashes before your eyes.", "A mystic symbol flashes before your eyes."),
    ("Call of Sky", OnYou, "The Call of Sky fills your weapons with power.", "The Call of Sky fills your weapons with power.."),
    ("Phantom Leather", OnYou, "You are covered by illusionary leather armor.", "You are covered in illusionary leather armor."),
    ("Dark Pact", OnYou, "You feel your health begin to drain away.", "You feel your health begin to drain."),
    ("Firefist", WearsOff, "Your hand is extinguished.", "Your hand extinguishes."),
    ("Renew Summoning", OnOther, "Orrinth's form shimmers red.", "Orrinth's form shimmers blue."),
    ("Refresh Summoning", OnOther, "Orrinth's form shimmers red.", "Orrinth's form shimmers red."),
    ("Purifying Rhythms", OnYou, "You feel an aura of vigorous protection surrounding you.", "You feel an aura of vigorous protection surround you."),
    ("Shield of Songs", OnYou, "You are surrounded by a shield of songs.", "You are surrounded by a shield of song."),
    ("Selo's Chords of Cessation", OnOther, "Orrinth is bound by chords of music.", "Orrinth is bound in chords of music."),
    ("Slugs Healing", OnYou, "You begin to feel healed by the slug.", "You ."),
];

/// The cropped and wrong subjects of the same day (`spellCorrectionsSubjectsCropped.ts`): the wiki has
/// the sentence without the target's name, or under `Player` or `Soandso`.
#[rustfmt::skip]
const SUBJECTS: &[(&str, &str)] = &[
    ("Scream of Death", "Orrinth's hands are covered by a nimbus of deathly darkness."),
    ("Lesser Familiar", "Orrinth summons forth a lesser familiar."),
    ("Tears of Arlyxir", "Orrinth's skin blisters as the tears of Arlyxir rain upon them."),
    ("Elnerick's Electrical Rending", "Orrinth's body is rent by vicious arcs of electricity."),
    ("Vision Shift", "Orrinth's eyes shift in and out of focus."),
    ("Ward of Calrena", "Orrinth has been surrounded in a dull blue aura."),
    ("Funeral Pyre of Kelador", "Orrinth is enveloped in a funeral pyre."),
    ("Soul Orb", "Orrinth's soul shivers in pain."),
    ("Remove Curse", "Orrinth's aura glows slightly."),
    ("Remove Lesser Curse", "Orrinth's aura glows slightly."),
    ("Remove Minor Curse", "Orrinth's aura glows slightly."),
    ("Celestial Health", "Orrinth's body is covered with a soft glow."),
    ("Celestial Remedy", "Orrinth's body is covered with a soft glow."),
    ("Illusion: Imp", "Orrinth's image shimmers."),
    ("Form of Bleached Bone", "Orrinth's image shimmers."),
    ("Form of Chilled Bone", "Orrinth's image shimmers."),
    ("Illusion: Frost Bone", "Orrinth's image shimmers."),
    ("Illusion: Kerran", "Orrinth's image shimmers."),
    ("Illusion: Orc", "Orrinth's image shimmers."),
    ("Greater Immobilize", "Orrinth adheres to the ground."),
    ("Circle of Butcherblock", "Orrinth creates a mystic portal."),
    ("Ethereal Remedy", "Orrinth's wounds fade away."),
    ("Fufil's Diminishing Dirge", "Orrinth's hair stands on end."),
    ("Swarm of Retribution", "Orrinth is engulfed by a swarm of deadly insects."),
    ("Dreams of Ayonae", "Orrinth's head nods."),
    ("Calming Visage", "Orrinth takes on a non-threatening visage."),
    ("Haunting Visage", "Orrinth takes on a threatening visage."),
    ("Blessing of Aegolism", "Orrinth's eye gleams with the power of Aegolism."),
];

fn parser() -> Parser {
    Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        Some(eqlog::spelldb::shared()),
        Some("Thornvale".to_string()),
    )
}

fn parse(parser: &Parser, sentence: &str) -> Value {
    let raw = format!("[Fri Dec 11 21:05:47 2026] {sentence}");
    let mut ev = Ev::new();
    assert!(parser.parse_event(&raw, 0, &mut ev), "{raw}");
    serde_json::from_str(ev.finish()).unwrap()
}

/// The spells the event may be: a landing carries objects, a wear-off plain names.
fn candidates(ev: &Value) -> Vec<String> {
    (ev["candidates"].as_array().into_iter().flatten())
        .filter_map(|c| c["name"].as_str().or(c.as_str()).map(str::to_string))
        .collect()
}

#[test]
fn the_sentence_the_game_prints_is_the_spells_own() {
    let parser = parser();
    for &(spell, line, printed, _) in ROWS {
        let ev = parse(&parser, printed);
        let (kind, target) = match line {
            OnYou => ("buffApply", "self"),
            OnOther => ("buffApply", "Orrinth"),
            WearsOff => ("buffWearOff", "self"),
        };
        assert_eq!(ev["kind"], kind, "{spell}: {ev}");
        assert_eq!(ev["target"], target, "{spell}: {ev}");
        assert!(candidates(&ev).iter().any(|c| c == spell), "{spell}: {ev}");
    }
}

#[test]
fn a_landing_the_wiki_cropped_names_its_spell() {
    let parser = parser();
    for &(spell, printed) in SUBJECTS {
        let ev = parse(&parser, printed);
        assert_eq!(ev["kind"], "buffApply", "{spell}: {ev}");
        assert_eq!(ev["target"], "Orrinth", "{spell}: {ev}");
        assert!(candidates(&ev).iter().any(|c| c == spell), "{spell}: {ev}");
    }
}

/// A sibling may still print the wiki's sentence (`You feel your skin freeze.`); the corrected spell
/// is no longer one of the spells it can mean.
#[test]
fn the_wikis_wording_no_longer_names_the_spell() {
    let parser = parser();
    for &(spell, _, _, wiki) in ROWS.iter().filter(|r| r.2 != r.3) {
        let ev = parse(&parser, wiki);
        assert!(!candidates(&ev).iter().any(|c| c == spell), "{spell}: {ev}");
    }
}

/// A correction that joins a sentence adds its spell and takes the line from nobody.
#[test]
fn a_shared_sentence_keeps_the_spells_it_had() {
    let parser = parser();
    for (sentence, owners) in [
        (
            "Orrinth is enveloped by flame.",
            &["Shield of Fire", "Barrier of Combustion"][..],
        ),
        (
            "Orrinth is immolated by flame.",
            &["Pillar of Fire", "Column of Fire"],
        ),
        (
            "Orrinth is struck by a sudden force.",
            &["Stun", "Cease", "Desist", "Force"],
        ),
        ("You are engulfed by darkness.", &["Engulfing Darkness"]),
        ("Orrinth floats into the air.", &["Levity"]),
        (
            "You are wracked with pain.",
            &["Word of Spirit", "Word Divine"],
        ),
        (
            "Orrinth's form shimmers red.",
            &["Renew Summoning", "Refresh Summoning"],
        ),
        (
            "You feel your skin freeze.",
            &["Shock of Frost", "Frost Shards"],
        ),
        (
            "You stagger as spirits of frost slam against you.",
            &["Blast of Frost", "Frost Strike"],
        ),
    ] {
        let named = candidates(&parse(&parser, sentence));
        for owner in owners {
            assert!(
                named.iter().any(|c| c == owner),
                "{sentence} {owner}: {named:?}"
            );
        }
    }
}
