//! `crawlKills` over a real crawl (owner, 2026-12-04: "Make sure that GUARD KILLS count. (Pets of
//! NPCs killed don't count)"). `tests/fixtures/dc-sebilis-guard-kills.log` is one New Sebilis
//! Expedition 4 (Refined) run from the owner's log (2026-11-29, instance 2404), third-party chat
//! dropped by `shared/logScrub.ts` and the character renamed `Primitive`: 35 of your own kills, 2
//! by Trooper Axyl at the entrance, 1 NPC pet (`Flaming Wraith pet`), and the completion printed
//! before the slain line of the 37th kill.

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::event::Event;
use fold::modules::crawl_kills::CrawlKillsModule;
use fold::EqModule;
use serde_json::Value;
use std::path::PathBuf;

fn fold_fixture(name: &str) -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../tests/fixtures")
        .join(name);
    let text = std::fs::read_to_string(&path).expect("the fixture log");
    let parser = Parser::new(
        Clock::new(Tz::get("America/Los_Angeles").unwrap()),
        None,
        Some("Primitive".to_string()),
    );
    let mut m = CrawlKillsModule::new(Some("Primitive"));
    for (seq, raw) in text.lines().enumerate() {
        let mut ev = Ev::new();
        if parser.parse_event(raw, seq as i64, &mut ev) {
            m.on_event(
                &Event::from_json(ev.finish()).expect("a JSON object"),
                false,
            );
        }
    }
    m.snapshot()["state"].clone()
}

#[test]
fn the_guards_kills_make_up_the_37_and_the_npc_pet_does_not_count() {
    let state = fold_fixture("dc-sebilis-guard-kills.log");
    let runs = state["runs"].as_array().expect("runs");
    assert_eq!(runs.len(), 1, "one completed crawl");
    let run = &runs[0];
    assert_eq!(run["zone"], "New Sebilis Expedition 4 (Refined)");
    assert_eq!(run["instance"], 2404);
    assert_eq!(run["evidence"], "created");
    assert_eq!(
        run["count"], 37,
        "the crawl completed at the 37th counted kill"
    );
    assert_eq!(run["you"], 35);
    assert_eq!(run["guards"], 2, "Trooper Axyl's two kills count");
    assert_eq!(run["petsExcluded"], 1, "Flaming Wraith pet is not counted");
    assert_eq!(
        (
            run["pet"].as_i64(),
            run["group"].as_i64(),
            run["other"].as_i64()
        ),
        (Some(0), Some(0), Some(0))
    );
    let took = run["doneTs"].as_i64().unwrap() - run["startTs"].as_i64().unwrap();
    assert_eq!(
        took,
        (7 * 60 + 14) * 1000,
        "zone line 20:19:22 to completion 20:26:36"
    );
    // You are back in the hub, whose zone line shares the instance's base name.
    assert_eq!(state["live"]["inside"], false);
    assert_eq!(state["live"]["count"], 37);
}

/// The Dungeon Crawl 100% mark's run (owner, 2026-12-08: "We want to accurately calculate the
/// number of mobs in a DC that are required to complete it"). `tests/fixtures/dc-mark-city-of-mist.log`
/// is the owner's City of Mist crawl of 2026-12-08 (instance 31), trimmed to the lines the module
/// reads (zone, creating instance, completion, slain and pet-claim lines; the full stretch folds to
/// the same state) and the character renamed `Primitive`. The hub's zone line (13:44:14) is not the
/// run; the instance's (13:44:53) is; the completion (14:21:45) ends it at 164 counted kills, each
/// listed with its time, name and credit. `dc-mark-city-of-mist.run.json` is the golden the app's
/// `tests/crawlMark.test.mts` reads, so both sides are held to one file.
#[test]
fn the_mark_run_lists_every_counted_kill_between_its_bounds() {
    let state = fold_fixture("dc-mark-city-of-mist.log");
    let live = &state["live"];
    assert_eq!(live["zone"], "The City of Mist");
    assert_eq!(live["instance"], 31);
    assert_eq!(live["count"], 164);
    assert_eq!(live["kills"].as_array().map(Vec::len), Some(164));
    assert_eq!(
        state["runs"][0].get("kills"),
        None,
        "the runs copy drops the list"
    );
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../tests/fixtures/dc-mark-city-of-mist.run.json");
    let golden: Value =
        serde_json::from_str(&std::fs::read_to_string(path).expect("the golden")).expect("JSON");
    assert_eq!(live, &golden);
}
