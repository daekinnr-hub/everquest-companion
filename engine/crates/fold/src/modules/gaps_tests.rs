//! The gaps module on synthetic events against a three-name corpus and the real spell catalog.

use super::GapsModule;
use crate::event::Event;
use crate::knowledge::{Answer, GapIndex, Knowledge, Miss, OwnLoot};
use crate::EqModule;
use serde_json::{json, Value};
use std::sync::Arc;

/// Knows one item and one mob, and would panic if a lookup that notes a miss were ever asked.
struct Corpus;

impl Knowledge for Corpus {
    fn item(&self, _name: &str) -> Answer {
        panic!("the gaps module must never ask a lookup that notes a miss")
    }
    /// The roster states one alias: the god by his title.
    fn identity_keys(&self, mob: &str) -> Vec<String> {
        let key = super::mob_key(mob);
        if key == "innoruuk, the prince of hate" {
            return vec!["innoruuk".to_string(), key];
        }
        vec![key]
    }
    fn mob(&self, _name: &str, _loot: &dyn OwnLoot) -> Answer {
        panic!("the gaps module must never ask a lookup that notes a miss")
    }
    fn known_mob(&self, name: &str) -> bool {
        matches!(
            super::mob_key(name).as_str(),
            "a decaying skeleton" | "innoruuk" | "a rotting citizen" | "lord ollix everling"
        )
    }
    /// The corpus's one vendor, a `{{MerchantPage}}` on the wiki.
    fn known_merchant(&self, name: &str) -> bool {
        name == "Klok Koglin"
    }
    fn take_misses(&self) -> Vec<Miss> {
        Vec::new()
    }
    fn item_names(&self) -> Vec<String> {
        // Page TITLES, as the bazaar matches them — not what the gaps module checks against.
        vec![
            "Bone Chips".to_string(),
            "Copper Ring (Ring of Opolla)".to_string(),
        ]
    }
    /// The DB's KEYS: a disambiguated page is keyed by its name too; the wiki spells the potion
    /// with an apostrophe where the game prints a backtick.
    fn gap_index(&self) -> GapIndex {
        let item_pages = [
            ("bone chips", "Bone Chips"),
            ("copper ring", "Copper Ring (Ring of Opolla)"),
            (
                "copper ring (ring of opolla)",
                "Copper Ring (Ring of Opolla)",
            ),
            ("10 dose ant's potion", "10 Dose Ant's Potion"),
            ("torn, frost covered book", "Torn, Frost Covered Book"),
            ("tier'dal arcane insignia", "Tier'Dal Arcane Insignia"),
            ("bone chops", "Bone Chops"),
            ("rat meat", "Rat Meat"),
            ("giant scarab egg sack", "Giant Scarab Egg Sack"),
            ("desecrated kejaar totem", "Desecrated Kejaar Totem"),
            ("a skeletal finger", "A skeletal finger"),
            ("old wand", "Old Wand"),
        ]
        .iter()
        .map(|(k, p)| (k.to_string(), p.to_string()))
        .collect();
        // The catalog's names as the wiki writes them: a god's disambiguated page, a name with
        // no article, a page split by zone.
        let mob_names = [
            "a decaying skeleton",
            "Cazic-Thule (God)",
            "fire giant warrior",
            "a kobold (Warrens)",
            "an imp / imp",
            "Lord Ollix Everling",
        ];
        GapIndex {
            item_pages,
            item_effects: vec![("Summon Horse".to_string(), "Black Chain Bridle".to_string())],
            mob_names: mob_names.iter().map(|n| n.to_string()).collect(),
            mob_pages: Vec::new(),
            mob_zone_splits: Vec::new(),
            // A page that says it may not be in Legends (owner, 2026-10-22: A Rotting Citizen).
            item_notices: vec![(
                "old wand".into(),
                "Old Wand".into(),
                vec!["delete: No longer in game".into()],
            )],
            mob_notices: vec![(
                "a rotting citizen".into(),
                "A Rotting Citizen".into(),
                vec!["delete".into(), "DNE".into()],
            )],
            // A known NPC's page lacking the quest he gives (owner, 2026-11-09: Lord Ollix Everling).
            mob_quest_gaps: vec![(
                "Lord Ollix Everling".into(),
                "Lord Ollix Everling".into(),
                vec!["The Tragic Tale of House Everling".into()],
            )],
            // Wiki redirects (owner, 2026-10-22): a wrong one (Halfling Blood is no vial), one that only
            // drops an article, and one onto a name that has its own record.
            item_redirects: vec![
                ("halfling blood".into(), "Vial of Halfling Blood".into()),
                ("a wooden heart".into(), "Wooden Heart".into()),
                ("bone chips".into(), "Rat Meat".into()),
            ],
            mob_redirects: vec![
                ("Hoptor Thaggelum".into(), "The Ghoul Lord".into()),
                ("a lizardman warrior".into(), "A lizard man warrior".into()),
                ("a decaying skeleton".into(), "Cazic-Thule (God)".into()),
            ],
        }
    }
}

fn module() -> GapsModule {
    let mut m = GapsModule::new();
    m.install_knowledge(&(Arc::new(Corpus) as Arc<dyn Knowledge>));
    m
}

fn feed(m: &mut GapsModule, seq: i64, mut ev: Value) {
    ev["seq"] = json!(seq);
    ev["ts"] = json!(1_791_339_146_000_i64 + seq);
    if ev.get("raw").is_none() {
        ev["raw"] = json!(format!("[Tue Oct 06 18:12:26 2026] line {seq}"));
    }
    m.on_event(&Event::from_value(ev), false);
}

fn rows(m: &GapsModule) -> Vec<String> {
    m.snapshot()["state"]["rows"]
        .as_array()
        .expect("rows")
        .iter()
        .map(|r| {
            let kinds: Vec<&str> = r["kinds"]
                .as_array()
                .expect("kinds")
                .iter()
                .filter_map(Value::as_str)
                .collect();
            format!(
                "{} {} x{} [{}]",
                r["domain"].as_str().unwrap_or(""),
                r["name"].as_str().unwrap_or(""),
                r["count"],
                kinds.join(",")
            )
        })
        .collect()
}

#[test]
fn known_names_are_not_rows_and_unknown_ones_are_counted_per_kind() {
    let mut m = module();
    feed(
        &mut m,
        1,
        json!({ "kind": "loot", "item": "Bone Chips", "source": "a decaying skeleton" }),
    );
    feed(
        &mut m,
        2,
        json!({ "kind": "loot", "item": "Glowing Widget +2", "source": "a nameless thing" }),
    );
    feed(
        &mut m,
        3,
        json!({ "kind": "itemReceived", "item": "Glowing Widget", "via": "fashioned" }),
    );
    feed(
        &mut m,
        4,
        json!({ "kind": "purchase", "item": "glowing widget", "count": 1 }),
    );
    feed(
        &mut m,
        5,
        json!({ "kind": "consider", "mob": "A nameless thing", "level": 10 }),
    );
    feed(
        &mut m,
        6,
        json!({ "kind": "castBegin", "spell": "Call of Flame VII" }),
    );
    feed(
        &mut m,
        7,
        json!({ "kind": "otherCastBegin", "caster": "Kamas", "spell": "Totally Made Up II" }),
    );
    assert_eq!(
        rows(&m),
        [
            "item Glowing Widget x3 [looted,crafted,bought]",
            "mob a nameless thing x2 [dropped-by,considered]",
            "spell Totally Made Up x1 [cast]",
        ]
    );
    let state = m.snapshot()["state"].clone();
    assert_eq!(
        state["totals"],
        json!({ "item": 1, "mob": 1, "spell": 1, "merchant": 0, "notice": 0, "quest": 0 })
    );
    assert_eq!(
        state["seen"],
        json!({ "item": 2, "mob": 2, "spell": 2, "merchant": 0, "notice": 0, "quest": 0 })
    );
    assert_eq!(state["rows"][0]["first"], json!("2026-10-06 18:12:26"));
}

#[test]
fn a_player_shaped_name_is_a_mob_only_by_the_death_rule() {
    let mut m = module();
    // A single word that /con'd: could be a guildmate, so not filed.
    feed(
        &mut m,
        1,
        json!({ "kind": "consider", "mob": "Kamas", "level": 50 }),
    );
    // Killed by nobody (a DoT) and by a player: a named mob.
    feed(
        &mut m,
        2,
        json!({ "kind": "death", "name": "Fright", "bySelf": false }),
    );
    feed(
        &mut m,
        3,
        json!({ "kind": "death", "name": "Fright", "bySelf": false, "killer": "Malkil" }),
    );
    // An article: a mob whoever killed it.
    feed(
        &mut m,
        4,
        json!({ "kind": "death", "name": "a turmoil toad", "bySelf": true }),
    );
    // Killed by a mob: a player (or a pet) — and once a player, never a row.
    feed(
        &mut m,
        5,
        json!({ "kind": "death", "name": "Kamas", "bySelf": false, "killer": "a turmoil toad" }),
    );
    feed(
        &mut m,
        6,
        json!({ "kind": "death", "name": "Kamas", "bySelf": false }),
    );
    feed(
        &mut m,
        7,
        json!({ "kind": "loot", "item": "Bone Chips", "source": "Kamas" }),
    );
    assert_eq!(
        rows(&m),
        ["mob Fright x2 [killed]", "mob a turmoil toad x1 [killed]"]
    );
}

#[test]
fn a_row_filed_before_the_name_died_to_a_mob_is_withdrawn() {
    let mut m = module();
    feed(
        &mut m,
        1,
        json!({ "kind": "death", "name": "Revilus", "bySelf": false }),
    );
    assert_eq!(rows(&m), ["mob Revilus x1 [killed]"]);
    let before = m.published_seq();
    feed(
        &mut m,
        2,
        json!({ "kind": "death", "name": "Revilus", "bySelf": false, "killer": "a glyphed sentry" }),
    );
    assert!(rows(&m).is_empty());
    assert!(
        m.published_seq() > before,
        "a withdrawal is a change the tab must see"
    );
}

#[test]
fn nothing_is_checked_before_the_knowledge_is_installed_and_an_epoch_clears() {
    let mut bare = GapsModule::new();
    feed(
        &mut bare,
        1,
        json!({ "kind": "loot", "item": "Glowing Widget" }),
    );
    assert!(rows(&bare).is_empty());
    assert_eq!(bare.published_seq(), Some(0));

    let mut m = module();
    feed(
        &mut m,
        1,
        json!({ "kind": "loot", "item": "Glowing Widget" }),
    );
    feed(&mut m, 2, json!({ "kind": "epoch" }));
    assert!(rows(&m).is_empty());
    assert_eq!(
        m.snapshot()["state"]["seen"],
        json!({ "item": 0, "mob": 0, "spell": 0, "merchant": 0, "notice": 0, "quest": 0 })
    );
}

/// What a line files: quotes, details, the cap, coin and destroys (2026-12-06): a file of their own
/// for the factoring bar.
#[path = "gaps_line_tests.rs"]
mod lines;

/// Names: spell ranks, apostrophes, scrolls, tails, keys, the loose fold and suggestions (2026-12-06):
/// a file of their own for the factoring bar.
#[path = "gaps_naming_tests.rs"]
mod naming;

/// The wiki's spellings, pets, AAs and item effects (owner ask, 2026-10-17): a file of their own
/// for the factoring bar, on this file's corpus.
#[path = "gaps_spelling_tests.rs"]
mod spelling;

#[test]
fn a_trader_the_wiki_lists_as_no_merchant_is_a_row_and_a_kill_keeps_its_faction_lines() {
    let mut m = module();
    let line = |text: &str| json!({ "kind": "unknown", "raw": format!("[Tue Oct 06 18:12:26 2026] {text}") });
    feed(
        &mut m,
        1,
        line("Murga told you, 'That'll be 5 silver 3 copper per Tunic Pattern.'"),
    );
    feed(
        &mut m,
        2,
        line("Klok Koglin told you, 'That'll be 1 gold per Bread.'"),
    );
    feed(
        &mut m,
        3,
        json!({ "kind": "coin", "source": "vendor", "npc": "Murga", "item": "Bone Chips" }),
    );
    // Each quote files its item too, the merchant its source (2026-11-10).
    assert_eq!(
        rows(&m),
        [
            "item Bread x1 [quoted]",
            "item Tunic Pattern x1 [quoted]",
            "merchant Murga x2 [quoted,sold]"
        ]
    );
    feed(
        &mut m,
        4,
        line("Your faction standing with Undead Frogloks of Guk has been adjusted by -20."),
    );
    feed(
        &mut m,
        5,
        json!({ "kind": "death", "name": "a decaying skeleton", "killer": "You", "raw": "[Tue Oct 06 18:12:26 2026] You have slain a decaying skeleton!" }),
    );
    let pairs = m.snapshot()["state"]["killFactions"].clone();
    // No proof lines here: `killFactionSamples` serves them (gaps_samples.rs, perf review 2026-10-20).
    assert_eq!(
        pairs,
        json!([{ "mob": "a decaying skeleton", "faction": "Undead Frogloks of Guk", "n": 1, "zone": "", "adjust": -20, "raised": false, "adjusts": [[-20, 1]] }])
    );
}

#[test]
fn a_known_quest_giver_met_whose_page_lacks_the_quest_is_a_mobs_row_to_update() {
    // Owner, 2026-11-09: Lord Ollix Everling, conned, his page listing no quest; a known mob whose
    // page lists what it should stays no row.
    let mut m = module();
    feed(
        &mut m,
        1,
        json!({ "kind": "consider", "mob": "Lord Ollix Everling", "level": 65 }),
    );
    feed(
        &mut m,
        2,
        json!({ "kind": "consider", "mob": "a decaying skeleton", "level": 5 }),
    );
    feed(
        &mut m,
        3,
        json!({ "kind": "unknown", "raw": "[Sun Oct 25 18:09:58 2026] You say, 'Hail, Lord Ollix Everling'" }),
    );
    let rows = m.snapshot()["state"]["rows"].clone();
    assert_eq!(rows.as_array().map_or(0, Vec::len), 1, "{rows}");
    assert_eq!(rows[0]["domain"], json!("mob"));
    assert_eq!(rows[0]["name"], json!("Lord Ollix Everling"));
    assert_eq!(
        rows[0]["questGaps"],
        json!({ "page": "Lord Ollix Everling", "quests": ["The Tragic Tale of House Everling"] })
    );
    assert_eq!(rows[0]["kinds"], json!(["considered", "hailed"]));
    assert!(
        rows[0].get("suggest").is_none(),
        "a known name wants no other spelling: {rows}"
    );
    assert_eq!(m.snapshot()["state"]["seen"]["mob"], json!(2));
}

/// The review's engine rules (2026-10-19): a file of their own for the factoring bar.
#[path = "gaps_review_tests.rs"]
mod review;

/// Merchant offers (owner, 2026-10-20): a file of their own for the factoring bar.
#[path = "gaps_offer_tests.rs"]
mod offers;

/// Forage zones and a combine's tradeskill (owner, 2026-10-20): a file of their own.
#[path = "gaps_item_facts_tests.rs"]
mod item_facts;

/// NPC roles, fished items, turn-ins and the Quests rows (owner, 2026-10-22): a file of their own
/// for the factoring bar.
#[path = "gaps_batch_tests.rs"]
mod batch;

/// What the details serve past their cap, and one item of a sold stack (bug hunt, 2026-11-19): a
/// file of their own for the factoring bar.
#[path = "gaps_details_tests.rs"]
mod details;
