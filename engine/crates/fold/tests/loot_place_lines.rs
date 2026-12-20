//! `loot`'s `place` and `stay` over the owner's real lines (eqlog_Drywrought_oggok.txt, 2026-12-13,
//! verbatim; owner 2026-12-15: "how do we know if it's from the raid instance or the non-raid?"),
//! through the real parser, with `crawlKills` folded beside it: an instance's `stay` is its crawl
//! run's `startTs`, the join the app calls a crawl's loot by (`shared/lootPlace.ts`).

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::event::Event;
use fold::modules::crawl_kills::CrawlKillsModule;
use fold::modules::loot::LootModule;
use fold::EqModule;
use serde_json::Value;

/// Karnor's Castle: his own instance 2062 and the Cobalt Boots in it, the crawl's completion and his
/// removal, the open world, then the raid instance (`- Group`).
const LINES: [&str; 13] = [
    "[Sun Dec 13 21:23:42 2026] You have entered Karnor's Castle.",
    "[Sun Dec 13 21:24:58 2026] Player Drywrought creating instance Karnor's Castle 2062.",
    "[Sun Dec 13 21:25:19 2026] You have entered Karnor's Castle.",
    "[Sun Dec 13 21:31:19 2026] You looted a Cobalt Boots from caller of Sathir's corpse and stored it in your collections",
    "[Sun Dec 13 21:45:18 2026] You have completed the Dungeon Crawl and earned reward loot!",
    "[Sun Dec 13 21:46:12 2026] Drywrought has been removed from Karnor's Castle.",
    "[Sun Dec 13 21:46:25 2026] You have entered Karnor's Castle.",
    "[Sun Dec 13 21:47:00 2026] --You have looted a Bone Chips from skeletal guardian's corpse.--",
    "[Sun Dec 13 21:49:41 2026] You have entered The Dreadlands.",
    "[Sun Dec 13 21:51:02 2026] You have entered Karnor's Castle - Group.",
    "[Sun Dec 13 21:51:41 2026] You looted a Fine Steel Dagger from a drolvarg guardian's corpse and sold it for 3 platinum, 2 gold, 1 silver and 4 copper.",
    "[Sun Dec 13 22:01:37 2026] You have entered The Skyfire Mountains.",
    "[Sun Dec 13 22:04:09 2026] Drywrought has been removed from Karnor's Castle - Group.",
];

fn fold(lines: &[&str]) -> (Value, Value) {
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Drywrought".to_string()),
    );
    let mut loot = LootModule::with_me(Some("Drywrought"));
    let mut crawl = CrawlKillsModule::new(Some("Drywrought"));
    for (seq, raw) in lines.iter().enumerate() {
        let mut ev = Ev::new();
        if parser.parse_event(raw, seq as i64, &mut ev) {
            let ev = Event::from_json(ev.finish()).expect("a JSON object");
            loot.on_event(&ev, false);
            crawl.on_event(&ev, false);
        }
    }
    (loot.snapshot()["state"].clone(), crawl.snapshot()["state"].clone())
}

fn row<'a>(rows: &'a Value, item: &str) -> &'a Value {
    rows.as_array()
        .unwrap()
        .iter()
        .find(|r| r["item"] == item)
        .unwrap_or_else(|| panic!("no row for {item}: {rows}"))
}

#[test]
fn the_cobalt_boots_are_the_crawls_and_its_stay_is_the_runs_start() {
    let (rows, crawl) = fold(&LINES);
    let boots = row(&rows, "Cobalt Boots");
    assert_eq!(boots["place"], "instance");
    let runs = crawl["runs"].as_array().unwrap();
    assert_eq!(runs.len(), 1, "{crawl}");
    assert_eq!(boots["stay"], runs[0]["startTs"], "the join: {boots} against {crawl}");
    assert!(runs[0]["doneTs"].is_i64());
}

#[test]
fn after_the_removal_the_same_zone_line_is_the_open_world() {
    let (rows, crawl) = fold(&LINES);
    let chips = row(&rows, "Bone Chips");
    assert_eq!(chips["place"], "open");
    assert_ne!(chips["stay"], crawl["runs"][0]["startTs"]);
}

#[test]
fn a_group_zone_line_is_the_raid_instance() {
    let (rows, _) = fold(&LINES);
    let dagger = row(&rows, "Fine Steel Dagger");
    assert_eq!(dagger["place"], "raid");
    assert_eq!(dagger["zone"], "Karnor's Castle - Group");
}

#[test]
fn a_loot_before_any_zone_line_names_no_place() {
    let (rows, _) = fold(&[LINES[3]]);
    let boots = row(&rows, "Cobalt Boots");
    assert!(boots.get("place").is_none() && boots.get("stay").is_none(), "{boots}");
}

#[test]
fn an_invite_starts_the_instance_and_a_comeback_resumes_it() {
    let lines = [
        "[Sun Dec 13 20:00:00 2026] You have entered The Dreadlands.",
        "[Sun Dec 13 20:00:05 2026] Malkil has asked you to join the instance: Karnor's Castle 0 (Normal).        Would you like to join? Type /yes to join or /no to decline.",
        "[Sun Dec 13 20:00:20 2026] You have entered Karnor's Castle.",
        "[Sun Dec 13 20:01:00 2026] --You have looted a Bone Chips from skeletal guardian's corpse.--",
        "[Sun Dec 13 20:05:00 2026] You have entered The Dreadlands.",
        "[Sun Dec 13 20:10:00 2026] You have entered Karnor's Castle.",
        "[Sun Dec 13 20:10:30 2026] You have entered Karnor's Castle.",
        "[Sun Dec 13 20:11:00 2026] --You have looted a Cobalt Boots from caller of Sathir's corpse.--",
    ];
    let (rows, _) = fold(&lines);
    let first = row(&rows, "Bone Chips");
    let back = row(&rows, "Cobalt Boots");
    assert_eq!(first["place"], "instance");
    assert_eq!(back["place"], "instance");
    assert_eq!(first["stay"], back["stay"]);
}

/// The same zone line twice (fork #33): out of the instance into the zone's open version, then back
/// in. Walking in from another zone lands in the open version first. The owner's Plane of Sky,
/// 2026-09-14, whose removal at 11:56:16 proves where he stood; the loot lines are made up.
#[test]
fn a_repeated_zone_line_is_the_step_out_and_the_next_one_the_step_in() {
    let lines = [
        "[Mon Sep 14 10:48:10 2026] Player Drywrought creating instance The Plane of Sky 6100.",
        "[Mon Sep 14 10:48:30 2026] You have entered The Plane of Sky.",
        "[Mon Sep 14 11:39:32 2026] You have entered East Freeport.",
        "[Mon Sep 14 11:40:20 2026] You have entered The Plane of Sky.",
        "[Mon Sep 14 11:40:30 2026] --You have looted a Bone Chips from a thunder spirit's corpse.--",
        "[Mon Sep 14 11:40:59 2026] You have entered The Plane of Sky.",
        "[Mon Sep 14 11:50:00 2026] --You have looted a Cobalt Boots from a thunder spirit's corpse.--",
    ];
    let (rows, _) = fold(&lines);
    assert_eq!(row(&rows, "Bone Chips")["place"], "open");
    assert_eq!(row(&rows, "Cobalt Boots")["place"], "instance");
}

/// A login puts you back where you logged out, so it is never the step out.
#[test]
fn a_login_into_the_instance_stays_in_it() {
    let lines = [
        "[Mon Sep 14 10:48:10 2026] Player Drywrought creating instance The Plane of Sky 6100.",
        "[Mon Sep 14 10:48:30 2026] You have entered The Plane of Sky.",
        "[Mon Sep 14 10:58:00 2026] Welcome to EverQuest Legends!",
        "[Mon Sep 14 10:58:01 2026] You have entered The Plane of Sky.",
        "[Mon Sep 14 10:59:00 2026] --You have looted a Cobalt Boots from a thunder spirit's corpse.--",
    ];
    let (rows, _) = fold(&lines);
    assert_eq!(row(&rows, "Cobalt Boots")["place"], "instance");
}
