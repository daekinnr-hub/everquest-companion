//! `main/log/epochDetector.ts`, ported — the rebirth boundary every character-scoped module reads.
//!
//! A log file can span a wiped pre-launch beta character and the current one. Every
//! character-scoped module drops its whole state on `epoch`, which is what keeps the dead
//! character's loot, kills, turn-ins, levels, AA, item tiers and spell ranks out of the current
//! one's tallies.
//!
//! The event is synthesized downstream rather than parsed, so it appears here and not in the
//! parser's stream.
//!
//! The anchor is the launch date, not a heuristic: the epoch fires once, at the first event whose
//! timestamp is at or after 2026-07-28 00:00 local. It resolves through `Clock::parse_eq_timestamp`
//! over a stamp in the log's own grammar, so the anchor and the timestamps it is compared against
//! cannot drift apart.

use crate::event::{Event, Kind};
use eqlog::Clock;
use serde_json::json;

/// `epochDetector.ts LAUNCH_MS`, resolved through the same zone the fold's timestamps are.
pub fn launch_ms(clock: &Clock) -> i64 {
    clock.parse_eq_timestamp("Tue Jul 28 00:00:00 2026")
}

/// THE KUNARK FLAG'S INSTANT, epoch ms: 2026-12-08 14:00:00 UTC, the start of the launch downtime
/// ("Servers will come down Tuesday, December 8, 2026 at 6:00 AM PT"; owner, 2026-12-07: "at the start
/// time of the outage forward we assume kunark settings"). The same moment for every player: a line's
/// stamp is the PC's wall clock with no zone, and the parser has already read it into epoch ms through
/// the zone the app states on attach (`ClockHint`, `clock.rs`), so `ev.ts()` compares against this
/// directly. `KUNARK_LAUNCH` in `src/shared/planner/statCaps.ts` is the app's copy: change both.
pub const KUNARK_LAUNCH_MS: i64 = 1_796_738_400_000;

/// Is Rulers of Kunark live at `ts` (an event's epoch ms)? A line whose stamp did not read (`ts` 0) is
/// never live; each caller decides what that doubtful case means for its own rule.
#[must_use]
pub fn kunark_live_at(ts: i64) -> bool {
    ts >= KUNARK_LAUNCH_MS
}

/// Stateful, single-character. Feed it every primary event in stream order.
pub struct EpochDetector {
    launch_ms: i64,
    fired: bool,
}

impl EpochDetector {
    pub fn new(launch_ms: i64) -> Self {
        EpochDetector {
            launch_ms,
            fired: false,
        }
    }

    pub fn reset(&mut self) {
        self.fired = false;
    }

    /// Has the launch epoch fired? The detector's one bit of fold state (the checkpoint's).
    #[must_use]
    pub fn fired(&self) -> bool {
        self.fired
    }

    /// Put back [`EpochDetector::fired`] from a checkpoint.
    pub fn set_fired(&mut self, fired: bool) {
        self.fired = fired;
    }

    /// The `EpochEvent` to emit, or `None`. Fires at most once per log; an event whose stamp the
    /// parser could not read (`ts` 0) never trips it, which falls out of the comparison.
    pub fn observe(&mut self, ev: &Event) -> Option<Event<'static>> {
        if ev.kind_of() == Kind::Epoch || self.fired || ev.ts() < self.launch_ms {
            return None;
        }
        self.fired = true;
        Some(Event::from_value(json!({
            "kind": "epoch",
            "reason": "launch",
            "seq": ev.seq(),
            "ts": ev.ts(),
            "raw": ev.raw(),
        })))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(ts: i64) -> Event<'static> {
        Event::from_value(json!({ "kind": "zone", "seq": 1, "ts": ts, "raw": "x" }))
    }

    #[test]
    fn it_fires_once_at_the_first_event_on_or_after_launch() {
        let mut d = EpochDetector::new(100);
        assert!(d.observe(&at(99)).is_none());
        let fired = d.observe(&at(100)).expect("the boundary event");
        assert_eq!(fired.kind(), "epoch");
        assert_eq!(fired.ts(), 100);
        assert!(d.observe(&at(101)).is_none());
        d.reset();
        assert!(d.observe(&at(101)).is_some());
    }

    #[test]
    fn kunark_is_live_from_14_00_utc_whatever_the_zone_the_stamp_was_written_in() {
        // 2026-12-08 14:00:00Z is 06:00 PST and 09:00 EST: the last second before is pre-Kunark.
        let la = Clock::new(eqlog::Tz::get("America/Los_Angeles").unwrap());
        let ny = Clock::new(eqlog::Tz::get("America/New_York").unwrap());
        let utc = Clock::new(eqlog::Tz::UTC);
        for (clock, before, at) in [
            (&la, "Tue Dec 08 05:59:59 2026", "Tue Dec 08 06:00:00 2026"),
            (&ny, "Tue Dec 08 08:59:59 2026", "Tue Dec 08 09:00:00 2026"),
            (&utc, "Tue Dec 08 13:59:59 2026", "Tue Dec 08 14:00:00 2026"),
        ] {
            assert_eq!(clock.parse_eq_timestamp(at), KUNARK_LAUNCH_MS, "{at}");
            assert!(
                !kunark_live_at(clock.parse_eq_timestamp(before)),
                "{before}"
            );
            assert!(kunark_live_at(clock.parse_eq_timestamp(at)), "{at}");
        }
        // Local midnight is no longer the switch: 00:00 Dec 8 in New York is still before launch.
        assert!(!kunark_live_at(
            ny.parse_eq_timestamp("Tue Dec 08 00:00:00 2026")
        ));
        // No readable stamp is never live.
        assert!(!kunark_live_at(0));
    }

    #[test]
    fn the_anchor_is_local_midnight_on_launch_day() {
        let la = Clock::new(eqlog::Tz::get("America/Los_Angeles").unwrap());
        // 2026-07-28 00:00 PDT is 07:00Z.
        assert_eq!(launch_ms(&la), 1785222000000);
        let utc = Clock::new(eqlog::Tz::UTC);
        assert_eq!(launch_ms(&utc), 1785196800000);
    }
}
