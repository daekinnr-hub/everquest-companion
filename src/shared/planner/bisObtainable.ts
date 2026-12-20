// planner/bisObtainable.ts — "OBTAINABLE" ON THE BEST IN SLOT SHEET (owner, 2026-11-29: *"perhaps we
// should make an "obtainable" option, someone who's never been higher than level 10, doesn't care
// about best in slot level 50 items ya know?"*; plans/2026-11-24-bis-sheet.md R6).
//
// THE REACH (owner, 2026-11-29: *"3-10 levels above is obtainable while leveling the first time. Once
// they've hit 50 the first time, it should always include gear up to that level. It shouldn't LOCK
// THEM OUT of looking for or finding BiS."*): an item is reachable when some source sits at or under
//   max(the Level box, the character's highest level ever reached) + the margin,
// the margin a number the player sets beside the checkbox, 0 to `OBTAINABLE_MARGIN_MAX`, default
// `OBTAINABLE_MARGIN`. The highest level ever is `highestLevelReached`: the top ding, the level the
// log last stated, and the level cap on the day of each reincarnation (one needs a loadout at the
// cap), so a reincarnated character back at 12 still reaches 50 gear. A reach AT the level cap hides
// nothing (`judgedLevel`): the raid mobs above the cap (Vox 55, the Plane of Sky tests 50 to 70) are
// the capped character's own content, and hiding them would lock that character out of BiS.
//
// NO ITEM STATES A REQUIRED LEVEL (R6), so the stand-in is the level of the place it comes from:
//   1. a dropping mob's stated level (`GearRow.dropLevels`, the catalog's text: "56", "9-12", "~53"),
//      read by `zoneLevels.statedLevel`, whose first digit run is the LOW end of a range;
//   2. when some dropper states no level, the low end of each drop zone's profile (the lowest level
//      its mobs state, `zoneLevelProfile`), injected as `zoneLow`;
//   3. each quest that rewards it (owner, 2026-11-29: *"quests should be dependent on the level of
//      the items required to obtain it if known otherwise just include all quest items with
//      obtainable selected"*): the quest's stated minimum level; else the HIGHEST of its required
//      items' levels, each read by rules 1 and 2 alone (one level deep: a required item's own quests
//      are not followed, so no loop), when every required item states one; else the quest states
//      nothing. The start zone is no longer read: a quest given in Qeynos is no level-1 quest.
// An item is reachable when ANY of those is within the reach.
//
// CRAFTED IS ALWAYS REACHABLE (owner, 2026-11-29: *"crafted would probably just be always included as
// they can purchase them or mats probably"*): a row a tradeskill recipe makes (`GearRow.playerCrafted`,
// the item page's structured recipe, the same `craftedBy` the Tradeskills recipe book is built from)
// is `crafted`, kept and marked so, whatever its drop levels say.
//
// UNKNOWN IS NEVER HIDDEN: an item none of the three states a level for (a vendor item, an
// unwitnessed reward, a quest whose level and items are unstated) is `unknown` and is kept; the card
// marks it. A held or worn copy is the sheet's own business (`bisAdmits` lets it through whatever
// this says).
//
// PURE, and the corpora are INJECTED (the shared/planner house rule): the renderer hands in the
// catalog folds, the tests hand in synthetic ones.

import type { GearRow } from './gear'
import { itemSourceOutOfEra, type ItemSource } from '../itemSources'
import { levelCapOn } from './statCaps'
import { statedLevel } from './zoneLevels'

/** The margin a new player gets: how far above the reach level a source may sit (owner: 3 to 10). */
export const OBTAINABLE_MARGIN = 5
/** The most the margin box takes. */
export const OBTAINABLE_MARGIN_MAX = 10

/** A margin as the box stores it: 0 to `OBTAINABLE_MARGIN_MAX`, whole; anything odd is the default. */
export function clampObtainableMargin(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n) ? Math.min(OBTAINABLE_MARGIN_MAX, Math.max(0, Math.round(n))) : OBTAINABLE_MARGIN
}

/** A quest that rewards the item: its stated minimum level and the items it asks for, when the data states them. */
export interface QuestLevelSource {
  minLevel?: number
  requiredItems?: readonly string[]
}

/** An item's drop witnesses, as a gear row or the mob catalog states them. */
export type ObtainableDrops = Pick<GearRow, 'dropLevels' | 'dropZones'>

/** The catalog folds the stand-in reads. */
export interface LevelLookups {
  /** a zone's lowest stated mob level, or undefined when the catalog profiles none */
  zoneLow: (zone: string) => number | undefined
  /** the quests that reward the item key (`GearRow.key`) */
  quests: (key: string) => readonly QuestLevelSource[]
  /** a required item's drop witnesses by its name, or undefined when nothing drops it */
  itemDrops?: (name: string) => ObtainableDrops | undefined
}

export type ObtainableRow = Pick<GearRow, 'key' | 'dropLevels' | 'dropZones' | 'playerCrafted'>

/** A mob-catalog drop witness, as `itemSources.ItemSource` carries it. */
export type CatalogDrop = Pick<ItemSource, 'mob' | 'mobPage' | 'levelText' | 'outOfEra' | 'eraTag'> & { zones: readonly string[] }

/** A required item's mob-catalog witnesses as drop columns (out-of-era mobs left out under `eraOnly`: the build's flag
 *  with its banner re-read, `itemSourceOutOfEra`); undefined when none. */
export function catalogDrops(sources: readonly CatalogDrop[], eraOnly: boolean): ObtainableDrops | undefined {
  const kept = sources.filter((s) => !eraOnly || !itemSourceOutOfEra(s))
  if (kept.length === 0) return undefined
  return { dropLevels: kept.map((s) => s.levelText ?? ''), dropZones: [...new Set(kept.flatMap((s) => s.zones))] }
}

/** Rules 1 and 2: every mob level stated (low end), plus the zones' low ends when some dropper states none. */
function dropSourceLevels(drops: ObtainableDrops, zoneLow: LevelLookups['zoneLow']): number[] {
  const out: number[] = []
  const mobs = drops.dropLevels ?? []
  for (const text of mobs) {
    const n = statedLevel(text)
    if (n !== null) out.push(n)
  }
  // A dropper with no stated level lends the zones' low ends (the zones are not aligned to the mobs).
  if (mobs.some((t) => statedLevel(t) === null)) {
    for (const zone of drops.dropZones ?? []) {
      const n = zoneLow(zone)
      if (n !== undefined) out.push(n)
    }
  }
  return out
}

/** A required item's level: the lowest its drops state (rules 1 and 2), or null when none does. */
function requiredItemLevel(name: string, lookups: LevelLookups): number | null {
  const drops = lookups.itemDrops?.(name)
  if (drops === undefined) return null
  const levels = dropSourceLevels(drops, lookups.zoneLow)
  return levels.length === 0 ? null : Math.min(...levels)
}

/** Rule 3: the stated minimum; else the highest required item's level when every one states one; else null. */
export function questLevel(quest: QuestLevelSource, lookups: LevelLookups): number | null {
  if (quest.minLevel !== undefined) return quest.minLevel
  const needs = quest.requiredItems ?? []
  if (needs.length === 0) return null
  let top = -Infinity
  for (const name of needs) {
    const n = requiredItemLevel(name, lookups)
    if (n === null) return null
    top = Math.max(top, n)
  }
  return top
}

/** Every level the item's sources state, low end of each; `[]` when none states one. */
export function sourceLevels(row: ObtainableRow, lookups: LevelLookups): number[] {
  const out = dropSourceLevels(row, lookups.zoneLow)
  for (const q of lookups.quests(row.key)) {
    const n = questLevel(q, lookups)
    if (n !== null) out.push(n)
  }
  return out
}

/** The lowest level any source states, or null when none states one. */
export function lowestSourceLevel(row: ObtainableRow, lookups: LevelLookups): number | null {
  const levels = sourceLevels(row, lookups)
  return levels.length === 0 ? null : Math.min(...levels)
}

export type Obtainable = 'reachable' | 'crafted' | 'beyond' | 'unknown'
/** The verdicts a kept card explains: a recipe makes it, or nothing states its level. */
export type ObtainNote = Extract<Obtainable, 'crafted' | 'unknown'>

/** Can a character whose reach level is `level` get this item? `unknown` when no source states a level. */
export function obtainableAt(row: ObtainableRow, level: number, lookups: LevelLookups, margin = OBTAINABLE_MARGIN): Obtainable {
  if (row.playerCrafted) return 'crafted'
  const low = lowestSourceLevel(row, lookups)
  if (low === null) return 'unknown'
  return low <= level + margin ? 'reachable' : 'beyond'
}

/** The sheet's gate: hides only `beyond`; reachable, crafted and unknown stay. */
export function obtainableAdmit(level: number, lookups: LevelLookups, margin = OBTAINABLE_MARGIN): (row: ObtainableRow) => boolean {
  return (row) => obtainableAt(row, level, lookups, margin) !== 'beyond'
}

/** What the log knows of the character's past levels. */
export interface LevelHistory {
  /** every ding the record holds, archives included */
  dings: readonly { level: number }[]
  /** when each reincarnation happened (each needs a loadout at the cap of its day) */
  reincarnations: readonly number[]
  /** the level the log last stated (ding or `/who`), or null */
  stated: number | null
}

/** The highest level the character has ever reached, or null when the log states none. */
export function highestLevelReached({ dings, reincarnations, stated }: LevelHistory): number | null {
  let top = stated ?? -Infinity
  for (const d of dings) top = Math.max(top, d.level)
  for (const ts of reincarnations) top = Math.max(top, levelCapOn(ts))
  return Number.isFinite(top) ? top : null
}

/** The level Obtainable reaches from: the Level box, or the highest ever reached when that is higher. */
export interface ObtainableReach {
  level: number
  /** the highest level ever lifted it above the box */
  fromPeak: boolean
  /** the level is the cap: every source counts (no gear is beyond a character at the cap) */
  atCap: boolean
}

/** `cap` is the level cap on the app's day (`levelCapNow`). */
export function obtainableReach(box: number, peak: number | null, cap: number): ObtainableReach {
  const fromPeak = peak !== null && peak > box
  const level = fromPeak ? peak : box
  return { level, fromPeak, atCap: level >= cap }
}

/** The level the gate judges by: the reach level, or no bound at all at the cap. */
export function judgedLevel(reach: ObtainableReach): number {
  return reach.atCap ? Number.POSITIVE_INFINITY : reach.level
}

/** The controls' line: "Reach: up to 30 + 5 (your highest level so far)", or at the cap "Reach: every level (50, the level cap)". */
export function reachText(reach: ObtainableReach, margin: number): string {
  const why = reach.fromPeak ? 'your highest level so far' : 'the Level box'
  if (reach.atCap) return `Reach: every level (${String(reach.level)}, the level cap, ${why})`
  return `Reach: up to ${String(reach.level)} + ${String(margin)} (${why})`
}
