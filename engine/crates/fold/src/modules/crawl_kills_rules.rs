//! `crawlKills`' one decision: does this death line credit the Dungeon Crawl, and to whom.
//!
//! Measured on the owner's logs (2026-08-12 to 2026-12-04, 96 completed crawls; MEASURED.md
//! "Dungeon Crawl kill counts"):
//!
//! - Kills by you, your pet, the group (players and their pets) and the entrance guards all count.
//!   New Sebilis Expedition 4 (Refined) completes at the 37th such kill in 32 of 39 runs; the six
//!   runs with guard kills reach 37 only with them (4 of 6 exactly).
//! - A slain NPC pet (`a spiderling pet`, `A Vitrified Skeleton pet`, `<Name>`s warder`) does not
//!   count: in run after run the completion came at the 37th kill that was no pet.
//! - A friend slain is no kill: you (`You have been slain` is another event), a player, a summoned
//!   pet's name, your own pet, a guard or a guard's pet.
//!
//! Guards are told by name: the New Sebilis guards are `Trooper Axyl`, `Trooper Kraer`,
//! `Trooper Loxra` and `Crusader Graez`, each with a `<guard> pet`. Any `Trooper <Name>` or
//! `Crusader <Name>` killer counts as a guard, so a renamed or added guard still counts.
//!
//! NPCs the game stopped counting toward completion are skipped from the day it stopped
//! (`NO_CRAWL_CREDIT`); a kill before that day keeps the old rule.

use crate::jsfn::starts_with_you_word;
use eqlog::names::{id_key, is_player_shaped_name, is_summoned_pet_name};
use std::collections::HashSet;

/// Who a counted kill is credited to. The hover's breakdown, in this order.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Credit {
    You,
    Pet,
    Group,
    Guards,
    /// A killerless `X died.`, or an NPC killer that is no guard and not your charm (a group
    /// member's charmed pet).
    Other,
}

/// What one death line does to the count.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Verdict {
    Count(Credit),
    /// An NPC's pet slain by a friend: shown as "pets not counted", never counted.
    PetExcluded,
    Skip,
}

/// Your pets, bound the way `progression` binds them: summoned pets (pet-claim tells) follow you
/// through zone lines, charmed ones do not, and a claim from a name ever charmed re-arms the charm.
#[derive(Default, serde::Serialize, serde::Deserialize)]
pub struct Pets {
    claimed: HashSet<String>,
    charmed: HashSet<String>,
    ever_charmed: HashSet<String>,
}

impl Pets {
    pub fn claim(&mut self, name: &str) {
        let key = id_key(name);
        if self.ever_charmed.contains(&key) {
            self.charmed.insert(key);
        } else {
            self.claimed.insert(key);
        }
    }

    pub fn charm(&mut self, name: &str) {
        let key = id_key(name);
        self.charmed.insert(key.clone());
        self.ever_charmed.insert(key);
    }

    pub fn uncharm(&mut self, name: &str) {
        self.charmed.remove(&id_key(name));
    }

    /// A zone line: charm cannot survive it.
    pub fn zoned(&mut self) {
        self.charmed.clear();
    }

    pub fn clear(&mut self) {
        *self = Self::default();
    }

    pub fn is_mine(&self, name: &str) -> bool {
        let key = id_key(name);
        self.claimed.contains(&key) || self.charmed.contains(&key)
    }
}

/// The official hotfix notes of 2026-12-10 (listing stamp 2026-12-10T21:00:00Z): "Lhranc in The
/// City of Mist and Black Dire in The Castle of Mistmoore no longer count toward Dungeon Crawl
/// completion."
const HOTFIX_2026_12_10_MS: i64 = 1_796_936_400_000;

/// NPCs whose kill no longer counts toward a crawl, each with the instant the game stopped
/// counting it, by the name the death line prints. The 2026-12-11 hotfix also took the "Epic
/// Quest NPCs" of Mistmoore, The Hole and other crawls out of the count without naming them: one
/// goes here only when the game names it (plans/2026-12-15-patch-check.md).
const NO_CRAWL_CREDIT: [(&str, i64); 2] = [
    ("Lhranc", HOTFIX_2026_12_10_MS),
    ("Black Dire", HOTFIX_2026_12_10_MS),
];

/// Does the game no longer count this NPC's death toward a crawl at `ts`?
pub fn no_crawl_credit(victim: &str, ts: i64) -> bool {
    let v = victim.trim();
    NO_CRAWL_CREDIT
        .iter()
        .any(|(name, from)| ts >= *from && v.eq_ignore_ascii_case(name))
}

/// What the classifier needs to know about the world.
pub struct Ctx<'a> {
    /// When the death line was written (epoch ms): which counting rule it falls under.
    pub ts: i64,
    /// The log's character, as an identity key (empty when unknown).
    pub me: &'a str,
    pub pets: &'a Pets,
    /// Is this name a player the log has shown (chat, group, `/who`)?
    pub is_player: &'a dyn Fn(&str) -> bool,
}

/// `Trooper <Name>` / `Crusader <Name>`, or that guard's `<guard> pet`.
pub fn is_guard(name: &str) -> bool {
    let n = name.trim();
    let n = n.strip_suffix(" pet").unwrap_or(n);
    let Some((title, rest)) = n.split_once(' ') else {
        return false;
    };
    (title == "Trooper" || title == "Crusader") && is_player_shaped_name(rest)
}

/// An NPC's pet by its name: `a spiderling pet`, `<Name>`s warder`, `<Name>'s familiar`.
pub fn is_npc_pet(name: &str) -> bool {
    let n = name.trim_end();
    n.ends_with(" pet")
        || ["`s warder", "'s warder", "`s familiar", "'s familiar"]
            .iter()
            .any(|tail| n.ends_with(tail))
}

/// Who the killer is, or `None` when the line is the third-person twin of your own kill.
/// `Err(())` marks an NPC killer that is no guard and not yours.
fn killer_credit(killer: Option<&str>, by_self: bool, ctx: &Ctx) -> Option<Result<Credit, ()>> {
    if by_self {
        return Some(Ok(Credit::You));
    }
    let Some(k) = killer.map(str::trim).filter(|k| !k.is_empty()) else {
        return Some(Ok(Credit::Other));
    };
    // `X has been slain by You` repeats `You have slain X`; counting it would count you twice.
    if starts_with_you_word(k) || (!ctx.me.is_empty() && id_key(k) == ctx.me) {
        return None;
    }
    if ctx.pets.is_mine(k) {
        return Some(Ok(Credit::Pet));
    }
    if is_guard(k) {
        return Some(Ok(Credit::Guards));
    }
    if is_player_shaped_name(k) {
        return Some(Ok(Credit::Group));
    }
    Some(Err(()))
}

/// A friend slain: you, a guard, a player, a summoned pet or your pet. A one-word victim an enemy
/// killed is a friend too (players and pets die to mobs; mobs do not kill each other).
fn is_friend(victim: &str, enemy_killer: bool, ctx: &Ctx) -> bool {
    if is_guard(victim) {
        return true;
    }
    if !is_player_shaped_name(victim) {
        return false;
    }
    enemy_killer
        || (ctx.is_player)(victim)
        || is_summoned_pet_name(victim)
        || ctx.pets.is_mine(victim)
        || (!ctx.me.is_empty() && id_key(victim) == ctx.me)
}

/// One death line's verdict. `killer` is `None` for a killerless `X died.`.
pub fn classify(victim: &str, killer: Option<&str>, by_self: bool, ctx: &Ctx) -> Verdict {
    if no_crawl_credit(victim, ctx.ts) {
        return Verdict::Skip;
    }
    let Some(credit) = killer_credit(killer, by_self, ctx) else {
        return Verdict::Skip;
    };
    let enemy = credit.is_err();
    if is_npc_pet(victim) {
        // A guard's pet slain by a mob is no kill and no excluded pet either.
        return if enemy || is_guard(victim) {
            Verdict::Skip
        } else {
            Verdict::PetExcluded
        };
    }
    if is_friend(victim, enemy, ctx) {
        return Verdict::Skip;
    }
    Verdict::Count(credit.unwrap_or(Credit::Other))
}
