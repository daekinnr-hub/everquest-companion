// shared/logArchive/mergeRules.ts — WHICH MODULES HAVE HISTORY, and the fold that applies it.
//
// One line per module with a merge rule. A module without a line shows the live log only, as it
// always has; a segment still stores its snapshot, so the day its line lands it applies to logs
// archived earlier too (phase 4).
//
// `resist` HAS NO LINE ON PURPOSE. Its snapshot is two counts over every bucket of the engine's
// resist ledger, and an archived log's bucket is already kept in that ledger under its own key
// (step 5.2, `main/logArchive/engineBuckets.ts`). Adding the archived counts would count it twice.

import { carryOverRule } from './carryOver'
import { mergeAchievementLog } from './mergeAchievementLog'
import { mergeBazaar } from './mergeBazaar'
import { mergeBuffStats } from './mergeBuffStats'
import { mergeCollectionLog } from './mergeCollectionLog'
import { mergeOwnedLog } from './mergeOwnedLog'
import { mergeCombo } from './mergeCombo'
import { mergeConsider } from './mergeConsider'
import { mergeCrafting } from './mergeCrafting'
import { mergeCrawlKills } from './mergeCrawlKills'
import { mergeGaps } from './mergeGaps'
import { mergeHails } from './mergeHails'
import { mergeItemTiers } from './mergeItemTiers'
import { mergeKills } from './mergeKills'
import { mergeLeveling } from './mergeLeveling'
import { mergeLoot } from './mergeLoot'
import { mergeMet } from './mergeMet'
import { mergeNpcTalk } from './mergeNpcTalk'
import { mergeProgression } from './mergeProgression'
import { mergeQuestReads } from './mergeQuestReads'
import { mergeRespawn } from './mergeRespawn'
import { mergeSkills } from './mergeSkills'
import { mergeSpellRanks } from './mergeSpellRanks'
import { mergeSpellSets } from './mergeSpellSets'
import { mergeClassUnlocks, mergeTurnIns } from './mergeUnlocksTurnIns'
import { mergeVoidlings } from './mergeVoidlings'
import { mergeSpellVendors } from '../spellVendors'
import { mergeAuctionHouse } from '../auctionHouse'

/** Older then newer, or null when the two cannot be merged (that segment is left out). */
export type MergeRule = (older: unknown, newer: unknown) => unknown

export const MERGE_RULES: Readonly<Record<string, MergeRule>> = {
  kills: mergeKills,
  loot: mergeLoot,
  leveling: mergeLeveling,
  skills: mergeSkills,
  crafting: mergeCrafting,
  consider: mergeConsider,
  itemTiers: mergeItemTiers,
  classUnlocks: mergeClassUnlocks,
  turnins: mergeTurnIns,
  respawn: mergeRespawn,
  progression: mergeProgression,
  bazaar: mergeBazaar,
  gaps: mergeGaps,
  observedSpellRanks: mergeSpellRanks,
  buffs: mergeBuffStats,
  spellSets: mergeSpellSets,
  combo: mergeCombo,
  // Rebuilt per segment from the modules it captured (history.ts): a segment holds no `met`.
  met: mergeMet,
  hails: mergeHails,
  crawlKills: mergeCrawlKills,
  questReads: mergeQuestReads,
  achievementLog: mergeAchievementLog,
  collectionLog: mergeCollectionLog,
  ownedLog: mergeOwnedLog,
  npcTalk: mergeNpcTalk,
  voidlings: mergeVoidlings,
  spellVendors: mergeSpellVendors,
  auctionHouse: mergeAuctionHouse,
  // No history of its own, only the present: zone, level and bind carry across a rotation (carryOver.ts).
  character: carryOverRule('character')
}

export function hasMergeRule(moduleId: string): boolean {
  return Object.prototype.hasOwnProperty.call(MERGE_RULES, moduleId)
}

export interface MergedModule {
  state: unknown
  /** How many of the offered archived states went into `state`. */
  used: number
}

/**
 * `archived` (oldest first) folded together, then the live state on top. An archived state the
 * rule cannot join to the live state's shape is skipped, so an old-format archive never blocks the
 * archives after it. With no rule, or nothing usable, the live state comes back untouched, the
 * same object.
 *
 * The first usable state starts the fold as itself, not as its join with the empty template: the
 * template is a shape test, not a side. Joined through it, a rule that reads the newer side's present
 * read an empty one: respawn dropped every archived clock (the template watches nothing), and
 * progression counted the live side's `dropped` twice. Found and fixed with step 3.8.
 */
export function mergeModule(moduleId: string, archived: readonly unknown[], live: unknown): MergedModule {
  return joinArchived(moduleId, foldArchived(moduleId, archived, live), live)
}

/** The archived side of a merge, folded once: what `joinArchived` puts the live state on top of. */
export interface FoldedArchive {
  /** The archived states joined, oldest first; undefined when none was usable. */
  acc: unknown
  used: number
}

/**
 * The archived half of `mergeModule`: each state checked against the live state's SHAPE (the
 * template) and the usable ones joined. It reads nothing of `live` but what `shapeKey` states, so a
 * caller that holds one fold per (archive set, module, `shapeKey(live)`) may join it to every later
 * live state (history.ts, audit 2026-12-03 #3).
 */
export function foldArchived(moduleId: string, archived: readonly unknown[], live: unknown): FoldedArchive {
  const rule = hasMergeRule(moduleId) ? MERGE_RULES[moduleId] : undefined
  if (rule === undefined || archived.length === 0) return { acc: undefined, used: 0 }
  const template = emptyLike(live)
  let acc: unknown = undefined
  let used = 0
  for (const state of archived) {
    if (rule(state, template) === null) continue
    const next = acc === undefined ? state : rule(acc, state)
    if (next === null) continue
    acc = next
    used++
  }
  return { acc, used }
}

/** The live state on top of an archived fold. Nothing usable, or a live state the rule refuses:
 *  the live state back, the same object. Neither input is changed. */
export function joinArchived(moduleId: string, folded: FoldedArchive, live: unknown): MergedModule {
  const rule = hasMergeRule(moduleId) ? MERGE_RULES[moduleId] : undefined
  if (rule === undefined || folded.acc === undefined) return { state: live, used: 0 }
  const merged = rule(folded.acc, live)
  return merged === null ? { state: live, used: 0 } : { state: merged, used: folded.used }
}

/** One top-level value's part of `shapeKey`. */
function scalarKey(key: string, v: unknown): string {
  if (Array.isArray(v)) return 'list'
  if (v === null) return 'null'
  if (typeof v === 'string' || typeof v === 'boolean' || (key === 'v' && typeof v === 'number')) return `${typeof v}=${String(v)}`
  return typeof v
}

/**
 * Everything of `live` that `foldArchived`'s shape test can read. The template `emptyLike` builds
 * keeps the top-level keys, which of them are lists or maps, and the scalars, and every rule's own
 * test (`isProgressionSnap`, `isKillsSnap`, ...) reads only those kinds and a `v` stamp. The key is
 * the kinds plus `v` and every string and boolean (kept although no test reads one today); a
 * number is its kind alone, so a clock such as `lastTs` moving does not change it.
 */
export function shapeKey(live: unknown): string {
  if (Array.isArray(live)) return 'list'
  if (live === null || typeof live !== 'object') return scalarKey('', live)
  const values = Object.values(live)
  if (values.every((v) => v !== null && typeof v === 'object' && !Array.isArray(v))) return 'map'
  return Object.entries(live)
    .map(([k, v]) => `${k}:${scalarKey(k, v)}`)
    .join(',')
}

/**
 * An empty value of the live state's shape (same version stamps, empty lists and maps). Joining an
 * archived state to it is how each one is checked against the live shape before it is used.
 *
 * A state that is itself a map of rows (`itemTiers`: every value a record) empties to `{}`, not to
 * a map of empty records that no rule would accept as rows. Added with step 4.2.
 */
function emptyLike(state: unknown): unknown {
  if (Array.isArray(state)) return []
  if (state === null || typeof state !== 'object') return state
  if (Object.values(state).every((v) => v !== null && typeof v === 'object' && !Array.isArray(v))) return {}
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(state)) {
    out[k] = Array.isArray(v) ? [] : v !== null && typeof v === 'object' ? {} : v
  }
  return out
}
