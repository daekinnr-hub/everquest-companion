//! How long a buff lasts when cast at a level, by the GAME's own statement of it: `spells_us.txt`
//! field 11 (the duration formula code) and field 12 (its cap in ticks).
//!
//! The file is the player's own and is never shipped. The app reads it with its one reader
//! (`src/main/resist/spellsUsParse.ts`, the 12-01 layout through `spellsUsLayout.ts`), caches it
//! per install, and pushes the two numbers for every catalog spell in `buffTrust.define`
//! (`src/main/buffClientDurations.ts`). Without the file the map is empty and every floor reads as
//! it did before (the wiki's level range, then the catalog's number).
//!
//! THE CODES. The table is the long-published EQ buff duration function, as EQEmu writes it in
//! `zone/spells.cpp` `CalcBuffDuration_formula` (read 2026-12-05), in ticks of six seconds, then
//! capped by field 12 when field 12 is not zero:
//!
//! | code | ticks at caster level L (EQEmu) | read here |
//! | --- | --- | --- |
//! | 1 | L/2 (1 under level 4) | yes |
//! | 2 | L/2 + 5 (6 under level 4) | yes |
//! | 3 | 30 x L | yes |
//! | 4 | 50 | yes, as the cap when one is stated |
//! | 5 | 2 | no: bard songs, kept on the page's figure |
//! | 6 | L/2 + 2 | yes, as L/2 (min 1): see below |
//! | 7 | L | yes |
//! | 8 | L + 10 | yes |
//! | 9 | 2 x L + 10 | yes |
//! | 10 | 3 x L + 10 | yes |
//! | 11 | 30 x (L + 3) | yes |
//! | 12 | L/4 (1 under level 8) | yes |
//! | 13 | 4 x L + 10 | no |
//! | 14 | 5 x (L + 2) | no |
//! | 15 | 10 x (L + 10) | no |
//! | 50 | permanent, ended by an event | as permanent (`ClientDuration::is_permanent`): no countdown |
//! | 51 | permanent while in an aura's range | no |
//! | 200+ (3600 ...) | that many ticks, capped | no |
//! | anything else | 0, instant | no |
//!
//! WHICH CODES ARE READ, and why. The evaluated set is the app's own twin of this table
//! (`src/shared/spellMetrics.ts` `DURATION_FORMULAS`, the Spell sets' buff length), code for code,
//! so the two surfaces state one length; `tests/fixtures/client-duration-cases.json` pins both to
//! the same answers. Two places where the twin parts from EQEmu, both settled for the twin:
//!   * code 6 is L/2, not L/2 + 2: every wiki level range written for a code-6 spell (30 ends,
//!     Earthcall "1 ticks @L1 to 2.5 minutes @L50", Burrowing Scarab "... 3.2 minutes @L65") states
//!     L/2, and five of them contradict L/2 + 2.
//!   * code 4 answers the cap where one is stated. Every catalog row with code 4 caps at 8 ticks
//!     or fewer, where the two agree.
//!
//! Left to the page, so their rows read as they did: 5 (the songs: the client says 2 ticks, every
//! song page 3, and which one the game pulses is unmeasured), 13, 14, 15, 50, 51 and 200+ (35
//! catalog rows; 13 and 3600 state the page's own number at the cap anyway, 15 is the paladin
//! blessings, whose pages state the cap).
//!
//! CHECKED AGAINST THE OWNER'S OWN LOG (2026-12-05, his casts, landing to wear-off; a constant
//! ratio across levels is his focus, the level slope is the code's):
//!   * 10: Celerity 935, 954, 978 s at 40-42 (x1.20 of 130, 133, 136 ticks); Feedback 636, 706 s
//!     at 30 and 34 (x1.06, x1.05); Chloroplast 869, 903, 973 s at 42, 44, 48 (x1.06 each); a
//!     base-rank Shield of Lava with no focus 902 and 903 s at the 150-tick cap.
//!   * 9: Alacrity VII 1652, 1837, 1882, 1904 s at 43, 48, 49, 50 (x2.87 to x2.90 of 96 to 110
//!     ticks: rank VII and focus).
//!   * 2: O`Keil's Embers 68 to 95 s from level 11 to 19, a step every second level (10 to 14
//!     ticks, x1.12 to x1.17 throughout). An older formula some wiki ranges were written with
//!     (0.6 x L, rounded up) gives ratios from 1.32 to 1.62 on the same cycles.
//!   * 3: Holy Armor 524 s at level 3 (90 ticks is 540 s).
//!   * 1, 6, 7: only at their caps (Echoing Light, Fleeting Fury, Odium); 4, 8, 11, 12: no clean
//!     sample in the log.
//!
//! AND AGAINST THE WIKI'S LEVEL RANGES (330 range ends on catalog rows the client also states, codes
//! read here): 299 agree within a tick. Of the 31 that do not, 10 are five spells EQ Legends gave a
//! 150-tick cap (Boon of Immolation, Cadeau of Flame, Legacy of Thorn, Shield of Blades, Shield of
//! Thorns: the page tops out at 6 to 7.5 minutes), 16 are code-2 pages written with the older
//! formula above, and 5 are single ends at levels 1 to 4 or a re-capped spell (Wake of
//! Tranquility).

/// The EQ tick, the quantum every buff duration is served in.
const TICK_MS: i64 = 6_000;

/// One spell's duration statement in the client's table. Saved with the learner in a fold
/// checkpoint (`crate::checkpoint`), as the duration choices are.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct ClientDuration {
    /// Field 11, the formula code.
    pub formula: i64,
    /// Field 12, the cap in ticks; 0 states none.
    pub cap: i64,
}

/// Code 50: the buff lasts until cancelled (or ended by an event: a fade line, death, zoning).
pub const PERMANENT_CODE: i64 = 50;

impl ClientDuration {
    /// True when the client states the buff never runs out (code 50). The buff timers read it as
    /// the page's `Permanent` (`SpellStats::is_permanent`).
    #[must_use]
    pub fn is_permanent(&self) -> bool {
        self.formula == PERMANENT_CODE
    }


    /// The duration in ms a caster of `level` gets, or `None` for a code this table leaves to the
    /// page.
    #[must_use]
    pub fn at(&self, level: i64) -> Option<i64> {
        client_duration_ticks(self.formula, self.cap, level).map(|t| t * TICK_MS)
    }
}

/// The level codes this file reads (see the header's table), each `(code, mul, div, add, min)`:
/// `(L x mul) / div + add` ticks, never under `min`.
const LINEAR: [(i64, i64, i64, i64, i64); 10] = [
    (1, 1, 2, 0, 1),
    (2, 1, 2, 5, 6),
    (3, 30, 1, 0, 1),
    (6, 1, 2, 0, 1),
    (7, 1, 1, 0, 1),
    (8, 1, 1, 10, 1),
    (9, 2, 1, 10, 1),
    (10, 3, 1, 10, 1),
    (11, 30, 1, 90, 1),
    (12, 1, 4, 0, 1),
];

/// The duration in whole ticks at `level`, capped by `cap` when it states one, or `None` for a
/// code left to the page.
#[must_use]
pub fn client_duration_ticks(formula: i64, cap: i64, level: i64) -> Option<i64> {
    let ticks = if formula == 4 {
        if cap > 0 {
            cap
        } else {
            50
        }
    } else {
        let &(_, mul, div, add, min) = LINEAR.iter().find(|c| c.0 == formula)?;
        (level.max(1) * mul / div + add).max(min)
    };
    Some(if cap > 0 { ticks.min(cap) } else { ticks })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The owner's own measured cycles (header), each as the code's ticks at his level times one
    /// constant: the level slope is the code's when the ratio holds across levels.
    #[test]
    fn the_owners_log_steps_with_the_code() {
        let ratio = |code, cap, level, measured_s: f64| {
            measured_s / (client_duration_ticks(code, cap, level).unwrap() as f64 * 6.0)
        };
        for (level, s) in [(40, 935.0), (41, 954.0), (42, 978.0)] {
            assert!(
                (ratio(10, 160, level, s) - 1.2).abs() < 0.01,
                "Celerity at {level}"
            );
        }
        for (level, s) in [(42, 869.0), (44, 903.0), (48, 973.0)] {
            assert!(
                (ratio(10, 205, level, s) - 1.06).abs() < 0.01,
                "Chloroplast at {level}"
            );
        }
        for (level, s) in [(43, 1652.0), (48, 1837.0), (49, 1882.0), (50, 1904.0)] {
            assert!(
                (ratio(9, 110, level, s) - 2.89).abs() < 0.03,
                "Alacrity VII at {level}"
            );
        }
        // Base rank, no focus, at the cap: within a tick.
        for s in [902.0, 903.0] {
            assert!((s - client_duration_ticks(10, 150, 50).unwrap() as f64 * 6.0).abs() <= 6.0);
        }
        // Code 2 steps every second level: 10 ticks at 11, 14 at 18 and 19.
        assert_eq!(client_duration_ticks(2, 50, 11), Some(10));
        assert_eq!(client_duration_ticks(2, 50, 19), Some(14));
    }

    #[test]
    fn the_two_spells_of_the_report() {
        // Kilva's Skin of Flame, code 9, cap 140: 98 ticks at 44, 110 at the level cap.
        assert_eq!(client_duration_ticks(9, 140, 44), Some(98));
        assert_eq!(client_duration_ticks(9, 140, 50), Some(110));
        // Shield of Lava, code 10, cap 150: 15:00 only from 47.
        assert_eq!(client_duration_ticks(10, 150, 45), Some(145));
        assert_eq!(client_duration_ticks(10, 150, 46), Some(148));
        assert_eq!(client_duration_ticks(10, 150, 47), Some(150));
    }

    #[test]
    fn codes_left_to_the_page_answer_nothing() {
        for code in [0, 5, 13, 14, 15, 50, 51, 3600] {
            assert_eq!(client_duration_ticks(code, 30, 50), None, "code {code}");
        }
    }

    /// The shared cases: the TypeScript twin (`spellMetrics.ts clientDurationTicks`) answers the
    /// same file in `tests/clientDurationCases.test.mts`.
    #[test]
    fn the_shared_cases_agree_with_the_typescript_twin() {
        let cases: serde_json::Value = serde_json::from_str(include_str!(
            "../../../../tests/fixtures/client-duration-cases.json"
        ))
        .unwrap();
        for case in cases["cases"].as_array().unwrap() {
            let n = |k: &str| case[k].as_i64().unwrap();
            let want = case["ticks"].as_i64();
            assert_eq!(
                client_duration_ticks(n("formula"), n("cap"), n("level")),
                want,
                "{case}"
            );
        }
    }
}
