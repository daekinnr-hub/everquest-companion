//! The progression module's trim and window: what is kept once the columns pass their caps, and where
//! the served window starts. Split out of `progression.rs` for the factoring bar (2026-12-06).

use super::*;

impl ProgressionModule {
    pub(super) fn trim(&mut self) {
        // A trim moves `windowStart` and `dropped`; every caller announces, this keys the memo.
        self.cols_rev = self.cols_rev.wrapping_add(1);
        let n = cap_drop(EXP_CAP, self.s.exp_ts.len());
        if n > 0 {
            self.s.exp_ts.drain(0..n);
            self.s.exp_pct.drain(0..n);
            self.s.exp_flag.drain(0..n);
            self.dropped_by.exp += n as i64;
            self.s.dropped += n as i64;
        }
        let n = cap_drop(KILL_CAP, self.s.kill_ts.len());
        if n > 0 {
            self.s.kill_ts.drain(0..n);
            self.s.kill_zone.drain(0..n);
            self.s.kill_credit.drain(0..n);
            self.s.kill_name.drain(0..n);
            self.s.kill_exp_pct.drain(0..n);
            self.s.kill_exp_flag.drain(0..n);
            self.s.kill_con_level.drain(0..n);
            self.dropped_by.kill += n as i64;
            self.s.dropped += n as i64;
        }
        let n = cap_drop(WITNESS_CAP, self.s.witness_ts.len());
        if n > 0 {
            self.s.witness_ts.drain(0..n);
            self.dropped_by.witness += n as i64;
            self.s.dropped += n as i64;
        }
        let n = cap_drop(LOOT_CAP, self.s.loot_ts.len());
        if n > 0 {
            self.s.loot_ts.drain(0..n);
            self.dropped_by.loot += n as i64;
            self.s.dropped += n as i64;
        }
        let n = cap_drop(ZONE_CAP, self.s.zone_start.len());
        if n > 0 {
            self.s.zone_start.drain(0..n);
            self.s.zone_end.drain(0..n);
            self.s.zone_name.drain(0..n);
            // `killZone` is an index into `zoneName`, so a front-drop shifts every one of them. A
            // kill whose zone aged out becomes -1 (unknown), never a WRONG zone.
            let drop = n as i64;
            for z in &mut self.s.kill_zone {
                *z = (*z - drop).max(-1);
            }
            self.dropped_by.zone += drop;
            self.s.dropped += drop;
        }
        let n = cap_drop(OFFLINE_CAP, self.s.offline_start.len());
        if n > 0 {
            self.s.offline_start.drain(0..n);
            self.s.offline_end.drain(0..n);
            self.s.offline_camped.drain(0..n);
            self.dropped_by.offline += n as i64;
            self.s.dropped += n as i64;
        }
        self.s.dropped += self.s.ledger.trim();
        self.s.dropped += self.s.crawls.trim();
        self.recompute_window();
    }

    /// The retention floor: 0 while nothing has aged out, else the max first-timestamp across the
    /// columns that HAVE dropped. Below that instant the record is partial and any rate over it
    /// would silently under-count; `clipped` is exactly "the selection reaches below this".
    pub(super) fn recompute_window(&mut self) {
        let mut w = 0;
        let pairs: [(i64, Option<i64>); 6] = [
            (self.dropped_by.exp, self.s.exp_ts.first().copied()),
            (self.dropped_by.kill, self.s.kill_ts.first().copied()),
            (self.dropped_by.witness, self.s.witness_ts.first().copied()),
            (self.dropped_by.loot, self.s.loot_ts.first().copied()),
            (self.dropped_by.zone, self.s.zone_start.first().copied()),
            (
                self.dropped_by.offline,
                self.s.offline_start.first().copied(),
            ),
        ];
        for (dropped, first) in pairs {
            if dropped > 0 {
                if let Some(f) = first {
                    w = w.max(f);
                }
            }
        }
        let ledger = self.s.ledger.floor().unwrap_or(0);
        self.s.window_start = w.max(ledger).max(self.s.crawls.floor().unwrap_or(0));
    }
}
