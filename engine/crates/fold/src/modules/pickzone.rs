//! What the log says about `/pickzone`, for `loot_place.rs` (fork #33; MEASURED.md, "A pick or a step
//! into the instance"). The open tiers of a zone and your own instance of one print the same zone
//! line, and these lines tell them apart:
//!
//! - a pick waits 5 minutes after the last one, so a zone line sooner than that is no pick;
//! - `You must wait 5 minutes between switching zones using /pickzone.  Remaining wait: 115 seconds.`
//!   dates the last pick to its own `LOADING, PLEASE WAIT...`;
//! - `You cannot use /pickzone while in combat.` seconds before the LOADING is a pick tried again;
//! - an evacuation inside the zone prints its line once more and moves you nowhere else.

/// Two picks were never nearer than 296 s, LOADING to LOADING (373 changes of open tier, two players).
const PICK_WAIT_MS: i64 = 295_000;
/// The wait the game counts down from.
const PICK_FULL_MS: i64 = 300_000;
/// How far the dated pick may lie from its LOADING line.
const SAME_MS: i64 = 2_000;
/// A refused pick is tried again this soon: 8 to 10 s as a rule.
const REFUSED_MS: i64 = 20_000;
/// A cast of an evacuation this soon before the LOADING is why you moved (measured 2 to 11 s).
const EVAC_MS: i64 = 15_000;
/// A LOADING line this old is not this zone line's.
const LOADING_MS: i64 = 180_000;

/// What the lines since the last zone line said, and when you last picked.
#[derive(Debug, Default, serde::Serialize, serde::Deserialize)]
pub struct Picks {
    last: Option<i64>,
    loading: Option<i64>,
    refused: Option<i64>,
    evac: Option<i64>,
}

/// One zone line's move.
#[derive(Debug, Clone, Copy)]
pub struct Move {
    /// Its LOADING line, or the zone line itself when none came.
    pub load: i64,
    pub evac: bool,
    refused: bool,
}

/// Whether a move was a pick.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Pick {
    Yes,
    No,
    Unknown,
}

impl Picks {
    /// `You begin casting Lesser Evacuate.`, or a group mate's: the `Evacuate: South Ro` kind goes to
    /// another zone.
    pub fn on_cast(&mut self, ts: i64, spell: &str) {
        if !spell.contains(':') && (spell.contains("Evacuate") || spell.contains("Succor")) {
            self.evac = Some(ts);
        }
    }

    /// An unparsed line. A wait line answers with the time of the last pick.
    pub fn on_line(&mut self, ts: i64, text: &str) -> Option<i64> {
        if text.starts_with("LOADING, PLEASE WAIT") {
            self.loading = Some(ts);
        } else if text.starts_with("You cannot use /pickzone while in combat") {
            self.refused = Some(ts);
        } else if let Some(left) = wait_of(text) {
            let picked = ts - (PICK_FULL_MS - left);
            self.picked(picked);
            return Some(picked);
        }
        None
    }

    /// A zone line closes the move the lines before it belong to.
    pub fn arrive(&mut self, ts: i64) -> Move {
        let load = self
            .loading
            .take()
            .filter(|l| ts - l <= LOADING_MS)
            .unwrap_or(ts);
        let soon = |at: Option<i64>, within: i64| at.is_some_and(|a| load - a <= within);
        Move {
            load,
            evac: soon(self.evac.take(), EVAC_MS),
            refused: soon(self.refused.take(), REFUSED_MS),
        }
    }

    /// A pick happened, its LOADING at `at`.
    pub fn picked(&mut self, at: i64) {
        self.last = Some(self.last.map_or(at, |l| l.max(at)));
    }

    /// Was the move from another tier of the zone a pick?
    #[must_use]
    pub fn was_pick(&self, m: &Move) -> Pick {
        if self.last.is_some_and(|l| m.load - l < PICK_WAIT_MS) {
            Pick::No
        } else if m.refused {
            Pick::Yes
        } else {
            Pick::Unknown
        }
    }
}

/// Is the pick the wait line dated the move that loaded at `load`?
#[must_use]
pub fn is_move(picked: i64, load: i64) -> bool {
    (picked - load).abs() <= SAME_MS
}

/// The milliseconds left in `You must wait 5 minutes between switching zones using /pickzone.
/// Remaining wait: 115 seconds.`
fn wait_of(text: &str) -> Option<i64> {
    let rest =
        text.strip_prefix("You must wait 5 minutes between switching zones using /pickzone.")?;
    let secs = rest
        .trim()
        .strip_prefix("Remaining wait: ")?
        .strip_suffix(" seconds.")?;
    secs.parse::<i64>().ok().map(|s| s * 1000)
}
