//! When you were out of a place, for its respawn clocks (fork #33; MEASURED.md, "A zone nobody is in
//! runs its respawns slower"). A zone with nobody in it gets through a respawn at about 73% speed, so
//! a clock whose place you left can run longer than the estimate. The log cannot say whether someone
//! else stayed, so no clock moves here: the row carries how long you were out, and `shared/respawn.ts`
//! draws the earliest and the latest time from it.

use std::collections::BTreeMap;

/// An absence that ended this long ago is forgotten: no clock it could stretch is still read.
const KEEP_MS: i64 = 3 * 60 * 60 * 1000;
/// Two lines further apart than this are a silence: the log was closed, or nothing happened.
const SILENCE_MS: i64 = 60_000;
/// A login line this soon after a silence ends that silence (`LOADING, PLEASE WAIT...` comes first).
const LOGIN_WITHIN_MS: i64 = 60_000;

/// One place's absences: the closed ones, and since when you are out now.
#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
struct Place {
    out: Vec<(i64, i64)>,
    left: Option<i64>,
}

/// Every place you were in lately, by its zone line (a private instance's carries its tag).
#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
pub struct Absences {
    places: BTreeMap<String, Place>,
    /// The last line's time, and the last silence before it: where a logout left you.
    last_ts: i64,
    silence: Option<(i64, i64)>,
    /// A login since the last zone line, and when you were last in the world before it.
    logged_out: Option<i64>,
}

/// How long you were out of a place since a moment.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Away {
    /// The absences that ended, added up.
    pub ms: i64,
    /// Since when you are out now, if you are.
    pub since: Option<i64>,
}

impl Absences {
    pub fn clear(&mut self) {
        *self = Self::default();
    }

    /// Every line of the log, before anything reads it.
    pub fn on_line(&mut self, ts: i64) {
        if self.last_ts > 0 && ts - self.last_ts > SILENCE_MS {
            self.silence = Some((self.last_ts, ts));
        }
        self.last_ts = self.last_ts.max(ts);
    }

    /// `Welcome to EverQuest Legends!`: you were out of the world since the silence before it.
    pub fn on_login(&mut self, ts: i64) {
        let from = match self.silence {
            Some((from, to)) if ts - to <= LOGIN_WITHIN_MS => from,
            _ => ts,
        };
        self.logged_out = Some(self.logged_out.map_or(from, |was| was.min(from)));
    }

    /// A zone line: out of `from` (since the logout, after a login) and into `to`.
    pub fn moved(&mut self, from: &str, to: &str, ts: i64) {
        let left = self.logged_out.take().unwrap_or(ts);
        if !from.is_empty() {
            self.places.entry(from.to_string()).or_default().left = Some(left);
        }
        let here = self.places.entry(to.to_string()).or_default();
        if let Some(left) = here.left.take().filter(|l| ts > *l) {
            here.out.push((left, ts));
        }
        let old = ts - KEEP_MS;
        self.places.retain(|zone, p| {
            p.out.retain(|(_, back)| *back > old);
            zone == to || p.left.is_some_and(|l| l > old)
        });
    }

    /// The stay entered at `ts` was in `is`, not in `was`: you are still out of `was`, and came into `is`.
    pub fn misread(&mut self, was: &str, is: &str, ts: i64) {
        if let Some(p) = self.places.get_mut(was) {
            if p.out.last().is_some_and(|(_, back)| *back == ts) {
                p.left = p.out.pop().map(|(left, _)| left);
            }
        }
        let here = self.places.entry(is.to_string()).or_default();
        if let Some(left) = here.left.take().filter(|l| ts > *l) {
            here.out.push((left, ts));
        }
    }

    /// How long you were out of `zone` since `base`.
    #[must_use]
    pub fn since(&self, zone: &str, base: i64) -> Away {
        let Some(p) = self.places.get(zone) else {
            return Away::default();
        };
        Away {
            ms: p.out.iter().map(|(l, b)| (b - base.max(*l)).max(0)).sum(),
            since: p.left.map(|l| l.max(base)),
        }
    }
}
