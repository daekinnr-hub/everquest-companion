//! The instance's start, LOADING out and back, and end, as the real parser and `crawlKills` read
//! them: the line shapes of the owner's log (2026-10-15, 2026-12-14), the character renamed
//! `Primitive`. The XP overlay's Instance filter reads this live run (`shared/instanceSlice.ts`;
//! a tester, relayed by the owner 2026-12-14).

use eqlog::event::Ev;
use eqlog::{Clock, Parser, Tz};
use fold::event::Event;
use fold::modules::crawl_kills::CrawlKillsModule;
use fold::EqModule;
use serde_json::Value;

struct Log {
    parser: Parser,
    m: CrawlKillsModule,
    seq: i64,
}

impl Log {
    fn new() -> Self {
        Log {
            parser: Parser::new(
                Clock::new(Tz::get("America/Los_Angeles").unwrap()),
                None,
                Some("Primitive".to_string()),
            ),
            m: CrawlKillsModule::new(Some("Primitive")),
            seq: 0,
        }
    }

    /// Folds the lines and returns the live run.
    fn feed(&mut self, lines: &str) -> Value {
        for raw in lines.lines().map(str::trim).filter(|l| !l.is_empty()) {
            let mut ev = Ev::new();
            self.seq += 1;
            if self.parser.parse_event(raw, self.seq, &mut ev) {
                self.m.on_event(
                    &Event::from_json(ev.finish()).expect("a JSON object"),
                    false,
                );
            }
        }
        self.m.snapshot()["state"]["live"].clone()
    }
}

#[test]
fn created_out_and_back_then_removed() {
    let mut log = Log::new();
    let live = log.feed(
        "[Thu Oct 15 19:49:47 2026] You have entered The Feerrott.
         [Thu Oct 15 20:01:53 2026] Player Primitive creating instance The Plane of Fear 1243.
         [Thu Oct 15 20:02:01 2026] LOADING, PLEASE WAIT...
         [Thu Oct 15 20:02:22 2026] You have entered The Plane of Fear - Group 4 (Refined).
         [Thu Oct 15 20:02:51 2026] Malkil has been added to The Plane of Fear - Group.
         [Thu Oct 15 20:04:33 2026] Malkil has been removed from The Plane of Fear - Group.",
    );
    assert_eq!(live["zone"], "The Plane of Fear - Group 4 (Refined)");
    assert_eq!(live["instance"], 1243);
    assert_eq!(live["inside"], true);
    assert!(
        live.get("removedTs").is_none(),
        "a group mate's removal is theirs"
    );
    let start = live["startTs"].clone();

    let live = log.feed(
        "[Thu Oct 15 20:07:00 2026] LOADING, PLEASE WAIT...
         [Thu Oct 15 20:07:09 2026] You have entered The Feerrott.",
    );
    assert_eq!(live["inside"], false, "zoned out: the filter is paused");
    assert!(live.get("removedTs").is_none());

    let live = log.feed(
        "[Thu Oct 15 20:10:01 2026] LOADING, PLEASE WAIT...
         [Thu Oct 15 20:10:10 2026] You have entered The Plane of Fear - Group 4 (Refined).",
    );
    assert_eq!(live["inside"], true, "back in the same instance");
    assert_eq!(live["startTs"], start, "the same instance goes on");

    let live = log.feed(
        "[Thu Oct 15 20:45:58 2026] You have been slain by a samhain!
         [Thu Oct 15 20:46:00 2026] Returning to Zone Safe Point. Please wait...
         [Thu Oct 15 20:46:03 2026] Primitive has been removed from The Plane of Fear - Group.
         [Thu Oct 15 20:46:04 2026] LOADING, PLEASE WAIT...
         [Thu Oct 15 20:46:17 2026] You have entered The Plane of Fear.",
    );
    let removed = live["removedTs"].as_i64().expect("removed");
    assert_eq!(removed - start.as_i64().unwrap(), (43 * 60 + 41) * 1000);
}

#[test]
fn a_group_mates_instance_by_invite_ends_after_you_left() {
    let mut log = Log::new();
    let live = log.feed(
        "[Mon Dec 14 19:52:16 2026] You have entered The Skyfire Mountains.
         [Mon Dec 14 19:52:37 2026] Malkil has asked you to join the instance: Veeshan's Peak - Group 2 (Adaptive).        Would you like to join? Accepting will incur you a charge or replay timer.
         [Mon Dec 14 19:52:44 2026] Primitive has been added to Veeshan's Peak - Group.
         [Mon Dec 14 19:52:56 2026] LOADING, PLEASE WAIT...
         [Mon Dec 14 19:53:09 2026] You have entered Veeshan's Peak - Group 2 (Adaptive).",
    );
    assert_eq!(live["evidence"], "invited");
    assert_eq!(live["inside"], true);
    let live = log.feed(
        "[Mon Dec 14 20:25:40 2026] LOADING, PLEASE WAIT...
         [Mon Dec 14 20:25:53 2026] You have entered Cabilis.",
    );
    assert_eq!(live["inside"], false);
    assert!(
        live.get("removedTs").is_none(),
        "paused until the game says"
    );
    let live = log.feed(
        "[Mon Dec 14 20:26:06 2026] You have been removed from the group.
         [Mon Dec 14 20:26:08 2026] Primitive has been removed from Veeshan's Peak - Group.",
    );
    assert!(live["removedTs"].as_i64().is_some());
}
