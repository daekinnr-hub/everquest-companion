//! `progression`'s Dungeon Crawl columns (owner, 2026-11-28: "the engine should read from the log
//! anything it can that helps get accurate data").
//!
//! `crawlTs`: one row per `You have completed the Dungeon Crawl and earned reward loot!`, the zone
//! read by timestamp against the zone bands like every other sample. `tokenTs`/`tokenStep`: the
//! reincarnation token's task lines as printed (`assigned`, `updated`, `held`), plus `given` for
//! the fifth crawl's `You have been given: Dungeon Crawlers Reincarnation Token`; the app joins them
//! to completions by second, so this module claims nothing about which crawl counted.
//!
//! `voidTs`: one row per `You have been given: Void-Touched Potential` (owner, 2026-12-06: "calculate void motes
//! based on completing the weekly raids (3 max per week)"). The app counts the week's from it; spending one on gear
//! prints nothing, so this is what came in, never what is held.

use super::progression::cap_drop;
use crate::event::{Event, Kind};
use serde::Serialize;

/// Crawls run a few dozen a week; this covers years.
const CRAWL_CAP: usize = 4_000;
const TOKEN_CAP: usize = 4_000;
/// The item the fifth eligible crawl hands over (no apostrophe, unlike the task's name).
const TOKEN_ITEM: &str = "Dungeon Crawlers Reincarnation Token";
/** The void mote a weekly raid task hands over (at most three a week). */
const VOID_MOTE_ITEM: &str = "Void-Touched Potential";
const VOID_CAP: usize = 4_000;

#[derive(Debug, Clone, Default, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Crawls {
    crawl_ts: Vec<i64>,
    token_ts: Vec<i64>,
    token_step: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    void_ts: Vec<i64>,
    #[serde(skip_serializing_if = "crate::persist::output_only", default)]
    dropped_crawl: bool,
    #[serde(skip_serializing_if = "crate::persist::output_only", default)]
    dropped_token: bool,
}

impl Crawls {
    /// Folds one event. True when a column moved.
    pub fn fold(&mut self, ev: &Event) -> bool {
        match ev.kind_of() {
            Kind::CrawlDone => {
                self.crawl_ts.push(ev.ts());
                true
            }
            Kind::CrawlToken => self.push_token(ev.ts(), ev.str("step").unwrap_or_default()),
            Kind::ItemReceived if ev.str("item") == Some(TOKEN_ITEM) => {
                self.push_token(ev.ts(), "given")
            }
            Kind::ItemReceived if ev.str("item") == Some(VOID_MOTE_ITEM) => {
                self.void_ts.push(ev.ts());
                true
            }
            _ => false,
        }
    }

    fn push_token(&mut self, ts: i64, step: &str) -> bool {
        self.token_ts.push(ts);
        self.token_step.push(step.to_string());
        true
    }

    /// Enforce both caps. Returns how many entries went.
    pub fn trim(&mut self) -> i64 {
        let c = cap_drop(CRAWL_CAP, self.crawl_ts.len());
        self.crawl_ts.drain(0..c);
        let t = cap_drop(TOKEN_CAP, self.token_ts.len());
        self.token_ts.drain(0..t);
        self.token_step.drain(0..t);
        self.dropped_crawl |= c > 0;
        self.dropped_token |= t > 0;
        let v = cap_drop(VOID_CAP, self.void_ts.len());
        self.void_ts.drain(0..v);
        (c + t + v) as i64
    }

    /// The oldest instant both columns are still complete from, once either has dropped.
    pub fn floor(&self) -> Option<i64> {
        let crawl = self.crawl_ts.first().filter(|_| self.dropped_crawl);
        let token = self.token_ts.first().filter(|_| self.dropped_token);
        crawl.into_iter().chain(token).copied().max()
    }
}
