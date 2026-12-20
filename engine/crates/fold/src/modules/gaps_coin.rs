//! Corpse coin per mob (review E3; owner, 2026-10-19): the range a mob page's `MONEY DROPS` block
//! states, from what the player's kills paid.
//!
//! Legends hands a kill's coin over AT the kill: `You receive 3 platinum, 5 gold and 8 copper from
//! the corpse.` prints just before the death line, in the same second, exactly as the faction
//! lines do (measured on the owner's log 2026-10-19: 5,576 of 5,689 coin lines claimed by a death
//! in the 2.5 s window). So a death claims ONE coin line read within KILL_COIN_MS before it, the
//! oldest still held (one corpse, one line; two deaths in a second each take their own).
//!
//! Every tier is one place (owner, 2026-10-19), and the coin agrees: on the owner's log the 32 mobs
//! killed 5+ times both in an instance tier and outside paid alike (a gorgon 3.9 platinum on average
//! outside, 4.2 inside; 2,162 tier lines, 3,392 open-world).
//!
//! NEVER "none". The game prints nothing for a kill that paid nothing and nothing for an empty
//! corpse, and some mobs pay rarely (a basilisk 2 kills in 103, both genuine), so no run of coinless
//! kills proves a mob drops no money. Only coin seen is served.
//!
//! PER ZONE TOO (owner, 2026-11-28: "can't we map this when it drops based on the zone I'm in and the
//! mob was killed in?"). One name can be two mobs: `a kobold` in the Rathe Mountains and in the
//! Warrens pay differently, and a page titled with its zone (`A kobold (Rathe Mountains)`) may state
//! only its own zone's coin. So each mob's range is also kept per zone the player stood in at the
//! kill, as the zone line printed it (tiers apart; the reader folds them), and served as `zones`. A
//! kill before the log's first zone line has no zone: it is in the name's range alone.

use crate::event::Event;
use crate::message_overlay::message_text_of;
use serde_json::{json, Value};
use std::collections::HashMap;

/// The faction window (`gaps_trade.rs` KILL_FACTION_MS): the coin line prints in the kill's second.
const KILL_COIN_MS: i64 = 2_500;
/// The page's order: platinum, gold, silver, copper.
const DENOMS: [&str; 4] = ["platinum", "gold", "silver", "copper"];

type Coins = [i64; 4];

/// `You receive 3 platinum, 5 gold and 8 copper from the corpse.` → `[3, 5, 0, 8]`.
pub fn corpse_coins(text: &str) -> Option<Coins> {
    let clause = text
        .strip_prefix("You receive ")?
        .strip_suffix(" from the corpse.")?;
    let mut out = [0; 4];
    let mut any = false;
    for part in clause.split(", ").flat_map(|p| p.split(" and ")) {
        let (n, denom) = part.trim().split_once(' ')?;
        let at = DENOMS.iter().position(|d| *d == denom)?;
        out[at] = n.replace(',', "").parse().ok()?;
        any = true;
    }
    any.then_some(out)
}

/// How many kills paid, and each denomination's least and most.
#[derive(Clone, Copy, serde::Serialize, serde::Deserialize)]
struct Tally {
    n: u32,
    min: Coins,
    max: Coins,
}

impl Tally {
    /// No kill yet: the first `add` sets the range to its coins.
    fn of(coins: Coins) -> Self {
        Self {
            n: 0,
            min: coins,
            max: coins,
        }
    }

    fn add(&mut self, coins: Coins) {
        self.n += 1;
        for ((lo, hi), c) in self.min.iter_mut().zip(self.max.iter_mut()).zip(coins) {
            *lo = (*lo).min(c);
            *hi = (*hi).max(c);
        }
    }

    fn served(&self) -> Value {
        json!({ "n": self.n, "min": self.min, "max": self.max })
    }
}

/// One mob's coin over every kill, and per zone the kill was in (first seen first).
#[derive(serde::Serialize, serde::Deserialize)]
struct Range {
    mob: String,
    all: Tally,
    zones: Vec<(String, Tally)>,
}

#[derive(Default, serde::Serialize, serde::Deserialize)]
pub struct KillCoin {
    /// Corpse coin lines not yet claimed by a death, with when they were read.
    pending: Vec<(Coins, i64)>,
    mobs: HashMap<String, Range>,
}

impl KillCoin {
    pub fn clear(&mut self) {
        self.pending.clear();
        self.mobs.clear();
    }

    /// A `coin` event: a corpse's coin is held for the death that follows it.
    pub fn line(&mut self, ev: &Event) {
        if ev.str("source") != Some("corpse") {
            return;
        }
        if let Some(c) = corpse_coins(message_text_of(ev.raw())) {
            self.pending.push((c, ev.ts()));
        }
    }

    /// A death in `zone` claims the oldest coin line held within the window. True when one was recorded.
    pub fn death(&mut self, mob: &str, ts: i64, zone: Option<&str>) -> bool {
        self.pending.retain(|(_, at)| ts - at <= KILL_COIN_MS);
        if self.pending.is_empty() {
            return false;
        }
        let (coins, _) = self.pending.remove(0);
        let range = self
            .mobs
            .entry(mob.to_lowercase())
            .or_insert_with(|| Range {
                mob: mob.to_string(),
                all: Tally::of(coins),
                zones: Vec::new(),
            });
        range.all.add(coins);
        if let Some(zone) = zone.filter(|z| !z.is_empty()) {
            match range.zones.iter_mut().find(|(z, _)| z == zone) {
                Some((_, t)) => t.add(coins),
                None => {
                    let mut t = Tally::of(coins);
                    t.add(coins);
                    range.zones.push((zone.to_string(), t));
                }
            }
        }
        true
    }

    /// `[{mob, n, min: [p, g, s, c], max: [p, g, s, c], zones?: [{zone, n, min, max}]}]`, by mob;
    /// `zones` only when a paying kill had a zone.
    pub fn serve(&self) -> Value {
        let mut ranges: Vec<&Range> = self.mobs.values().collect();
        ranges.sort_by(|a, b| a.mob.cmp(&b.mob));
        let rows = ranges.iter().map(|r| {
            let mut row = r.all.served();
            row["mob"] = json!(r.mob);
            if !r.zones.is_empty() {
                let zones = r.zones.iter().map(|(z, t)| {
                    let mut one = t.served();
                    one["zone"] = json!(z);
                    one
                });
                row["zones"] = Value::Array(zones.collect());
            }
            row
        });
        Value::Array(rows.collect())
    }
}

#[cfg(test)]
mod tests {
    use super::{corpse_coins, KillCoin};
    use crate::event::Event;

    fn coin(text: &str, ts: i64) -> Event<'static> {
        Event::from_json(&format!(
            r#"{{"kind":"coin","source":"corpse","ts":{ts},"seq":1,"raw":"[Tue Oct 06 18:20:21 2026] {text}"}}"#
        ))
        .expect("a JSON object")
    }

    #[test]
    fn every_coin_sentence_the_log_prints_reads_in_page_order() {
        assert_eq!(
            corpse_coins("You receive 7 copper from the corpse."),
            Some([0, 0, 0, 7])
        );
        assert_eq!(
            corpse_coins("You receive 3 platinum, 5 gold and 8 copper from the corpse."),
            Some([3, 5, 0, 8])
        );
        assert_eq!(
            corpse_coins("You receive 1 platinum, 2 gold, 3 silver and 4 copper from the corpse."),
            Some([1, 2, 3, 4])
        );
        assert_eq!(
            corpse_coins("You receive 4 silver and 1 copper from the corpse."),
            Some([0, 0, 4, 1])
        );
        assert_eq!(
            corpse_coins("You receive 2 platinum from Murga for the Bone Chips(s)."),
            None
        );
    }

    #[test]
    fn a_death_claims_one_coin_line_just_before_it_and_an_old_line_is_no_kills() {
        let mut k = KillCoin::default();
        k.line(&coin("You receive 9 copper from the corpse.", 1_000));
        k.line(&coin(
            "You receive 4 silver and 1 copper from the corpse.",
            1_000,
        ));
        assert!(k.death("a rabid kobold", 1_000, None));
        assert!(
            k.death("A rabid kobold", 1_000, None),
            "the second corpse takes the second line"
        );
        assert!(
            !k.death("a rabid kobold", 2_000, None),
            "no line left: nothing recorded"
        );
        k.line(&coin("You receive 1 gold from the corpse.", 6_000));
        assert!(
            !k.death("a rabid kobold", 60_000, None),
            "a line a minute old is no kill's"
        );
        let served = k.serve();
        assert_eq!(served[0]["n"], 2);
        assert_eq!(served[0]["min"], serde_json::json!([0, 0, 0, 1]));
        assert_eq!(served[0]["max"], serde_json::json!([0, 0, 4, 9]));
        assert!(
            served[0].get("zones").is_none(),
            "no kill had a zone: none is served"
        );
    }

    /// Owner, 2026-11-28: the Warrens kobolds' gold is no Rathe Mountains kobold's. One name, two
    /// zones: the name's range spans both, each zone keeps its own (tiers apart, as printed), and a
    /// kill with no zone is in the name's range alone.
    #[test]
    fn each_zone_keeps_its_own_range_beside_the_names() {
        let mut k = KillCoin::default();
        let mut kill = |text: &str, ts: i64, zone: Option<&str>| {
            k.line(&coin(text, ts));
            assert!(k.death("a kobold", ts, zone));
        };
        kill(
            "You receive 2 gold from the corpse.",
            1_000,
            Some("The Warrens"),
        );
        kill(
            "You receive 7 copper from the corpse.",
            10_000,
            Some("The Rathe Mountains"),
        );
        kill(
            "You receive 3 silver and 1 copper from the corpse.",
            20_000,
            Some("The Rathe Mountains 2 (Adaptive)"),
        );
        kill(
            "You receive 9 copper from the corpse.",
            30_000,
            Some("The Rathe Mountains"),
        );
        kill("You receive 5 gold from the corpse.", 40_000, None);
        let served = k.serve();
        assert_eq!(served[0]["n"], 5);
        assert_eq!(served[0]["max"], serde_json::json!([0, 5, 3, 9]));
        assert_eq!(
            served[0]["zones"],
            serde_json::json!([
                { "zone": "The Warrens", "n": 1, "min": [0, 2, 0, 0], "max": [0, 2, 0, 0] },
                { "zone": "The Rathe Mountains", "n": 2, "min": [0, 0, 0, 7], "max": [0, 0, 0, 9] },
                { "zone": "The Rathe Mountains 2 (Adaptive)", "n": 1, "min": [0, 0, 3, 1], "max": [0, 0, 3, 1] }
            ])
        );
    }
}
