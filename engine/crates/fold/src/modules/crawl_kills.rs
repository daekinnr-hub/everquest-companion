//! `crawlKills`: the Dungeon Crawl kill counter (owner, 2026-12-04: "Build out a kill tracker for
//! DC (Dungeon Crawls) that shows how many kills out of how many required. Make sure that GUARD
//! KILLS count. (Pets of NPCs killed don't count)"). Which kills count is `crawl_kills_rules.rs`;
//! this file is the run around them. The app learns each zone's required count from `runs`
//! (`shared/crawlKills.ts`).
//!
//! - A RUN is one instance. The log shows an instance three ways, each measured on the owner's
//!   logs: `Player <Name> creating instance <Zone> <Id>.` before a zone line of that zone (the id
//!   is kept), `<Name> has asked you to join the instance: <Zone line>.` before that zone line
//!   (`0 (Normal)` is the plain line), or a `- Group` / `- Solo` zone line. Evidence older than
//!   `EVIDENCE_MS` at the zone line is dropped.
//! - Leaving and coming back to the same zone line inside `RESUME_MS` resumes the run (a death
//!   sends you to your bind); a new instance starts a new run.
//! - `You have completed the Dungeon Crawl and earned reward loot!` finishes the run. The game
//!   prints it BEFORE the slain line of the kill that finished it (the experience line comes
//!   first), so kills of that same second still join the finished run. Later kills do not.
//! - A completion outside any known instance (an instance the log gave no sign of) finishes the
//!   zone stay instead, counted from its zone line.
//! - `<You> has been removed from <Zone>.` (the game's own end of an instance: a death, a kick,
//!   the crawl closing, leaving the group, or some minutes after you zoned out) stamps
//!   `removedTs` on the run of that zone, and a removed run never resumes. The game prints it for
//!   group mates too, so only your own name counts. The XP overlay's Instance filter reads it
//!   (`shared/instanceSlice.ts`).
//! - `runs` keeps the newest `RUNS_CAP` completed runs, oldest first. A rebirth clears it all.
//! - The live run (and the stay) also keeps each counted kill, `kills: [{ t, n, c }]` (time, the
//!   slain name, who got it), for the Dungeon Crawl 100% mark (owner, 2026-12-08: "We want to
//!   accurately calculate the number of mobs in a DC that are required to complete it";
//!   `shared/crawlMark.ts`). The copy in `runs` drops them, so the runs list stays small.

use super::crawl_kills_rules::{classify, Credit, Ctx, Pets, Verdict};
use super::gaps_names::is_reward_chest;
use super::gaps_players::Players;
use crate::event::{Event, Kind};
use crate::jsfn::zone_tier;
use crate::message_overlay::message_text_of;
use crate::EqModule;
use eqlog::names::id_key;
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::BTreeMap;

/// Completed runs kept. A crawl takes 7 to 260 minutes; this is years of them.
pub const RUNS_CAP: usize = 500;
/// How long a creating-instance notice or an invite waits for its zone line (measured 10 to 30 s).
pub const EVIDENCE_MS: i64 = 10 * 60 * 1000;
/// How long a run waits for you to come back after you left it (a death, a bind, the run back).
pub const RESUME_MS: i64 = 60 * 60 * 1000;
/// Kills kept per live run for the 100% mark (the longest measured crawl counted 215).
pub const KILLS_CAP: usize = 2000;

/// One counted kill of the live run: time, the slain name as printed, and who got it.
#[derive(Debug, Clone, Serialize, serde::Deserialize)]
struct Kill {
    t: i64,
    n: String,
    #[serde(with = "crate::persist::static_str")]
    c: crate::persist::Static,
}

fn credit_word(c: Credit) -> &'static str {
    match c {
        Credit::You => "you",
        Credit::Pet => "pet",
        Credit::Group => "group",
        Credit::Guards => "guards",
        Credit::Other => "other",
    }
}

/// A notice or invite waiting for the zone line it announces.
#[derive(serde::Serialize, serde::Deserialize)]
struct Evidence {
    ts: i64,
    /// The created zone's base name, or the invite's exact zone line.
    zone: String,
    exact: bool,
    instance: Option<i64>,
}

impl Evidence {
    fn matches(&self, line: &str) -> bool {
        if self.exact {
            return line == self.zone;
        }
        zone_tier(line).0 == self.zone
    }
}

/// What a zone line does to the run (`CrawlKillsModule::step_for`).
enum Step {
    Start(&'static str, Option<i64>),
    Resume,
    Leave,
}

/// Chest stacks are included in the total. Keep the item name to distinguish Potential tiers.
#[derive(Debug, Clone, Default, Serialize, serde::Deserialize)]
struct FragmentCount {
    total: i64,
    chest: i64,
}

/// One instance's count. `inside` is published on the live run only.
#[derive(Debug, Clone, Default, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Run {
    /// The zone line as printed: zone and tier (`New Sebilis Expedition 4 (Refined)`).
    zone: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    instance: Option<i64>,
    /// `created`, `invited`, `group` (the zone line said so) or `completion` (only the
    /// completion line said so).
    #[serde(with = "crate::persist::static_str")]
    evidence: crate::persist::Static,
    start_ts: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    done_ts: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    last_kill_ts: Option<i64>,
    /// `<You> has been removed from <Zone>.`: the instance is over for you.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    removed_ts: Option<i64>,
    count: i64,
    you: i64,
    pet: i64,
    group: i64,
    guards: i64,
    other: i64,
    pets_excluded: i64,
    #[serde(default)]
    fragments: BTreeMap<String, FragmentCount>,
    /// Time spent in another zone between leaving and resuming this instance.
    #[serde(default)]
    away_ms: i64,
    /// Each counted kill, on the live run and the stay only (`KILLS_CAP`).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    kills: Vec<Kill>,
    #[serde(skip_serializing_if = "crate::persist::output_only", default)]
    away_since: Option<i64>,
}

impl Run {
    fn new(zone: &str, ts: i64, evidence: &'static str, instance: Option<i64>) -> Self {
        Run {
            zone: zone.to_string(),
            instance,
            evidence,
            start_ts: ts,
            ..Run::default()
        }
    }

    /// Takes a verdict; true when the run moved.
    fn take(&mut self, verdict: Verdict, ts: i64) -> bool {
        let slot = match verdict {
            Verdict::Skip => return false,
            Verdict::PetExcluded => &mut self.pets_excluded,
            Verdict::Count(Credit::You) => &mut self.you,
            Verdict::Count(Credit::Pet) => &mut self.pet,
            Verdict::Count(Credit::Group) => &mut self.group,
            Verdict::Count(Credit::Guards) => &mut self.guards,
            Verdict::Count(Credit::Other) => &mut self.other,
        };
        *slot += 1;
        if let Verdict::Count(_) = verdict {
            self.count += 1;
            self.last_kill_ts = Some(ts);
        }
        true
    }

    /// Done, and `ts` is past the completion's own second.
    fn closed_at(&self, ts: i64) -> bool {
        self.done_ts.is_some_and(|done| ts / 1000 != done / 1000)
    }
}

#[derive(Default, serde::Serialize, serde::Deserialize)]
pub struct CrawlKillsModule {
    me: String,
    /// The newest instance run.
    run: Option<Run>,
    /// You stand in `run`'s instance now.
    inside: bool,
    /// The zone stay outside any run, counted in case a completion names it a crawl.
    stay: Option<Run>,
    runs: Vec<Run>,
    pending: Vec<Evidence>,
    pets: Pets,
    players: Players,
    seq: i64,
    announce: crate::announce::Announce,
}

impl CrawlKillsModule {
    /// `me` is the log's character name, when the filename gave one.
    pub fn new(me: Option<&str>) -> Self {
        CrawlKillsModule {
            me: me.map(id_key).unwrap_or_default(),
            ..Self::default()
        }
    }

    fn clear(&mut self) {
        self.run = None;
        self.inside = false;
        self.stay = None;
        self.runs.clear();
        self.pending.clear();
        self.pets.clear();
        self.players.clear();
    }

    /// A zone line: resume, start or leave a run. True when the published state moved.
    fn on_zone(&mut self, ts: i64, line: &str) -> bool {
        self.pets.zoned();
        self.pending.retain(|e| ts - e.ts <= EVIDENCE_MS);
        let was_inside = self.inside;
        if let Some(run) = self.run.as_mut().filter(|r| was_inside && r.zone != line) {
            run.away_since = Some(ts);
        }
        let step = self.step_for(ts, line);
        self.stay = None;
        match step {
            Step::Start(evidence, instance) => {
                self.start(line, ts, evidence, instance);
                true
            }
            Step::Resume => {
                if let Some(run) = self.run.as_mut() {
                    if let Some(left) = run.away_since.take() {
                        run.away_ms += (ts - left).max(0);
                    }
                }
                self.inside = true;
                !was_inside
            }
            Step::Leave => {
                self.inside = false;
                self.stay = Some(Run::new(line, ts, "completion", None));
                was_inside
            }
        }
    }

    /// What a zone line does: evidence starts a run, a `- Group` / `- Solo` line starts one unless
    /// it resumes the unfinished run of that line, coming back in time resumes, anything else leaves.
    fn step_for(&mut self, ts: i64, line: &str) -> Step {
        if let Some(at) = self.pending.iter().rposition(|e| e.matches(line)) {
            let e = self.pending.remove(at);
            return Step::Start(if e.exact { "invited" } else { "created" }, e.instance);
        }
        let resumable = self.run.as_ref().is_some_and(|r| {
            r.done_ts.is_none()
                && r.removed_ts.is_none()
                && r.zone == line
                && r.away_since.is_none_or(|a| ts - a <= RESUME_MS)
        });
        if resumable {
            return Step::Resume;
        }
        if line.contains(" - Group") || line.contains(" - Solo") {
            return Step::Start("group", None);
        }
        Step::Leave
    }

    fn start(&mut self, line: &str, ts: i64, evidence: &'static str, instance: Option<i64>) {
        self.run = Some(Run::new(line, ts, evidence, instance));
        self.inside = true;
    }

    /// The completion line. A stay it lands in becomes the run.
    fn on_done(&mut self, ts: i64) -> bool {
        if !self.inside {
            let Some(stay) = self.stay.take() else {
                return false;
            };
            self.run = Some(stay);
            self.inside = true;
        }
        let Some(run) = self.run.as_mut().filter(|r| r.done_ts.is_none()) else {
            return false;
        };
        run.done_ts = Some(ts);
        self.runs.push(Run {
            kills: Vec::new(),
            ..run.clone()
        });
        if self.runs.len() > RUNS_CAP {
            self.runs.remove(0);
        }
        true
    }

    /// The chest can print a second after completion. Until the next zone line it still
    /// belongs to this run, but ordinary drops after the finishing kill do not.
    fn on_loot(&mut self, ev: &Event) -> bool {
        let item = ev.str("item").unwrap_or_default();
        if !item.starts_with("Fragment of ")
            || !item.ends_with(" Potential")
            || ev.str("disposition") == Some("destroyed")
        {
            return false;
        }
        let target = if self.inside { &mut self.run } else { &mut self.stay };
        let Some(run) = target else { return false };
        let chest = ev.str("source").is_some_and(is_reward_chest);
        let count = ev.int("count").unwrap_or(1);
        if count <= 0 || (!chest && run.closed_at(ev.ts())) {
            return false;
        }
        let gained = run.fragments.entry(item.to_owned()).or_default();
        gained.total += count;
        if chest {
            gained.chest += count;
        }
        if run.done_ts.is_some() {
            if let Some(last) = self.runs.last_mut() {
                last.fragments.clone_from(&run.fragments);
            }
        }
        self.inside
    }

    fn on_death(&mut self, ev: &Event) -> bool {
        let ts = ev.ts();
        let target = if self.inside {
            self.run.as_mut()
        } else {
            self.stay.as_mut()
        };
        let Some(run) = target.filter(|r| !r.closed_at(ts)) else {
            return false;
        };
        let players = &self.players;
        let is_player = |name: &str| players.is_player(name);
        let ctx = Ctx {
            ts,
            me: &self.me,
            pets: &self.pets,
            is_player: &is_player,
        };
        let verdict = classify(
            ev.str("name").unwrap_or_default(),
            ev.str("killer"),
            ev.bool("bySelf"),
            &ctx,
        );
        if !run.take(verdict, ts) {
            return false;
        }
        if let (Verdict::Count(credit), true) = (verdict, run.kills.len() < KILLS_CAP) {
            run.kills.push(Kill {
                t: ts,
                n: ev.str("name").unwrap_or_default().to_string(),
                c: credit_word(credit),
            });
        }
        // A kill in the completion's second joins the finished run's copy in `runs` too.
        if run.done_ts.is_some() && self.inside {
            if let Some(last) = self.runs.last_mut() {
                last.take(verdict, ts);
            }
        }
        self.inside
    }

    /// An unparsed line: a player shown, an invite to an instance, or your removal from one. True
    /// when the published state moved.
    fn on_line(&mut self, ev: &Event) -> bool {
        let text = message_text_of(ev.raw());
        self.players.line(text, ev.ts());
        if let Some(line) = invite_of(text) {
            self.pending.push(Evidence {
                ts: ev.ts(),
                zone: line,
                exact: true,
                instance: None,
            });
            return false;
        }
        match removed_of(text) {
            Some((who, zone)) if !self.me.is_empty() && id_key(who) == self.me => {
                self.on_removed(ev.ts(), zone)
            }
            _ => false,
        }
    }

    /// Your removal from `zone` (`- Group` / `- Solo` kept, no tier) ends the run of that place.
    fn on_removed(&mut self, ts: i64, zone: &str) -> bool {
        let place = zone_tier(zone).0;
        let Some(run) = self
            .run
            .as_mut()
            .filter(|r| r.removed_ts.is_none() && zone_tier(&r.zone).0 == place)
        else {
            return false;
        };
        run.removed_ts = Some(ts);
        true
    }

    fn state(&self) -> Value {
        let live = self.run.as_ref().map(|r| {
            let mut v = serde_json::to_value(r).unwrap_or(Value::Null);
            v["inside"] = json!(self.inside);
            v
        });
        json!({ "live": live, "runs": self.runs })
    }
}

/// `Malkil has asked you to join the instance: Kedge Keep - Group 0 (Normal).        Would you
/// like to join? ...` → the zone line accepting prints: `0 (Normal)` prints no tier.
pub fn invite_of(text: &str) -> Option<String> {
    let (_, rest) = text.split_once(" has asked you to join the instance: ")?;
    let (zone, _) = rest.split_once(".  ")?;
    let zone = zone.strip_suffix(" 0 (Normal)").unwrap_or(zone).trim();
    (!zone.is_empty()).then(|| zone.to_string())
}

/// `Drywrought has been removed from The Plane of Fear - Group.` → (`Drywrought`, `The Plane of
/// Fear - Group`). The game's own end of an instance, printed for you and for group mates alike;
/// `has been removed from the group.` is the group's line, not this one.
pub fn removed_of(text: &str) -> Option<(&str, &str)> {
    let (who, rest) = text.split_once(" has been removed from ")?;
    let zone = rest.strip_suffix('.')?.trim();
    let one_word = !who.is_empty() && !who.contains(' ');
    (one_word && !zone.is_empty() && zone != "the group").then_some((who, zone))
}

impl EqModule for CrawlKillsModule {
    crate::persist_state!(keep: [], shared: []);

    fn id(&self) -> &'static str {
        "crawlKills"
    }

    fn reset(&mut self) {
        self.clear();
        self.seq = 0;
        self.announce.reset();
    }

    fn on_event(&mut self, ev: &Event, _live: bool) {
        self.seq = ev.seq();
        let changed = match ev.kind_of() {
            Kind::Epoch => {
                self.clear();
                true
            }
            Kind::Zone => self.on_zone(ev.ts(), ev.str("zone").unwrap_or_default()),
            Kind::InstanceCreate => {
                self.pending.push(Evidence {
                    ts: ev.ts(),
                    zone: ev.str("zone").unwrap_or_default().trim().to_string(),
                    exact: false,
                    instance: ev.int("instance"),
                });
                false
            }
            Kind::CrawlDone => self.on_done(ev.ts()),
            Kind::Loot => self.on_loot(ev),
            Kind::Death => self.on_death(ev),
            Kind::PetClaim => {
                self.pets.claim(ev.str("name").unwrap_or_default());
                false
            }
            Kind::Charm => {
                self.pets.charm(ev.str("mob").unwrap_or_default());
                false
            }
            Kind::Uncharm => {
                self.pets.uncharm(ev.str("mob").unwrap_or_default());
                false
            }
            Kind::Unknown | Kind::SelfWho => self.on_line(ev),
            _ => false,
        };
        if changed {
            self.announce.changed(self.seq);
        }
    }

    /// Moves when the live run or the completed runs move, and on a rebirth.
    fn published_seq(&self) -> Option<i64> {
        Some(self.announce.cursor())
    }

    /// `{ live: Run & { inside } | null, runs: Run[] }`.
    fn snapshot(&self) -> Value {
        json!({ "seq": self.seq, "state": self.state() })
    }
}

#[cfg(test)]
#[path = "crawl_kills_tests.rs"]
mod tests;
