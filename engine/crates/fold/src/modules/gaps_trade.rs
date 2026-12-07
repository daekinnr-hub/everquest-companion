//! Two more Gaps checks (owner asks, 2026-10-18), beside `gaps.rs`.
//!
//! MERCHANTS THE WIKI LACKS. An NPC the log shows trading is a merchant: a price quote
//! (`Murga told you, 'That'll be 5 silver 3 copper per Tunic Pattern.'`), a purchase from it, or a
//! sale to it. It is a row unless its mobs.json record is a `{{MerchantPage}}` (`merchant`).
//!
//! FACTIONS A KILL MOVED. The game prints a kill's faction lines just BEFORE the death line, in
//! the same second (`tests/fixtures/g1-group-lifecycle.log`), so the lines read within
//! KILL_FACTION_MS before a death are that kill's. This side only records the pairs; the tab
//! checks each against the mob page's `factions`. The proof lines each pair keeps are served apart,
//! by the `killFactionSamples` module (`gaps_samples.rs`), so a Gaps fetch does not carry them.

use super::gaps_offers::offer_of;
use crate::event::{Event, Kind};
use crate::message_overlay::message_text_of;
use serde_json::{json, Value};
use std::cmp::Reverse;
use std::collections::HashMap;

/// The window the kills module also joins a kill's exp line by (`KILL_EXP_JOIN_MS`).
pub(crate) const KILL_FACTION_MS: i64 = 2_500;

/// The merchant an event shows trading, and how: `quoted`, `bought` (from it), `sold` (to it).
pub fn merchant_of<'a>(ev: &'a Event) -> Option<(&'a str, &'static str)> {
    match ev.kind_of() {
        Kind::Purchase => ev.str("npc").map(|n| (n, "bought")),
        Kind::Coin if ev.str("source") == Some("vendor") => ev.str("npc").map(|n| (n, "sold")),
        // A sell offer (`X told you, 'I'll give you …`) shows a merchant too (owner, 2026-10-20).
        Kind::Unknown => {
            let text = message_text_of(ev.raw());
            let quote = text
                .split_once(" told you, 'That'll be ")
                .map(|(n, _)| (n, "quoted"));
            quote.or_else(|| offer_of(text).map(|o| (o.merchant, "appraised")))
        }
        _ => None,
    }
}

/// One faction line: the faction, the amount it stated, and whether the kill raised it.
pub(super) type FactionLine<'a> = (&'a str, Option<i64>, Option<bool>);

/// `Your faction standing with X has been adjusted by -20.` → `(X, Some(-20), Some(false))`; `…
/// could not possibly get any better.` → `(X, None, Some(true))`: a capped standing states no amount
/// but still says which way the kill pushed it (review 2026-10-19: a raise was filed as lowered).
pub(super) fn faction_of(text: &str) -> Option<FactionLine<'_>> {
    let rest = text.strip_prefix("Your faction standing with ")?;
    if let Some((f, by)) = rest.split_once(" has been adjusted by ") {
        let n: Option<i64> = by
            .trim_end_matches('.')
            .trim_matches(|c| c == '(' || c == ')' || c == ' ')
            .parse()
            .ok();
        return Some((f, n, n.filter(|v| *v != 0).map(|v| v > 0)));
    }
    let (f, way) = rest.split_once(" could not possibly get any ")?;
    Some((f, None, Some(way.starts_with("better"))))
}

/// What some kills showed of one (mob, faction): how many, the amounts stated, the direction.
#[derive(Default, serde::Serialize, serde::Deserialize)]
struct Side {
    n: u32,
    /// Every amount a line stated, with how often: the page writes the most stated one, not a
    /// one-off cap-clipped hit (`Gem Choppers` 5 x369, 4 x1).
    adjusts: HashMap<i64, u32>,
    /// Which way the kill pushed it, from an amount's sign or a capped line's word.
    raised: Option<bool>,
}

impl Side {
    fn add(&mut self, adjust: Option<i64>, raised: Option<bool>) {
        self.n += 1;
        if let Some(a) = adjust {
            *self.adjusts.entry(a).or_default() += 1;
        }
        self.raised = raised.or(self.raised);
    }

    /// Every stated amount with its count, the most stated first; a tie goes to the larger hit.
    fn stated(&self) -> Vec<(i64, u32)> {
        let mut all: Vec<(i64, u32)> = self.adjusts.iter().map(|(a, n)| (*a, *n)).collect();
        all.sort_by_key(|(a, n)| (Reverse(*n), Reverse(a.abs()), Reverse(*a)));
        all
    }

    /// `n`, and `adjust`, `raised`, `adjusts` as far as a line stated them, onto `row`.
    fn serve_into(&self, row: &mut Value) {
        row["n"] = json!(self.n);
        let stated = self.stated();
        if let Some((a, _)) = stated.first() {
            row["adjust"] = json!(a);
            row["raised"] = json!(*a > 0);
            row["adjusts"] = json!(stated);
        } else if let Some(r) = self.raised {
            row["raised"] = json!(r);
        }
    }
}

/// One (mob, faction) pair the log showed: over every kill, the zone last seen in, and per zone
/// the kill was in (owner, 2026-11-28: one name in two zones is two mobs, and a page titled with
/// its zone takes only its own zone's factions; tiers apart, as printed, first seen first).
#[derive(serde::Serialize, serde::Deserialize)]
struct Pair {
    mob: String,
    faction: String,
    zone: String,
    all: Side,
    zones: Vec<(String, Side)>,
}

#[derive(Default, serde::Serialize, serde::Deserialize)]
pub struct KillFactions {
    /// Faction lines not yet claimed by a death, with when they were read.
    pending: Vec<(String, i64, Option<i64>, Option<bool>)>,
    #[serde(with = "crate::persist::pairs")]
    pairs: HashMap<(String, String), Pair>,
}

impl KillFactions {
    pub fn clear(&mut self) {
        self.pending.clear();
        self.pairs.clear();
    }

    /// A faction line, held for the death that follows it.
    pub fn line(&mut self, ev: &Event) {
        if let Some((f, adjust, raised)) = faction_of(message_text_of(ev.raw())) {
            self.pending.push((f.to_string(), ev.ts(), adjust, raised));
        }
    }

    /// A death (`ev`, of `mob`): the faction lines just before it are its kill's. True when a pair
    /// was recorded.
    pub fn death(&mut self, ev: &Event, mob: &str, zone: Option<&str>) -> bool {
        let mut any = false;
        for (faction, at, adjust, raised) in std::mem::take(&mut self.pending) {
            if ev.ts() - at > KILL_FACTION_MS {
                continue;
            }
            let key = (mob.to_lowercase(), faction.to_lowercase());
            let pair = self.pairs.entry(key).or_insert_with(|| Pair {
                mob: mob.to_string(),
                faction,
                zone: String::new(),
                all: Side::default(),
                zones: Vec::new(),
            });
            pair.all.add(adjust, raised);
            pair.zone = zone.unwrap_or_default().to_string();
            if !pair.zone.is_empty() {
                match pair.zones.iter_mut().find(|(z, _)| *z == pair.zone) {
                    Some((_, side)) => side.add(adjust, raised),
                    None => {
                        let mut side = Side::default();
                        side.add(adjust, raised);
                        pair.zones.push((pair.zone.clone(), side));
                    }
                }
            }
            any = true;
        }
        any
    }

    /// `[{mob, faction, n, zone, adjust?, raised?, adjusts?, zones?}]`, by mob then faction. `adjusts`
    /// is every stated amount with its count (`[[amount, count]]`, `adjust` first): the join of two
    /// logs (`mergeGaps.ts joinKillFaction`) adds them, so a one-off clipped hit in one log cannot
    /// outvote the other log's kills. `zones` is the same per zone the kills were in (`[{zone, n,
    /// adjust?, raised?, adjusts?}]`), served only when a kill had a zone. No proof lines: they were
    /// most of a Gaps fetch (perf review, 2026-10-20: 458 of 951 KB on the owner's October log), and
    /// only an open faction row or a Copy reads them, from `killFactionSamples` (`gaps_samples.rs`).
    pub fn serve(&self) -> Value {
        let mut pairs: Vec<&Pair> = self.pairs.values().collect();
        pairs.sort_by(|a, b| a.mob.cmp(&b.mob).then_with(|| a.faction.cmp(&b.faction)));
        let rows = pairs.iter().map(|p| {
            let mut row = json!({ "mob": p.mob, "faction": p.faction, "zone": p.zone });
            p.all.serve_into(&mut row);
            if !p.zones.is_empty() {
                let zones = p.zones.iter().map(|(z, side)| {
                    let mut one = json!({ "zone": z });
                    side.serve_into(&mut one);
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
    use super::{merchant_of, KillFactions};
    use crate::event::Event;

    fn ev(json: &str) -> Event<'static> {
        Event::from_json(json).expect("a JSON object")
    }

    fn line(text: &str, ts: i64) -> Event<'static> {
        ev(&format!(
            r#"{{"kind":"unknown","ts":{ts},"seq":1,"raw":"[Wed Jul 29 01:23:12 2026] {text}"}}"#
        ))
    }

    fn death(text: &str, ts: i64) -> Event<'static> {
        ev(&format!(
            r#"{{"kind":"death","ts":{ts},"seq":2,"raw":"[Mon Oct 19 23:56:47 2026] {text}"}}"#
        ))
    }

    #[test]
    fn a_quote_a_purchase_and_a_sale_each_name_a_merchant() {
        let quote = line(
            "Murga told you, 'That'll be 5 silver 3 copper per Tunic Pattern.'",
            1,
        );
        assert_eq!(merchant_of(&quote), Some(("Murga", "quoted")));
        let bought = ev(
            r#"{"kind":"purchase","npc":"Klok Koglin","item":"Bread","ts":1,"seq":1,"raw":"x"}"#,
        );
        assert_eq!(merchant_of(&bought), Some(("Klok Koglin", "bought")));
        let sold =
            ev(r#"{"kind":"coin","source":"vendor","npc":"Zok Zribb","ts":1,"seq":1,"raw":"x"}"#);
        assert_eq!(merchant_of(&sold), Some(("Zok Zribb", "sold")));
        let offer = line(
            "Klok Koglin told you, 'I'll give you 3 copper per Rat Ear'",
            1,
        );
        assert_eq!(merchant_of(&offer), Some(("Klok Koglin", "appraised")));
        assert_eq!(merchant_of(&line("Soandso tells you, 'hi'", 1)), None);
    }

    #[test]
    fn faction_lines_just_before_a_death_are_its_kill_and_older_ones_are_not() {
        let mut k = KillFactions::default();
        k.line(&line(
            "Your faction standing with Undead Frogloks of Guk has been adjusted by -20.",
            1_000,
        ));
        k.line(&line(
            "Your faction standing with Frogloks of Guk could not possibly get any better.",
            1_000,
        ));
        let knight = death("A zol ghoul knight has been slain by Rykkerr!", 1_500);
        assert!(k.death(&knight, "a zol ghoul knight", Some("Lower Guk")));
        k.line(&line(
            "Your faction standing with Turn-in Faction has been adjusted by 10.",
            2_000,
        ));
        assert!(
            !k.death(&death("You have slain a rat!", 60_000), "a rat", None),
            "a faction line a minute old is no kill's"
        );
        let served = k.serve();
        let pairs: Vec<(&str, &str)> = served
            .as_array()
            .expect("an array")
            .iter()
            .map(|p| {
                (
                    p["mob"].as_str().unwrap_or(""),
                    p["faction"].as_str().unwrap_or(""),
                )
            })
            .collect();
        assert_eq!(
            pairs,
            vec![
                ("a zol ghoul knight", "Frogloks of Guk"),
                ("a zol ghoul knight", "Undead Frogloks of Guk")
            ]
        );
        assert_eq!(served[1]["adjust"], -20, "the amount a line stated is kept");
        assert!(
            served[0].get("adjust").is_none(),
            "a capped line states none"
        );
        assert_eq!(served[0]["raised"], true, "but a capped better is a raise");
        assert_eq!(served[1]["raised"], false);
    }

    #[test]
    fn every_stated_amount_is_served_with_its_count_so_two_logs_can_be_weighed() {
        let mut k = KillFactions::default();
        let mut kill = |text: &str, ts: i64| {
            k.line(&line(
                &format!("Your faction standing with Gem Choppers {text}"),
                ts,
            ));
            k.death(
                &death("You have slain a guard!", ts),
                "a guard",
                Some("Ak'Anon"),
            );
        };
        for i in 0..369 {
            kill("has been adjusted by -5.", i * 10_000);
        }
        // One hit clipped at the floor, then the capped line, which states no amount.
        kill("has been adjusted by -4.", 4_000_000);
        kill("could not possibly get any worse.", 4_010_000);
        let served = k.serve();
        assert_eq!(served[0]["n"], 371);
        assert_eq!(served[0]["adjust"], -5, "the amount most lines stated");
        assert_eq!(
            served[0]["adjusts"],
            serde_json::json!([[-5, 369], [-4, 1]])
        );
        assert_eq!(served[0]["raised"], false);
    }

    #[test]
    fn a_pair_with_no_stated_amount_serves_no_counts_and_a_tie_goes_to_the_larger_hit() {
        let mut k = KillFactions::default();
        k.line(&line(
            "Your faction standing with Pests could not possibly get any worse.",
            1_000,
        ));
        k.death(&death("You have slain a rat!", 1_000), "a rat", None);
        for (by, ts) in [(-4, 20_000), (-5, 30_000)] {
            k.line(&line(
                &format!("Your faction standing with Snakes has been adjusted by {by}."),
                ts,
            ));
            k.death(&death("You have slain a snake!", ts), "a snake", None);
        }
        let served = k.serve();
        assert!(
            served[0].get("adjusts").is_none(),
            "a capped line states none"
        );
        assert_eq!(served[1]["adjust"], -5);
        assert_eq!(served[1]["adjusts"], serde_json::json!([[-5, 1], [-4, 1]]));
        assert!(
            served[0].get("zones").is_none(),
            "no kill had a zone: none is served"
        );
    }

    /// Owner, 2026-11-28: the Warrens kobolds' Clan Kolbok is no Rathe Mountains kobold's. A pair
    /// keeps each zone's kills apart beside its whole count and its zone last seen.
    #[test]
    fn each_zone_keeps_its_own_kills_amounts_and_direction() {
        let mut k = KillFactions::default();
        let mut kill = |text: &str, ts: i64, zone: Option<&str>| {
            k.line(&line(
                &format!("Your faction standing with Clan Kolbok {text}"),
                ts,
            ));
            k.death(&death("You have slain a kobold!", ts), "a kobold", zone);
        };
        kill("has been adjusted by -5.", 1_000, Some("The Warrens"));
        kill("has been adjusted by -5.", 10_000, Some("The Warrens"));
        kill(
            "could not possibly get any worse.",
            20_000,
            Some("The Rathe Mountains"),
        );
        kill("has been adjusted by -3.", 30_000, None);
        let served = k.serve();
        assert_eq!(served[0]["n"], 4);
        assert_eq!(served[0]["zone"], "", "the last kill had no zone");
        assert_eq!(served[0]["adjusts"], serde_json::json!([[-5, 2], [-3, 1]]));
        assert_eq!(
            served[0]["zones"],
            serde_json::json!([
                { "zone": "The Warrens", "n": 2, "adjust": -5, "raised": false, "adjusts": [[-5, 2]] },
                { "zone": "The Rathe Mountains", "n": 1, "raised": false }
            ])
        );
    }
}
