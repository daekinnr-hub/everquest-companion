// eraScope.ts — WHAT IS IN PLAY RIGHT NOW: today's clock and the player's expansion choices
// (`shared/expansions.ts`), held as module state so the pure era predicates can ask without every
// caller threading them through. Replaces the hand-flipped `CURRENT_ERA` constant (2026-11-28): the
// era now follows the release dates, so Kunark comes into era by itself on 2026-12-08.
//
// WHO SETS IT: main at boot and on every change (`main/storeExpansions.ts`), and each renderer from
// main's push (`renderer/src/lib/useMetInLog.ts`). Unset, it is "every released expansion, today",
// which is what a test or a script that never calls `setExpansionPrefs` gets. The data build does
// not read this at all (`DATA_BUILD_ERA`).
//
// `scopeGeneration()` moves whenever the answer can have changed (prefs set, or the clock crossed a
// release date). `metInLog.ts` folds it into `metVersion`/`eraVersion`, so every era cache and memo
// keyed on those recomputes with no second key to remember. Pure, relative imports.

import {
  DEFAULT_EXPANSION_PREFS,
  currentEraAt,
  currentEraLabelAt,
  earlierLadderSteps,
  expansionById,
  expansionInPlayAt,
  nextReleaseAfter,
  normalizeExpansionPrefs,
  sameExpansionPrefs,
  type ExpansionId,
  type ExpansionPrefs
} from './expansions'
import type { Era } from './planner/era'
import { ITEM_TIER_CAP, LEVEL_CAP, SPELL_RANK_CAP } from './planner/statCaps'

/**
 * THE DAY THE UNIT TESTS STAND ON unless they set one. Under node's test runner (it sets
 * `NODE_TEST_CONTEXT` in every test process) the default clock is fixed at 2026-12-09, the day after
 * Rulers of Kunark opened, so a test reads the game as it is (Kunark in era) and does not move by
 * itself when a later release's date passes. A test about a dated release sets its own day
 * (`setEraClock`). The app (main and renderer) never has the variable, so it always reads the real
 * clock. `globalThis` rather than `process`: the renderer has no `process`. The same variable keeps
 * the wiki ledger out of tests (`scripts/sources/wikiLedger.ts`).
 */
export const TEST_DAY = new Date(2026, 11, 9)

function defaultClock(): () => Date {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined>; versions?: Record<string, string | undefined> } }).process
  // Electron is excluded: e2e launches the app from a node:test process, so its main process inherits
  // the variable while its renderer (no `process`) reads the real clock. Both read the real one.
  const pinned = proc?.env?.NODE_TEST_CONTEXT !== undefined && proc.versions?.electron === undefined
  return pinned ? () => new Date(TEST_DAY.getTime()) : () => new Date()
}

let prefs: ExpansionPrefs = DEFAULT_EXPANSION_PREFS
let clock: () => Date = defaultClock()
let generation = 0

/** The answer for the window [from, until): it cannot change until the clock reaches `until`. */
let cached: { era: Era; from: number; until: number } | null = null

function invalidate(): void {
  cached = null
  generation++
}

/** The player's stored choice (normalized here, so a malformed push cannot break a verdict). */
export function setExpansionPrefs(next: unknown): void {
  const n = normalizeExpansionPrefs(next)
  if (sameExpansionPrefs(n, prefs)) return
  prefs = n
  invalidate()
}

export function expansionPrefs(): ExpansionPrefs {
  return prefs
}

/** Tests only: stand the app on a given day. `null` restores the default clock (header). */
export function setEraClock(now: (() => Date) | null): void {
  clock = now ?? defaultClock()
  invalidate()
}

export function eraNow(): Date {
  return clock()
}

function answer(): { era: Era; from: number; until: number } {
  const now = clock()
  const t = now.getTime()
  if (cached !== null && t >= cached.from && t < cached.until) return cached
  if (cached !== null) generation++
  cached = { era: currentEraAt(now, prefs), from: t, until: nextReleaseAfter(now) }
  return cached
}

/** The latest ladder era in play (classic, or Kunark from 2026-12-08 unless unticked). The ONE value
 *  every "what does the server ship" question reads. */
export function currentEra(): Era {
  return answer().era
}

/** What the current era is called on screen today ("Classic, Nektropos Castle and Rulers of Kunark"): one label for the
 *  Expansions card and every Current era control. */
export function currentEraLabel(): string {
  return currentEraLabelAt(clock(), prefs)
}

/**
 * THE LEVEL CAP TODAY: 55 (`statCaps.LEVEL_CAP`, Rulers of Kunark; the date flag came out on 2026-12-08,
 * owner: "no more feature flag around today's date"). Not the Expansions boxes: the server's cap does not
 * move because a player unticked Kunark. A log line's own day reads `statCaps.levelCapOn`.
 */
export function levelCapNow(): number {
  return LEVEL_CAP
}

/**
 * THE ITEM TIER CAP TODAY: +11 (`statCaps.ITEM_TIER_CAP`). Merge exp still stops at +10
 * (`itemStats.ITEM_MERGE_MAX_TIER`); the last step takes the Kunark raid item.
 */
export function itemMaxTierNow(): number {
  return ITEM_TIER_CAP
}

/**
 * THE SPELL AND DISCIPLINE RANK CAP TODAY: XI (`statCaps.SPELL_RANK_CAP`). Motes still stop at X
 * (`spellUpgrade.SPELL_MOTE_MAX_RANK`); the last rank takes the Kunark raid ingredient.
 */
export function spellMaxRankNow(): number {
  return SPELL_RANK_CAP
}

/** Is this release (ladder step or side content) in play today for this player? */
export function expansionInPlay(id: ExpansionId): boolean {
  return expansionInPlayAt(id, clock(), prefs)
}

/**
 * Does this release COUNT today: for side content, its box; for a ladder step, every earlier step in as
 * well (`currentEraAt` walks the ladder, so Velious ticked with Kunark unticked does not count).
 */
export function expansionCounts(id: ExpansionId): boolean {
  if (expansionById(id)?.era === undefined) return expansionInPlay(id)
  return expansionInPlay(id) && earlierLadderSteps(id).every((x) => expansionInPlay(x.id))
}

/** Moves whenever an era answer may have changed (header). */
export function scopeGeneration(): number {
  answer()
  return generation
}
