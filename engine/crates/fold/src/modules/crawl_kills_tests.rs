use super::{invite_of, removed_of, CrawlKillsModule, RESUME_MS};
use crate::event::Event;
use crate::EqModule;
use serde_json::{json, Value};

struct Feed {
    m: CrawlKillsModule,
    seq: i64,
}

impl Feed {
    fn new() -> Self {
        Feed {
            m: CrawlKillsModule::new(Some("Primitive")),
            seq: 0,
        }
    }

    fn ev(&mut self, mut v: Value) {
        self.seq += 1;
        v["seq"] = json!(self.seq);
        if v.get("raw").is_none() {
            v["raw"] = json!("[x] x");
        }
        self.m
            .on_event(&Event::from_json(&v.to_string()).expect("object"), false);
    }

    fn zone(&mut self, ts: i64, zone: &str) {
        self.ev(json!({ "kind": "zone", "ts": ts, "zone": zone }));
    }

    fn create(&mut self, ts: i64, zone: &str, id: i64) {
        self.ev(json!({ "kind": "instanceCreate", "ts": ts, "player": "Primitive", "zone": zone, "instance": id }));
    }

    fn mine(&mut self, ts: i64, mob: &str) {
        self.ev(json!({ "kind": "death", "ts": ts, "name": mob, "bySelf": true }));
    }

    fn by(&mut self, ts: i64, mob: &str, killer: &str) {
        self.ev(
            json!({ "kind": "death", "ts": ts, "name": mob, "bySelf": false, "killer": killer }),
        );
    }

    fn done(&mut self, ts: i64) {
        self.ev(json!({ "kind": "crawlDone", "ts": ts }));
    }

    fn line(&mut self, ts: i64, text: &str) {
        self.ev(json!({ "kind": "unknown", "ts": ts, "raw": format!("[Sun Nov 29 20:19:04 2026] {text}") }));
    }

    fn state(&self) -> Value {
        self.m.snapshot()["state"].clone()
    }

    fn live(&self) -> Value {
        self.state()["live"].clone()
    }
}

const SEB: &str = "New Sebilis Expedition 4 (Refined)";

/// A creating-instance notice then its zone line opens a run with the id; you, your pet, the
/// group and the guards count; an NPC's pet and a friend slain do not.
#[test]
fn a_run_counts_friends_kills_and_never_an_npc_pet() {
    let mut f = Feed::new();
    f.zone(1_000, "New Sebilis Expedition");
    f.create(2_000, "New Sebilis Expedition", 2404);
    f.zone(20_000, SEB);
    f.mine(30_000, "a spiderling");
    f.by(31_000, "a decaying skeleton", "Trooper Axyl");
    f.by(32_000, "a spiderling", "Trooper Loxra pet");
    f.ev(json!({ "kind": "petClaim", "ts": 33_000, "name": "Gobartik" }));
    f.by(34_000, "a skeleton", "Gobartik");
    f.by(35_000, "an iksar ghost", "Malkil");
    f.mine(36_000, "Flaming Wraith pet");
    f.by(37_000, "a spiderling pet", "Trooper Kraer");
    f.by(38_000, "Malkil", "a burnt scalebone");
    f.by(39_000, "Gobartik", "a burnt scalebone");
    f.by(40_000, "Trooper Kraer", "a burnt scalebone");
    f.by(41_000, "Trooper Kraer pet", "a spiderling");
    f.by(42_000, "a skeleton", "You");
    let live = f.live();
    assert_eq!(live["zone"], SEB);
    assert_eq!(live["instance"], 2404);
    assert_eq!(live["evidence"], "created");
    assert_eq!(live["inside"], true);
    assert_eq!(live["startTs"], 20_000);
    assert_eq!(
        (
            live["count"].clone(),
            live["you"].clone(),
            live["pet"].clone(),
            live["group"].clone(),
            live["guards"].clone()
        ),
        (json!(5), json!(1), json!(1), json!(1), json!(2))
    );
    assert_eq!(live["petsExcluded"], 2, "two NPC pets slain by friends");
    assert_eq!(live["lastKillTs"], 35_000);
    assert_eq!(f.state()["runs"], json!([]));
}

/// The completion comes before the slain line of the kill that finished it: that second's kills
/// join the finished run, in `runs` too; a later kill does not.
#[test]
fn the_completions_own_second_joins_the_finished_run() {
    let mut f = Feed::new();
    f.create(2_000, "New Sebilis Expedition", 7);
    f.zone(20_000, SEB);
    f.mine(30_000, "a spiderling");
    f.done(40_000);
    f.mine(40_000, "a burnt scalebone");
    f.mine(45_000, "a burnt scalebone");
    let runs = f.state()["runs"].clone();
    assert_eq!(runs.as_array().map(Vec::len), Some(1));
    assert_eq!(runs[0]["count"], 2);
    assert_eq!(runs[0]["doneTs"], 40_000);
    assert!(
        runs[0].get("inside").is_none(),
        "only the live run says where you are"
    );
    assert_eq!(f.live()["count"], 2);
    assert_eq!(f.live()["doneTs"], 40_000);
}

/// A death sends you out; coming back to the same zone line resumes the run, and the hub of the
/// same name is not the instance.
#[test]
fn leaving_and_coming_back_resumes_the_run() {
    let mut f = Feed::new();
    f.create(2_000, "New Sebilis Expedition", 9);
    f.zone(20_000, SEB);
    f.mine(30_000, "a spiderling");
    f.zone(40_000, "New Sebilis Expedition");
    assert_eq!(f.live()["inside"], false);
    f.mine(41_000, "a rat");
    f.zone(50_000, SEB);
    f.mine(60_000, "a spiderling");
    assert_eq!(f.live()["inside"], true);
    assert_eq!(f.live()["count"], 2, "the hub's rat is not the run's");
    assert_eq!(f.live()["instance"], 9);
    f.done(70_000);
    assert_eq!(f.state()["runs"][0]["awayMs"], 10_000);
}

#[test]
fn stacks_stay_with_their_crawl_even_when_the_chest_follows_completion() {
    let mut f = Feed::new();
    let item = "Fragment of Major Potential";
    let chest = |ts| json!({ "kind": "loot", "ts": ts, "source": "Reward Chest", "item": item, "count": 4, "disposition": "currency" });
    f.zone(10_000, SEB); // the completion is the first evidence of an instance
    f.ev(json!({ "kind": "loot", "ts": 15_000, "source": "a spiderling", "item": item }));
    f.ev(json!({ "kind": "loot", "ts": 16_000, "item": item, "disposition": "destroyed" }));
    f.ev(json!({ "kind": "loot", "ts": 17_000, "item": "Mote of Major Potential" }));
    f.ev(json!({ "kind": "loot", "ts": 18_000, "item": "Pearlescent Fragment" }));
    f.done(20_000);
    f.ev(chest(21_000));
    f.ev(json!({ "kind": "loot", "ts": 22_000, "source": "a spiderling", "item": item }));
    let expected = json!({ "Fragment of Major Potential": { "total": 5, "chest": 4 } });
    assert_eq!(f.live()["fragments"], expected);
    assert_eq!(f.state()["runs"][0]["fragments"], expected);
    f.zone(30_000, "Kedge Keep");
    f.ev(chest(31_000));
    f.create(32_000, "New Sebilis Expedition", 99);
    f.zone(33_000, SEB);
    f.done(40_000);
    f.ev(chest(40_000));
    let runs = &f.state()["runs"];
    assert_eq!(runs[0]["fragments"], expected);
    assert_eq!(runs[1]["fragments"][item], json!({ "total": 4, "chest": 4 }));
}

/// Away longer than RESUME_MS, the same zone line is no longer that run (the open world prints
/// the same line).
#[test]
fn a_long_absence_ends_the_run() {
    let mut f = Feed::new();
    f.create(2_000, "Kedge Keep", 3271);
    f.zone(20_000, "Kedge Keep");
    f.mine(30_000, "a seahorse");
    f.zone(40_000, "Qeynos Hills");
    f.zone(40_000 + RESUME_MS + 1, "Kedge Keep");
    assert_eq!(f.live()["inside"], false);
    assert_eq!(f.live()["count"], 1);
}

/// A new instance starts a new run; an unfinished run is not a completed one.
#[test]
fn a_new_instance_starts_over() {
    let mut f = Feed::new();
    f.create(2_000, "Kedge Keep", 1);
    f.zone(20_000, "Kedge Keep");
    f.mine(30_000, "a seahorse");
    f.zone(40_000, "Qeynos Hills");
    f.create(50_000, "Kedge Keep", 2);
    f.zone(60_000, "Kedge Keep");
    assert_eq!(f.live()["instance"], 2);
    assert_eq!(f.live()["count"], 0);
    assert_eq!(f.state()["runs"], json!([]));
}

/// An invite names the zone line accepting prints (`0 (Normal)` prints none); a `- Group` line
/// is an instance by itself.
#[test]
fn an_invite_or_a_group_line_is_an_instance() {
    let mut f = Feed::new();
    f.line(
        1_000,
        "Malkil has asked you to join the instance: Kedge Keep - Group 0 (Normal).        Would you like to join? Accepting will incur you a charge or replay timer.",
    );
    f.zone(5_000, "Kedge Keep - Group");
    assert_eq!(f.live()["evidence"], "invited");
    assert_eq!(f.live()["zone"], "Kedge Keep - Group");
    f.zone(9_000, "The Plane of Fear - Group 4 (Refined)");
    assert_eq!(f.live()["evidence"], "group");
    assert_eq!(
        invite_of("Kamas has asked you to join the instance: The Ruins of Old Guk 4 (Refined).        Would you like to join?"),
        Some("The Ruins of Old Guk 4 (Refined)".to_string())
    );
    assert_eq!(
        invite_of(
            "Malkil has asked you to join the instance: The Plane of Sky 0 (Normal).        Would"
        ),
        Some("The Plane of Sky".to_string())
    );
}

/// The open world's tier line with no evidence is no run, until a completion names the stay a
/// crawl (an instance the log gave no sign of): then it is counted from its zone line.
#[test]
fn a_completion_in_a_plain_stay_makes_it_a_run() {
    let mut f = Feed::new();
    f.zone(1_000, "Befallen 4 (Refined)");
    f.mine(2_000, "a skeleton");
    assert_eq!(f.live(), Value::Null);
    f.done(3_000);
    f.mine(3_000, "a ghoul");
    let live = f.live();
    assert_eq!(live["evidence"], "completion");
    assert_eq!(live["count"], 2);
    assert_eq!(f.state()["runs"][0]["count"], 2);
}

/// A known player and a summoned pet's name are friends when slain; a one-word mob is a mob.
#[test]
fn one_word_names_are_told_apart() {
    let mut f = Feed::new();
    f.create(2_000, "Kedge Keep", 1);
    f.zone(20_000, "Kedge Keep");
    f.line(21_000, "Malkil tells the group, 'inc'");
    f.by(22_000, "Undertow", "Lobaner");
    f.by(23_000, "Malkil", "Undertow");
    f.by(24_000, "Malkil", "Lobaner");
    f.by(25_000, "Xabantik", "Malkil");
    f.mine(26_000, "Undertow");
    assert_eq!(f.live()["count"], 2);
    assert_eq!(f.live()["group"], 1);
}

/// A rebirth clears every run.
#[test]
fn a_rebirth_clears_it_all() {
    let mut f = Feed::new();
    f.create(2_000, "Kedge Keep", 1);
    f.zone(20_000, "Kedge Keep");
    f.done(30_000);
    f.ev(json!({ "kind": "epoch", "ts": 40_000 }));
    assert_eq!(f.state(), json!({ "live": null, "runs": [] }));
}

/// The live run lists each counted kill (time, name, credit) for the 100% mark; the copy in `runs`
/// does not, and an NPC pet is never listed.
#[test]
fn the_live_run_lists_its_counted_kills() {
    let mut f = Feed::new();
    f.create(2_000, "Kedge Keep", 1);
    f.zone(20_000, "Kedge Keep");
    f.mine(21_000, "a seahorse");
    f.by(22_000, "Phinigel Autropos", "Malkil");
    f.by(23_000, "a seahorse pet", "Primitive");
    f.done(24_000);
    f.mine(24_000, "a shark");
    f.mine(25_000, "a late shark");
    let live = f.live();
    assert_eq!(
        live["kills"],
        json!([
            { "t": 21_000, "n": "a seahorse", "c": "you" },
            { "t": 22_000, "n": "Phinigel Autropos", "c": "group" },
            { "t": 24_000, "n": "a shark", "c": "you" }
        ])
    );
    assert_eq!(f.state()["runs"][0]["count"], 3);
    assert!(f.state()["runs"][0].get("kills").is_none());
}

/// The 2026-12-10 hotfix: Lhranc and Black Dire no longer count toward a crawl. A kill from the
/// hotfix on is not counted; one before it keeps the old rule (the owner's own Lhranc kill of
/// 2026-12-08 13:58 counted).
#[test]
fn lhranc_and_black_dire_stop_counting_from_the_2026_12_10_hotfix() {
    const HOTFIX: i64 = 1_796_936_400_000; // 2026-12-10T21:00:00Z
    let before = HOTFIX - 3_600_000;
    let mut f = Feed::new();
    f.create(before, "The City of Mist", 1);
    f.zone(before + 10_000, "The City of Mist");
    f.mine(before + 20_000, "a spectral courier");
    f.mine(before + 30_000, "Lhranc");
    assert_eq!(f.live()["count"], 2, "before the hotfix Lhranc counted");

    let after = HOTFIX + 86_400_000;
    let mut f = Feed::new();
    f.create(after, "The City of Mist", 2);
    f.zone(after + 10_000, "The City of Mist");
    f.mine(after + 20_000, "a spectral courier");
    f.mine(after + 30_000, "Lhranc");
    f.by(after + 40_000, "Black Dire", "Malkil");
    assert_eq!(f.live()["count"], 1, "from the hotfix neither counts");
    assert_eq!(f.live()["kills"].as_array().map(Vec::len), Some(1));
    assert_eq!(
        f.live()["petsExcluded"],
        0,
        "and neither is an excluded pet"
    );
}

/// Your removal (the owner's log, 2026-12-14: a death, then `Drywrought has been removed from The
/// Plane of Fear.` five seconds later) stamps the run, by place: the removal line drops the tier
/// and keeps `- Group`. A removed run never resumes, even on the same zone line.
#[test]
fn your_removal_ends_the_run_and_it_never_resumes() {
    let mut f = Feed::new();
    f.create(2_000, "The Plane of Fear", 529);
    f.zone(20_000, "The Plane of Fear - Group 4 (Refined)");
    f.mine(30_000, "a samhain");
    f.line(
        40_000,
        "Malkil has been removed from The Plane of Fear - Group.",
    );
    assert!(
        f.live().get("removedTs").is_none(),
        "a group mate's removal is theirs"
    );
    f.line(
        41_000,
        "Primitive has been removed from Kedge Keep - Group.",
    );
    assert!(
        f.live().get("removedTs").is_none(),
        "another place's removal is not this run's"
    );
    f.line(
        45_000,
        "Primitive has been removed from The Plane of Fear - Group.",
    );
    assert_eq!(f.live()["removedTs"], 45_000);
    f.zone(50_000, "The Plane of Fear");
    f.zone(60_000, "The Plane of Fear - Group 4 (Refined)");
    assert_eq!(
        f.live()["startTs"],
        60_000,
        "a group line after a removal is a new instance"
    );
    assert!(f.live().get("removedTs").is_none());
}

/// Removed after you zoned out (the owner's log, 2026-12-14: Veeshan's Peak, 15 s after the
/// zone line out), the run of that place is still the one stamped.
#[test]
fn a_removal_after_you_left_still_ends_the_run() {
    let mut f = Feed::new();
    f.line(1_000, "Malkil has asked you to join the instance: Veeshan's Peak - Group 2 (Adaptive).        Would you like to join? Accepting will incur you a charge or replay timer.");
    f.zone(20_000, "Veeshan's Peak - Group 2 (Adaptive)");
    f.zone(80_000, "Cabilis");
    assert_eq!(f.live()["inside"], false);
    f.line(
        95_000,
        "Primitive has been removed from Veeshan's Peak - Group.",
    );
    assert_eq!(f.live()["removedTs"], 95_000);
    assert_eq!(f.live()["evidence"], "invited");
}

#[test]
fn the_removal_line_names_who_and_where() {
    assert_eq!(
        removed_of("Drywrought has been removed from The Skyfire Mountains - Group."),
        Some(("Drywrought", "The Skyfire Mountains - Group"))
    );
    assert_eq!(removed_of("You have been removed from the group."), None);
    assert_eq!(removed_of("Malkil has been removed from the group."), None);
    assert_eq!(
        removed_of("Drywrought has been removed from The Plane of Fear"),
        None
    );
}
