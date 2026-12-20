//! The game's refusals of a new pet, from Rulers of Kunark (2026-12-08). The text is the game
//! client's own message table (`eqstr_us.txt` 15785, 15786, 15790-15795; the owner, 2026-12-08: "if
//! we can get real data from eqstr_us.txt why not?"), so each shape is the client's sentence with
//! its `%n` blanks filled. Built before any of them was seen in a log.
//!
//! All eight are printed to the logging player only, so the `pets` form's `allowed` is YOUR own
//! summoned-pet allowance as the game counts it at that moment. `nowHave` is how many you hold;
//! `via` names what grants the allowance (`summonerArte`, `bifurcation`, or `abilities` for "your
//! spells and abilities"); the two combined forms also state the split (`viaAllows`,
//! `abilitiesAllow`). A line whose numbers do not read is no refusal and stays `unknown`.

use crate::event::{Ev, Key, Kind};

use super::Ctx;

/// 15785, 15786, 15795: the three refusals that carry no number, and the reason each is written as.
const PLAIN_REFUSALS: [(&str, &str); 3] = [
    ("You already have an active pet from that spell.", "spell"),
    ("You cannot summon a pet while in combat.", "combat"),
    (
        "You cannot have more than one charmed pet at a time.",
        "charmed",
    ),
];

/// 15790-15794 up to `%1`.
const PETS_PREFIX: &str = "You cannot have more pets: you have ";
/// What follows `%1` in all five.
const PETS_AND: &str = ", and ";
/// 15790-15792: one grant states the whole allowance.
const SINGLE_GRANTS: [(&str, &str); 3] = [
    ("the Summoner Arte allows ", "summonerArte"),
    ("Bifurcation allows ", "bifurcation"),
    ("your spells and abilities allow ", "abilities"),
];
/// 15793-15794: `you can have %2 (%3 from <grant>, %4 from your spells and abilities)`.
const SPLIT_LEAD: &str = "you can have ";
const SPLIT_TAIL: &str = " from your spells and abilities)";
const SPLIT_GRANTS: [(&str, &str); 2] = [
    ("the Summoner Arte", "summonerArte"),
    ("Bifurcation", "bifurcation"),
];

/// What a `pets` refusal states.
struct PetsLimit {
    have: i64,
    allowed: i64,
    via: &'static str,
    /// `(%3, %4)` of the two combined forms.
    split: Option<(i64, i64)>,
}

/// Gated on the leading `You ` before any compare, so the hot path pays one prefix test.
pub fn classify_pet_limit(c: &Ctx, out: &mut Ev) -> bool {
    if !c.text.starts_with("You ") {
        return false;
    }
    if let Some((_, reason)) = PLAIN_REFUSALS.iter().find(|(line, _)| c.text == *line) {
        out.begin(Kind::PetLimit);
        out.envelope(c.seq, c.ts, c.raw);
        out.s(Key::Reason, reason);
        return true;
    }
    let Some(limit) = read_pets_limit(c.text) else {
        return false;
    };
    out.begin(Kind::PetLimit);
    out.envelope(c.seq, c.ts, c.raw);
    out.s(Key::Reason, "pets");
    out.i(Key::NowHave, limit.have);
    out.i(Key::Allowed, limit.allowed);
    out.s(Key::Via, limit.via);
    if let Some((via_allows, abilities_allow)) = limit.split {
        out.i(Key::ViaAllows, via_allows);
        out.i(Key::AbilitiesAllow, abilities_allow);
    }
    true
}

/// A count as the game prints a `%n`: ASCII digits only.
fn count(s: &str) -> Option<i64> {
    if s.is_empty() || !s.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    s.parse().ok()
}

fn read_pets_limit(text: &str) -> Option<PetsLimit> {
    let rest = text.strip_prefix(PETS_PREFIX)?.strip_suffix('.')?;
    let (have, grant) = rest.split_once(PETS_AND)?;
    let have = count(have)?;
    for (lead, via) in SINGLE_GRANTS {
        if let Some(n) = grant.strip_prefix(lead) {
            return Some(PetsLimit {
                have,
                allowed: count(n)?,
                via,
                split: None,
            });
        }
    }
    let (total, inner) = grant.strip_prefix(SPLIT_LEAD)?.split_once(" (")?;
    let (from_grant, abilities) = inner.strip_suffix(SPLIT_TAIL)?.rsplit_once(", ")?;
    let (granted, grant_name) = from_grant.split_once(" from ")?;
    let (_, via) = SPLIT_GRANTS.iter().find(|(name, _)| *name == grant_name)?;
    Some(PetsLimit {
        have,
        allowed: count(total)?,
        via,
        split: Some((count(granted)?, count(abilities)?)),
    })
}
