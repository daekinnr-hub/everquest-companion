//! Your own movement speeds, from consecutive `/loc` lines in one zone (owner, 2026-12-06, AC1: zone
//! sizes on the Maps tab with "mount speed, walk speed, run speed").
//!
//! A pair of `Your Location is` lines with no zone line between them gives a straight-line speed:
//! distance over the time between the two lines. Stops, turns and fights only lower it, so the
//! FASTEST pair in a band is the band's speed. The log never says whether you walked, ran or rode
//! (no mount line in the owner's run through South Karana on 2026-12-06, about 63 units a second),
//! so the band comes from the speed itself:
//!   run    20 to 50 units a second (the owner's and Malkil's unmounted pairs top out in the 40s,
//!          with movement buffs)
//!   mount  50 and up (63 on the owner's fastest purchasable mount)
//! Walking cannot be told from a stop-start run by speed alone, so no pair is filed as walking here:
//! the Maps tab lets the player mark a pair walked (features/maps/useMoveSpeeds.ts).
//!
//! A pair under 2 seconds apart (the log's clock is whole seconds) or over 2 minutes apart says too
//! little; over 200 units a second is an in-zone port or a gate, not movement.

use serde::Serialize;

/// Slower than this is a stop-start pair, not a run (see the header).
const RUN_MIN: f64 = 20.0;
/// From this on, a mount.
const MOUNT_MIN: f64 = 50.0;
/// Faster than this is a port, not movement.
const MOVE_MAX: f64 = 200.0;
/// The window a pair must fall in, in milliseconds.
const PAIR_MIN_MS: i64 = 2_000;
const PAIR_MAX_MS: i64 = 120_000;

/// One band's fastest pair: units a second and the LOG time of the pair's second line.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, serde::Deserialize)]
pub struct SpeedSample {
    pub ups: f64,
    pub ts: i64,
}

/// `shared/characterTypes.ts MoveSpeeds`: the fastest run and mount pair the log showed.
#[derive(Debug, Clone, Default, PartialEq, Serialize, serde::Deserialize)]
pub struct MoveSpeeds {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub run: Option<SpeedSample>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mount: Option<SpeedSample>,
}

impl MoveSpeeds {
    pub fn is_empty(&self) -> bool {
        self.run.is_none() && self.mount.is_none()
    }

    pub fn clear(&mut self) {
        *self = MoveSpeeds::default();
    }

    /// Two `/loc` positions in one zone, `(north/south, west/east, LOG ms)`: true when a band's
    /// fastest pair moved.
    pub fn observe(&mut self, from: (f64, f64, i64), to: (f64, f64, i64)) -> bool {
        let dt = to.2 - from.2;
        if !(PAIR_MIN_MS..=PAIR_MAX_MS).contains(&dt) {
            return false;
        }
        let ups = (to.0 - from.0).hypot(to.1 - from.1) * 1000.0 / dt as f64;
        if !(RUN_MIN..=MOVE_MAX).contains(&ups) {
            return false;
        }
        let slot = if ups >= MOUNT_MIN {
            &mut self.mount
        } else {
            &mut self.run
        };
        if slot.is_some_and(|s| s.ups >= ups) {
            return false;
        }
        *slot = Some(SpeedSample { ups, ts: to.2 });
        true
    }
}

#[cfg(test)]
mod tests {
    use super::MoveSpeeds;

    #[test]
    fn the_owners_south_karana_run_is_a_mount_pair() {
        // 2026-12-06 18:04:19 -> 18:05:23, Your Location is 2049.85, 907.50 then -2056.33, 907.50
        let mut s = MoveSpeeds::default();
        assert!(s.observe((2049.85, 907.50, 0), (-2056.33, 907.50, 64_000)));
        let m = s.mount.expect("a mount pair");
        assert!((m.ups - 64.16).abs() < 0.01, "{}", m.ups);
        assert!(s.run.is_none());
    }

    #[test]
    fn the_fastest_pair_in_a_band_wins_and_slower_ones_do_not_move_it() {
        let mut s = MoveSpeeds::default();
        assert!(
            s.observe((0.0, 0.0, 0), (300.0, 0.0, 10_000)),
            "30 u/s, a run"
        );
        assert!(
            !s.observe((0.0, 0.0, 0), (250.0, 0.0, 10_000)),
            "25 u/s is slower"
        );
        assert!(
            s.observe((0.0, 0.0, 0), (420.0, 0.0, 10_000)),
            "42 u/s is faster"
        );
        assert_eq!(s.run.map(|r| r.ups.round()), Some(42.0));
    }

    #[test]
    fn stops_ports_and_pairs_too_close_or_too_far_apart_say_nothing() {
        let mut s = MoveSpeeds::default();
        assert!(
            !s.observe((0.0, 0.0, 0), (100.0, 0.0, 10_000)),
            "10 u/s: stop-start, not filed"
        );
        assert!(
            !s.observe((0.0, 0.0, 0), (5_000.0, 0.0, 10_000)),
            "500 u/s: a port"
        );
        assert!(!s.observe((0.0, 0.0, 0), (60.0, 0.0, 1_000)), "1 s apart");
        assert!(
            !s.observe((0.0, 0.0, 0), (9_000.0, 0.0, 180_000)),
            "3 min apart"
        );
        assert!(s.is_empty());
    }
}
