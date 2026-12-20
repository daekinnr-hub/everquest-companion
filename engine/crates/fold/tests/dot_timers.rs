//! Every damage-over-time spell a player can cast opens a counting timer row on the mob it lands on
//! (a player's report, 2026-12-16: "a few new dots dont get picked up for the timer (ex. Pox of
//! Bert)"). A row needs four things to agree: the cast line's spell, the landing sentence, a catalog
//! spell that owns that sentence, and a stated duration. A wiki page that words the landing
//! differently from the game fails the third and the spell is silent, so the sentences below are the
//! GAME's, hand-copied for the spells named.
use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::event::Event;
use fold::modules::buffs::{shared_core, BuffsModule};
use fold::modules::buffs_shapes::{spell_key, BuffClass};
use fold::spell_facts::SpellFacts;
use fold::EqModule;
use std::collections::HashMap;

struct Bench {
    parser: Parser,
    facts: SpellFacts,
}

impl Bench {
    fn new() -> Self {
        Bench {
            parser: Parser::new(
                Clock::new(Tz::get("America/Los_Angeles").unwrap()),
                Some(eqlog::spelldb::shared()),
                Some("Primitive".to_string()),
            ),
            facts: SpellFacts::project(&eqlog::spelldb::shared()),
        }
    }

    /// Cast `cast` yourself, then print `landing`: the bar drawn for `spell` on `mob`, or why not.
    fn bar(&self, spell: &str, cast: &str, mob: &str, landing: &str) -> Result<i64, String> {
        let mut module = BuffsModule::new(self.facts.clone(), shared_core(self.facts.clone()));
        let lines = [
            format!("[Sat Dec 12 18:01:00 2026] You begin casting {cast}."),
            format!("[Sat Dec 12 18:01:03 2026] {landing}"),
        ];
        for (seq, raw) in lines.iter().enumerate() {
            let mut ev = Ev::new();
            if self.parser.parse_event(raw, seq as i64, &mut ev) {
                module.on_event(&Event::from_json(ev.finish()).unwrap(), false);
            }
        }
        let rows = module.active_buffs();
        let [row] = rows.as_slice() else {
            return Err(format!("{spell}: {} rows for `{landing}`", rows.len()));
        };
        if spell_key(&row.spell) != spell_key(spell)
            || row.cls != BuffClass::Debuff
            || row.target.as_deref() != Some(mob)
        {
            return Err(format!("{spell}: drawn as {row:?}"));
        }
        row.overlay_duration_ms
            .filter(|d| *d > 0)
            .ok_or(format!("{spell}: a row with no duration"))
    }
}

/// Spell, and what the game prints after the mob's name when it lands. The necromancer's and the
/// shaman's dots, and the Kunark ones of every other class.
#[rustfmt::skip]
const DOTS: &[(&str, &str)] = &[
    // Silent until the wording corrections of 2026-12-12 (release 0.1.73).
    ("Pox of Bertoxxulous", "'s skin erupts in purulent pustules."),
    ("Funeral Pyre of Kelador", " is enveloped in a funeral pyre."),
    ("Winged Death", " is engulfed by a swarm of deadly insects."),
    ("Selo's Chords of Cessation", " is bound by chords of music."),
    ("Fufil's Diminishing Dirge", "'s hair stands on end."),
    // Kunark.
    ("Bane of Nife", "'s veins have been filled with deadly poison."),
    ("Splurt", "'s body begins to splurt."),
    ("Cessation of Cor", "'s blood stills within their veins."),
    ("Vexing Mordinia", " staggers under the curse of Vexing Mordinia."),
    ("Pyrocruor", "'s blood ignites."),
    ("Devouring Darkness", " is engulfed in devouring darkness."),
    ("Breath of Ro", " is immolated by blazing flames."),
    ("Vengeance of Nature", " has been consumed in the flames of nature."),
    ("Torment of Argli", " screams from the Torment of Argli."),
    ("Asphyxiate", " begins to choke."),
    ("Wrath of the Elements", " is assaulted by the wrath of the elements."),
    ("Epitaph of Life", " staggers under the weight of divine words."),
    // The necromancer's and the shaman's from before Kunark.
    ("Disease Cloud", " doubles over in pain."),
    ("Clinging Darkness", " is surrounded by darkness."),
    ("Poison Bolt", " has been poisoned."),
    ("Sicken", " sweats and shivers, looking feverish."),
    ("Cancelling of Life", " is shrouded by anti-life magic."),
    ("Tainted Breath", " has been poisoned."),
    ("Leech", " pales."),
    ("Heat Blood", "'s blood simmers."),
    ("Engulfing Darkness", " is engulfed by darkness."),
    ("Heart Flutter", " clutches their chest."),
    ("Infectious Cloud", " starts to retch."),
    ("Negation of Life", " is shrouded by anti-life magic."),
    ("Affliction", " sweats and shivers, looking feverish."),
    ("Envenomed Breath", " has been poisoned."),
    ("Dooming Darkness", " is engulfed by darkness."),
    ("Eternities Torment", " is tortured by a reflection of eternity without rest."),
    ("Boil Blood", "'s blood boils."),
    ("Vampiric Curse", " pales."),
    ("Scourge", " sweats and shivers, looking feverish."),
    ("Curse", " has been cursed."),
    ("Venom of the Snake", " has been poisoned."),
    ("Chilling Embrace", " is wracked by chilling poison."),
    ("Cessation of Life", " is shrouded by anti-life magic."),
    ("Dark Soul", " has been surrounded in cold darkness."),
    ("Asystole", " clutches their chest."),
    ("Odium", " staggers under a dark curse."),
    ("Auspice", " goes pale with fear."),
    ("Cascading Darkness", " is engulfed by darkness."),
    ("Ignite Blood", "'s blood ignites."),
    ("Bond of Death", " staggers."),
    ("Envenomed Bolt", " has been poisoned."),
    ("Plague", " sweats and shivers, looking feverish."),
];

#[test]
fn every_dot_opens_a_counting_row_in_the_games_words() {
    let bench = Bench::new();
    let mut silent = Vec::new();
    for (spell, lands) in DOTS {
        for (cast, mob) in [
            (spell.to_string(), "Emperor Crush"),
            (format!("{spell} V"), "A goblin warlord"),
        ] {
            if let Err(why) = bench.bar(spell, &cast, mob, &format!("{mob}{lands}")) {
                silent.push(why);
            }
        }
    }
    assert!(silent.is_empty(), "{silent:#?}");
}

/// Dots the installed game lists that the app still cannot time, each with its reason: anything new
/// here is a page the wiki words wrongly or does not have. In name order.
#[rustfmt::skip]
const KNOWN_SILENT: &[&str] = &[
    "Anathema", // no wiki page, so no catalog row
    "Ancient: Scourge of Nife", // no wiki page
    "Burning Arrow", // a six-second burn, left out on purpose (BRANCH_NOTES.md, Buffs)
    "Fire Swarm", // no wiki page
    "Flaming Arrow", // a six-second burn
    "Imprecation", // no wiki page
    "Scorching Arrow", // a six-second burn
    "Searing Arrow", // a six-second burn
    "Zevfeer's Theft of Vitae", // no wiki page
];

/// The same pass over the whole installed spell file, for after a game patch:
/// `EQL_DIR=<game folder> cargo test -p fold --test dot_timers -- --ignored`.
#[test]
#[ignore = "reads the installed game's own files"]
fn every_dot_of_the_installed_game_opens_a_counting_row() {
    let dir = std::env::var("EQL_DIR").expect("EQL_DIR: the game folder");
    let read = |name: &str| {
        let bytes = std::fs::read(std::path::Path::new(&dir).join(name)).expect(name);
        String::from_utf8_lossy(&bytes).into_owned()
    };
    let strings = read("spells_us_str.txt");
    let lands: HashMap<&str, &str> = strings
        .lines()
        .filter_map(|l| {
            let f: Vec<&str> = l.split('^').collect();
            Some((*f.first()?, *f.get(4)?))
        })
        .collect();
    let bench = Bench::new();
    let (mut checked, mut silent) = (0, Vec::new());
    for line in read("spells_us.txt").lines() {
        let f: Vec<&str> = line.split('^').collect();
        if !is_player_dot(&f) {
            continue;
        }
        checked += 1;
        let landing = format!("A gnoll{}", lands.get(f[0]).copied().unwrap_or_default());
        if bench.bar(f[1], f[1], "A gnoll", &landing).is_err() {
            silent.push(f[1].to_string());
        }
    }
    silent.sort();
    silent.dedup();
    println!("{checked} dots checked, silent: {silent:#?}");
    assert!(checked > 50, "the file's columns moved: {checked} dots");
    assert_eq!(silent, KNOWN_SILENT);
}

/// A row of the game's spell file that a class learns by level 60, cast on something else, taking
/// hit points every tick. Columns: the duration's formula and cap at 11 and 12, the class levels at
/// 36 to 51, the target type at 30, the effect slots last (`slot|effect|base|...|formula`; hit points
/// are effect 0 and, in a bard's area songs, 334; formula 4012 is Splurt's, whose base is positive).
fn is_player_dot(f: &[&str]) -> bool {
    /// `target type` 6: the caster. A lich's drain on yourself is a buff.
    const SELF_ONLY: &str = "6";
    f.len() > 100
        && f[11] != "0"
        && f[30] != SELF_ONLY
        && f[36..52]
            .iter()
            .any(|l| l.parse::<u32>().is_ok_and(|l| (1..=60).contains(&l)))
        && f[f.len() - 1].split('$').any(|slot| {
            let s: Vec<&str> = slot.split('|').collect();
            s.len() > 4 && matches!(s[1], "0" | "334") && (s[2].starts_with('-') || s[4] == "4012")
        })
}
