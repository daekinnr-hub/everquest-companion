//! How many summoned pets one owner holds at once, read off each line's own time (Kunark readiness
//! plan item 17; requirements/pet-rules.md, 2026-12-02).
//!
//! Before Rulers of Kunark a player has one summoned pet, and a new summon despawns the old one
//! without a line: the successor's claim is the only evidence (world-model law 4). From launch
//! certain loadouts hold several at once, so a claim retires nothing until the owner would hold one
//! too many. The switch is the line's own epoch ms against `epoch::KUNARK_LAUNCH_MS` (2026-12-08
//! 14:00 UTC, the launch downtime's start), the way `gaps_players::player_level_cap` reads the level
//! cap, so an old log keeps reading the old way and no wall clock is consulted.
//!
//! Built before any multi-pet line was seen (owner, relayed 2026-12-02: "make your best guess.
//! We'll fix it on go-live day."). The plan's item 17 lists what to check against the first log.
//!
//! [`PetAllowance`] is YOUR cap, read off your own lines. The meter's world model and the buff model
//! each hold one, so the two cannot disagree about how many pets you may have.

use crate::epoch::kunark_live_at;
use crate::event::{Event, Key, Kind};

/// Summoned pets per owner before Rulers of Kunark.
pub const SUMMONED_PET_CAP: usize = 1;

/// Summoned pets per owner from Rulers of Kunark (2026-12-08). Source, the Artes page
/// (everquestlegends.com news, 2026-11-24, in docs/community/plans/2026-11-28-kunark/sources.md):
/// "Summoner Arte: 3 pet classes (Nec, Mag, Enc, Bst) -> one pet each; only one charm at a time"
/// and "Bifurcation Invocation: 2+ pet classes -> two summoned pets"; "Only one Arte active", and an
/// active Arte "suppresses your stance or invocation", so the stated most is three. The client's
/// limit line (`You cannot have more pets: you have %1, and the Summoner Arte allows %2.`) carries
/// the number as a blank: once YOUR line states it, `%2` is your cap instead of this guess
/// ([`PetAllowance`]); a group mate's pets keep this one.
pub const KUNARK_SUMMONED_PET_CAP: usize = 3;

/// The cap the line's date puts in force.
pub fn summoned_cap(several: bool) -> usize {
    if several {
        KUNARK_SUMMONED_PET_CAP
    } else {
        SUMMONED_PET_CAP
    }
}

/// True when a line stamped `ts` (its epoch ms, read through the PC's zone) was written at or after
/// Rulers of Kunark's launch instant. A line with no readable stamp (`ts` 0, a test's JSON event)
/// keeps today's one-pet rule: the doubtful case leaves a pet's later swings on an "owner unknown"
/// row rather than crediting a name nobody vouched for.
#[must_use]
pub fn several_pets(ts: i64) -> bool {
    kunark_live_at(ts)
}

/// How many summoned pets you may hold at the line being folded: the allowance your own limit line
/// (`You cannot have more pets: ... allow(s) <allowed>.`) last stated, else the date's.
#[derive(Debug, Clone, Copy, Default, serde::Serialize, serde::Deserialize)]
pub struct PetAllowance {
    /// The line was written on or after Rulers of Kunark's launch instant. The line's time, not
    /// state, so nothing resets it.
    several: bool,
    /// What your limit line stated, until a stance, invocation or Arte line may have changed it.
    stated: Option<usize>,
}

impl PetAllowance {
    /// Every line, before it is folded: its date, and what it says about the allowance.
    pub fn read_line(&mut self, ev: &Event) {
        self.several = several_pets(ev.ts());
        match ev.kind_of() {
            Kind::StanceChange | Kind::InvocationChange | Kind::ArteChange => self.forget_stated(),
            // The refusals with no number change nothing.
            Kind::PetLimit if ev.str(Key::Reason) == Some("pets") => {
                let allowed = ev.int(Key::Allowed).and_then(|n| usize::try_from(n).ok());
                self.note_stated(allowed.unwrap_or(0));
            }
            _ => {}
        }
    }

    /// The cap in force.
    #[must_use]
    pub fn cap(&self) -> usize {
        self.stated.unwrap_or_else(|| summoned_cap(self.several))
    }

    /// True while the line's date allows several summoned pets per owner.
    #[must_use]
    pub fn several(&self) -> bool {
        self.several
    }

    /// The allowance your own limit line stated, if one stands.
    #[must_use]
    pub fn stated(&self) -> Option<usize> {
        self.stated
    }

    /// A zero is no allowance the game would state and is not taken.
    fn note_stated(&mut self, allowed: usize) {
        if allowed > 0 {
            self.stated = Some(allowed);
        }
    }

    /// The allowance may have changed (or the character has), so the date decides again.
    pub fn forget_stated(&mut self) {
        self.stated = None;
    }

    /// An allowance for the world model's own tests, which fold no lines.
    #[cfg(test)]
    pub fn for_test(several: bool, stated: Option<usize>) -> Self {
        PetAllowance { several, stated }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A stamp read through `zone`, the way the parser reads a line before the fold sees it.
    fn at(zone: &str, stamp: &str) -> i64 {
        eqlog::Clock::new(eqlog::Tz::get(zone).unwrap()).parse_eq_timestamp(stamp)
    }

    #[test]
    fn one_pet_up_to_the_launch_instant_and_three_from_it_in_any_zone() {
        // 2026-12-08 14:00Z: 06:00 in Los Angeles, 09:00 in New York.
        for (zone, before, launch) in [
            (
                "America/Los_Angeles",
                "Tue Dec 08 05:59:59 2026",
                "Tue Dec 08 06:00:00 2026",
            ),
            (
                "America/New_York",
                "Tue Dec 08 08:59:59 2026",
                "Tue Dec 08 09:00:00 2026",
            ),
        ] {
            assert!(!several_pets(at(zone, before)), "{zone} {before}");
            assert!(several_pets(at(zone, launch)), "{zone} {launch}");
            assert!(
                !several_pets(at(zone, "Tue Dec 08 00:00:00 2026")),
                "{zone}: local midnight is no longer the switch"
            );
        }
        let la = "America/Los_Angeles";
        assert!(several_pets(at(la, "Fri Jan 01 09:00:00 2027")));
        assert!(!several_pets(at(la, "Sat Oct 10 18:13:30 2026")));
        assert_eq!(summoned_cap(false), 1);
        assert_eq!(summoned_cap(true), 3);
    }

    #[test]
    fn a_line_with_no_readable_stamp_keeps_one_pet() {
        assert!(!several_pets(0));
    }

    /// Your limit line's number stands until a stance, invocation or Arte line; a refusal with no
    /// number and a zero change nothing.
    #[test]
    fn your_limit_line_is_the_cap_until_the_loadout_may_have_changed() {
        let launched = at("America/Los_Angeles", "Sat Dec 12 12:00:00 2026");
        let line = |rest: &str| {
            Event::from_json(&format!(r#"{{"seq":0,"ts":{launched},"raw":"r",{rest}}}"#))
                .expect("a JSON object")
        };
        let mut a = PetAllowance::default();
        assert_eq!(a.cap(), 1);
        a.read_line(&line(r#""kind":"zone""#));
        assert_eq!((a.cap(), a.stated()), (3, None));
        for change in ["stanceChange", "invocationChange", "arteChange"] {
            a.read_line(&line(r#""kind":"petLimit","reason":"pets","allowed":2"#));
            assert_eq!((a.cap(), a.stated()), (2, Some(2)));
            a.read_line(&line(r#""kind":"petLimit","reason":"combat""#));
            a.read_line(&line(r#""kind":"petLimit","reason":"pets","allowed":0"#));
            assert_eq!(a.cap(), 2);
            a.read_line(&line(&format!(r#""kind":"{change}""#)));
            assert_eq!(a.cap(), 3, "{change}");
        }
    }
}
