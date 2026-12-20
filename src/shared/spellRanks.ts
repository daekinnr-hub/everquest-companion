// spellRanks.ts — the OBSERVED spell rank transport, and the one sentence two surfaces print
// from it (JOS-446).
//
// WHAT THIS FILE IS. The shape of the `observedSpellRanks` module's snapshot/delta plus the two
// pure readers over it — which row answers for a display name, and what a rank chip says. It
// lives in shared/ for the reason every module transport does: main folds it, the preload types
// it, and the renderer draws it, so there is ONE definition rather than three that agree today.
// The FOLD is src/main/modules/observedSpellRanks.ts, and its header carries the evidence rules.
//
// KEYED BY THE SPELL, NEVER BY THE RANK. "Shiftless Deeds IV" and "Shiftless Deeds" are one row,
// which is exactly what a chip beside a DB name needs, since the catalog spells ~1,800 of its ~1,900
// lines with no numeral at all (shared/spellLines.ts states the measurement). Since 2026-12-06 the
// key is `spellUpgrade(name).key` (shared/spellKey.ts), not the family key: a spell whose own name
// ends in a numeral is its own row, so `Burnout III X` is Burnout III at X and never Burnout at III.

import { aaMayHaveCast } from './aaSpellNames'
import { RANK_NUMERALS, nameOwnsNumeral, spellUpgrade } from './spellKey'
import { romanRank } from './spellLines'

/** The module id, so the fold and the renderer subscription cannot disagree about the string. */
export const OBSERVED_SPELL_RANKS_MODULE_ID = 'observedSpellRanks'

/** One spell LINE and the highest rank of it this character has been observed to hold. */
export interface ObservedSpellRankRow {
  /**
   * The engine's key for the spell: since 2026-12-06 `spellUpgrade(name).key` (Rust
   * `spell_upgrade`), the spell's own name folded with its own numeral kept (`burnout iii`). Before
   * that it was the family key and before 2026-11-30 it kept apostrophes, which is why readers
   * still index through `normalizeObservedRanks` rather than the snapshot itself.
   */
  key: string
  /** RAW base display name, tail stripped, as the evidence spelled it ("Shiftless Deeds"). */
  name: string
  /** HIGHEST rank observed by ANY witness, 1..10 (11 from Rulers of Kunark). */
  rank: number
  /**
   * Highest rank proven by a MERGE line — the moment of levelling. Absent when this character
   * has never been watched merging a scroll of this line, which is the normal state for a spell
   * ranked up before the log existed.
   */
  mergedRank?: number
  /**
   * Highest rank proven by a CAST (a cast-begin or a resist naming your spell) — possession
   * rather than the moment of acquisition. Absent when the line has never been cast at a rank.
   */
  castRank?: number
  /** How many rank-suffixed merge lines we watched land on this line. */
  merges: number
  firstAt: number
  lastAt: number
}

/** kills-style map transport: the full map hydrates, the changed rows are the delta. */
export type ObservedSpellRanksSnap = Record<string, ObservedSpellRankRow>
export interface ObservedSpellRanksDelta {
  changed: ObservedSpellRanksSnap
}

/**
 * The snapshot re-keyed under the spell's own key (`spellUpgrade(key).key`). Written 2026-09-25, when the engine's key KEPT
 * apostrophes: `Denon's Disruptive Discord IV` landed under `denon's disruptive discord` and every
 * TypeScript reader asked for `denons disruptive discord`, so an apostrophe line never showed its
 * held rank, read every figure at rank 1, and fell out of the upgrade plan.
 *
 * SINCE 2026-12-06 THE ENGINE'S KEY IS THIS KEY (`spell_upgrade` == `spellUpgrade`, held by
 * `tests/spellKeyParity.test.mts`), so on a current engine's snapshot this is the identity. It
 * stays as a guard for a snapshot from an engine binary built before that day (a family key, or
 * apostrophes kept), which a dev or e2e run can still pick up (they reuse the main clone's
 * built `engined.exe`); it costs one map pass. Idempotent, so a reader can apply it without knowing
 * which side wrote the map. `row.key` itself is left as the engine spelled it.
 *
 * AND IT DROPS A CAST THAT MAY HAVE BEEN ANOTHER SPELL (2026-12-05 for AAs, 2026-12-06 for names
 * that own a numeral; `withoutUnprovenCasts`): the engine's cast lane took every numeral, so the
 * Warrior AA's `Rampage II` read as the Enchanter spell at tier 2 (the owner's archived segments hold
 * exactly that row) and Malkil's `Burnout III` as Burnout at III. Every reader goes through here,
 * main's spell card included, so saved state is corrected on load.
 */
export function normalizeObservedRanks(snap: ObservedSpellRanksSnap): ObservedSpellRanksSnap {
  const out: ObservedSpellRanksSnap = {}
  for (const [key, row] of Object.entries(snap)) {
    const line = spellUpgrade(key).key
    const kept = withoutUnprovenCasts(line, row)
    if (kept !== null) out[line] = kept
  }
  return out
}

/**
 * Whether a cast of `line` with numeral `rank` may not be that spell at that upgrade at all: an AA
 * of the same name may have printed it (shared/aaSpellNames.ts `aaMayHaveCast`), or the name with
 * that numeral is a spell of its own (`burnout` cast as `Burnout III` is the spell Burnout III
 * before it is Burnout at III; `cannibalization` as `Cannibalization I` is the AA's spell).
 */
function castMayBeAnother(line: string, rank: number): boolean {
  return aaMayHaveCast(line, rank) || (rank >= 1 && rank <= RANK_NUMERALS.length && nameOwnsNumeral(`${line} ${RANK_NUMERALS[rank - 1]}`))
}

/**
 * A row as it stands once a cast that may have been another spell is set aside (`castMayBeAnother`):
 * the merge half stays and becomes the rank; a row with no merge is no row, since unknown is never
 * rank 1. A cast past the AA's count, or whose numeral names no spell of its own, is the spell's and
 * stays. A current engine never writes such a cast (`spell_upgrade`); a row an older build saved can.
 */
export function withoutUnprovenCasts(line: string, row: ObservedSpellRankRow): ObservedSpellRankRow | null {
  if (row.castRank === undefined || !castMayBeAnother(line, row.castRank)) return row
  if (row.mergedRank === undefined) return null
  const out: ObservedSpellRankRow = { ...row, rank: row.mergedRank }
  delete out.castRank
  return out
}

/**
 * The row answering for a display name, rank suffix or not, or undefined when nothing has been
 * observed. Undefined means UNKNOWN — never rank 1 (world-model law 1: an absent row is the
 * honest encoding of "no witness", and every spell in the game reads as rank 1 by default).
 */
export function observedRankRow(
  snap: ObservedSpellRanksSnap | null | undefined,
  name: string
): ObservedSpellRankRow | undefined {
  return snap?.[spellUpgrade(name).key]
}

/**
 * What the rank chip says: `yours: III`, or null when there is nothing observed to say.
 *
 * ONE FUNCTION FOR BOTH SURFACES (the unlock row and the spell card), because the two draw the
 * same claim in two different vocabularies — a MUI Chip and the hover card's MUI-free pill — and
 * a second copy of the wording is a second wording.
 *
 * A rank-1 observation is NOT drawn. Every spell in the game starts at rank 1, so "yours: I"
 * restates the default and would put a chip on rows that say nothing; the chip exists to report
 * an UPGRADE. The row is still kept by the fold (it is real evidence, and the next merge raises
 * it) — this is a display rule, not a modelling one.
 */
export function observedRankLabel(
  snap: ObservedSpellRanksSnap | null | undefined,
  name: string
): string | null {
  const row = observedRankRow(snap, name)
  if (!row || row.rank <= 1) return null
  return `yours: ${romanRank(row.rank)}`
}

/**
 * The rank a display name itself carries, when it carries one. Used by the surfaces to avoid
 * drawing `yours: III` beside a name that already reads `… III`: the chip is an addition to what
 * the name says, and beside a suffixed name at the same rank it is a repetition.
 */
export function nameStatesRank(name: string, row: ObservedSpellRankRow): boolean {
  const r = spellUpgrade(name).rank
  return r > 0 && r >= row.rank
}
