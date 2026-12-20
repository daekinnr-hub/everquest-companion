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
//!
//! `raidTs`/`raidTask`/`raidStep`: the weekly raid tasks' lines as printed (`assigned`, `updated`), the task's whole
//! name (`Fragment of the Void - Trakanon - Weekly`). The Kunark tasks print no `given` line (owner's log, Dec 9 to 15,
//! 2026), so the week is counted from these; the app joins them (`shared/weeklyRaids.ts`), this module claims nothing
//! about which update finished a task.
//!
//! `gotTs`/`gotItem`/`gotVia`/`gotCount`: every item that reached you without a corpse or a purchase line (owner,
//! 2026-12-06, the Currencies table's "Total acquired" and the "new since your export" warning): `given` (`You have
//! been given: X`), `inventory` (`X has been placed in your inventory!`), `parcel` (a parcel delivery, with its
//! count) and `bought` (an item bought with a currency). `spendTs`/`spendCurrency`/`spendAmount`: what such a buy
//! cost (`You receive Bixie Stinger from Klok Lagnoz for the 1 Token of Reclamation.`), a currency going out.

use super::gaps::quests::task_of;
use super::progression::cap_drop;
use crate::event::{Event, Kind};
use crate::message_overlay::message_text_of;
use serde::Serialize;

/// Crawls run a few dozen a week; this covers years.
const CRAWL_CAP: usize = 4_000;
const TOKEN_CAP: usize = 4_000;
/// The item the fifth eligible crawl hands over (no apostrophe, unlike the task's name).
const TOKEN_ITEM: &str = "Dungeon Crawlers Reincarnation Token";
/** The void mote a weekly raid task hands over (at most three a week). */
const VOID_MOTE_ITEM: &str = "Void-Touched Potential";
const VOID_CAP: usize = 4_000;
/// The weekly raid tasks: the old raids' and the Kunark raids'.
const RAID_TASKS: [&str; 2] = ["Potential of the Void - ", "Fragment of the Void - "];
const RAID_CAP: usize = 4_000;
/// Arrivals without a corpse run a few hundred over months.
const GOT_CAP: usize = 4_000;
const SPEND_CAP: usize = 4_000;
/// The arrival kinds `got*` keeps (a combine is the crafting module's, an overflow a duplicate of a delivery).
const GOT_VIAS: [&str; 4] = ["given", "inventory", "parcel", "bought"];

#[derive(Debug, Clone, Default, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Crawls {
    crawl_ts: Vec<i64>,
    token_ts: Vec<i64>,
    token_step: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    void_ts: Vec<i64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    raid_ts: Vec<i64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    raid_task: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    raid_step: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    got_ts: Vec<i64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    got_item: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    got_via: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    got_count: Vec<i64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    spend_ts: Vec<i64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    spend_currency: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    spend_amount: Vec<i64>,
    #[serde(skip_serializing_if = "crate::persist::output_only", default)]
    dropped_crawl: bool,
    #[serde(skip_serializing_if = "crate::persist::output_only", default)]
    dropped_token: bool,
}

impl Crawls {
    /// Folds one event. True when a column moved.
    pub fn fold(&mut self, ev: &Event) -> bool {
        let got = ev.kind_of() == Kind::ItemReceived && self.push_got(ev);
        got | self.fold_crawl(ev)
    }

    fn fold_crawl(&mut self, ev: &Event) -> bool {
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
            Kind::Unknown => self.push_raid(ev.ts(), message_text_of(ev.raw())),
            _ => false,
        }
    }

    /// A weekly raid task's line. True when a column moved.
    fn push_raid(&mut self, ts: i64, text: &str) -> bool {
        let Some(task) = task_of(text) else {
            return false;
        };
        if !RAID_TASKS.iter().any(|p| task.starts_with(p)) || !task.ends_with(" - Weekly") {
            return false;
        }
        let step = if text.starts_with("You have been assigned") {
            "assigned"
        } else {
            "updated"
        };
        self.raid_ts.push(ts);
        self.raid_task.push(task.to_string());
        self.raid_step.push(step.to_string());
        true
    }

    /// An arrival `GOT_VIAS` names, and a currency buy's cost. True when a column moved.
    fn push_got(&mut self, ev: &Event) -> bool {
        let (Some(via), Some(item)) = (ev.str("via"), ev.str("item")) else {
            return false;
        };
        if !GOT_VIAS.contains(&via) {
            return false;
        }
        self.got_ts.push(ev.ts());
        self.got_item.push(item.to_string());
        self.got_via.push(via.to_string());
        self.got_count.push(ev.int("count").unwrap_or(1).max(1));
        if let (Some(currency), Some(amount)) = (ev.str("source"), ev.int("amount")) {
            self.spend_ts.push(ev.ts());
            self.spend_currency.push(currency.to_string());
            self.spend_amount.push(amount);
        }
        true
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
        let r = cap_drop(RAID_CAP, self.raid_ts.len());
        self.raid_ts.drain(0..r);
        self.raid_task.drain(0..r);
        self.raid_step.drain(0..r);
        let g = cap_drop(GOT_CAP, self.got_ts.len());
        self.got_ts.drain(0..g);
        self.got_item.drain(0..g);
        self.got_via.drain(0..g);
        self.got_count.drain(0..g);
        let s = cap_drop(SPEND_CAP, self.spend_ts.len());
        self.spend_ts.drain(0..s);
        self.spend_currency.drain(0..s);
        self.spend_amount.drain(0..s);
        (c + t + v + r + g + s) as i64
    }

    /// The oldest instant both columns are still complete from, once either has dropped.
    pub fn floor(&self) -> Option<i64> {
        let crawl = self.crawl_ts.first().filter(|_| self.dropped_crawl);
        let token = self.token_ts.first().filter(|_| self.dropped_token);
        crawl.into_iter().chain(token).copied().max()
    }
}
