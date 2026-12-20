// planner/statOutside.ts — WHAT FILLS AN ATTRIBUTE CAP BEFORE ANY GEAR DOES, for the Best in slot sheet
// (owner, 2026-12-12: *"with my shamen buffs i'm way over the cap, are we taking that into
// accouint?"*; *"take into account the recommended buffs for my trio into the stats"*; *"i just don't
// want it to recomomend a 50str item just becase it has strength when the VALUE of those str points
// decreases after the cap"*).
//
// The sheet held the GEAR's total alone to the cap, so a character with 99 STR of their own and 200
// from buffs was told 406 STR of gear was all worth full price. Here are the three parts that are not
// gear: the race's and classes' starting stats, the Innate Eminence AA, and the buffs the Spell sets
// tab suggests for the classes (Buffs and Permanent; `gear/useOutsideStats.ts` asks for them).
//
// THE SUM IS THE GAME'S: the owner's stats window, 2026-12-12 (WAR/MNK/SHM, Iksar, Innate Eminence 7,
// no STR buff) read STR 397 with 298 on his gear: 70 + 10 + 5 + 14 = 99.
//
// PAST A SOFT CAP A POINT STILL COUNTS (owner: *"but don't; toss out all str, it's no longer a hard
// cap"*): the cap keeps its `over`; only the room under it is smaller (`roomFor`).
//
// ONLY THE BUFFS THE CHARACTER CAN CAST NOW COUNT (owner, 2026-12-14: *"use the buffs recommended, as
// long as i can use them"*; `spellSetUsable.ts` decides which): `skipped` keeps the ones the full
// suggestion had that are not counted, with why, and `from` names a counted buff at the rank held
// ("Rage IX"), for the column's hover.
//
// PURE, relative value imports (the shared/planner house rule) so the node test runner loads it.

import { aaFold } from '../aaLogMatch'
import type { ClassAbbr } from '../classCombo'
import type { BuffTotals } from '../spellLoadout'
import type { SkippedBuff, TrioBuff } from '../spellSetUsable'
import { isGearStatKey, type GearStatKey, type GearStats } from './gear'
import { ATTRIBUTES, type Attribute, type StatCaps } from './statCaps'

export type AttributeSum = Readonly<Partial<Record<Attribute, number>>>

type Seven = readonly [str: number, sta: number, agi: number, dex: number, wis: number, int: number, cha: number]
const ORDER: readonly Attribute[] = ['STR', 'STA', 'AGI', 'DEX', 'WIS', 'INT', 'CHA']

/** A race's starting stats: eqlwiki's Statistics page ("Primary Stats"), keyed by `raceKey`. */
// prettier-ignore
const RACE_STATS: Readonly<Record<string, Seven>> = {
  barbarian: [103, 95, 82, 70, 70, 60, 55], darkelf: [60, 65, 90, 75, 83, 99, 60], dwarf: [90, 90, 70, 90, 83, 60, 45],
  erudite: [60, 70, 70, 70, 83, 107, 70], froglok: [70, 80, 100, 100, 75, 75, 50], gnome: [60, 70, 85, 85, 67, 98, 60],
  halfdarkelf: [85, 90, 85, 80, 55, 95, 70], halfelf: [70, 70, 90, 85, 60, 75, 75], halfling: [70, 75, 95, 90, 80, 67, 50],
  highelf: [55, 65, 85, 70, 95, 92, 80], human: [75, 75, 75, 75, 75, 75, 75], iksar: [70, 70, 90, 85, 80, 75, 55],
  kerra: [90, 75, 90, 70, 70, 65, 65], kerran: [90, 75, 90, 70, 70, 65, 65], ogre: [130, 127, 70, 70, 67, 60, 37], troll: [108, 114, 83, 75, 60, 52, 40],
  woodelf: [65, 65, 95, 80, 80, 75, 75]
}

/** What each chosen class adds to the starting stats (same page, "Class Stat Modifiers"); all three add. */
// prettier-ignore
const CLASS_STATS: Readonly<Record<ClassAbbr, Seven>> = {
  BRD: [5, 0, 0, 10, 0, 0, 15], BST: [0, 10, 5, 0, 10, 0, 5], BER: [15, 5, 0, 10, 0, 0, 0], CLR: [5, 10, 0, 0, 15, 0, 0],
  DRU: [0, 15, 0, 0, 15, 0, 0], ENC: [0, 0, 0, 0, 0, 15, 15], MAG: [0, 15, 0, 0, 0, 15, 0], MNK: [5, 5, 10, 10, 0, 0, 0],
  NEC: [0, 0, 0, 15, 0, 15, 0], PAL: [10, 5, 0, 0, 5, 0, 10], RNG: [5, 10, 10, 0, 5, 0, 0], ROG: [0, 0, 15, 15, 0, 0, 0],
  SHD: [10, 5, 0, 0, 0, 10, 5], SHM: [0, 10, 0, 0, 15, 0, 5], WAR: [10, 15, 5, 0, 0, 0, 0], WIZ: [0, 15, 0, 0, 0, 15, 0]
}

/** The AA that adds to all seven attributes: "by 14 points" at rank 7, 2 a rank. */
export const EMINENCE_AA = 'Innate Eminence'
const EMINENCE_PER_RANK = 2

/** `Half Elf`, `Half-Elf` and `half elf` are one race. */
const raceKey = (race: string): string => aaFold(race).replace(/[^a-z]/g, '')

/** The least any race starts with: what a character whose race the log never stated surely has. */
const LEAST: Seven = ORDER.map((_, i) => Math.min(...Object.values(RACE_STATS).map((r) => r[i]))) as unknown as Seven

/** Where one attribute's points that are not gear come from. */
export interface OutsideStats {
  /** race, classes and Innate Eminence */
  own: AttributeSum
  /** the suggested buffs, when counted */
  buffs: AttributeSum
  /** both added */
  total: AttributeSum
  /** the race the starting stats are read for; null = not stated, so the least any race has */
  race: string | null
  /** everything the buffs give, as an item would state it (haste a percent), so the board's chips read it the same way */
  buffStats: GearStats
  /** which buffs give which stat, for the words: named at the rank held ("Rage IX") when `counted` says it */
  from: Readonly<Partial<Record<GearStatKey, readonly string[]>>>
  /** the suggested buffs the character cannot cast now, not counted (`spellSetUsable.ts`); empty when none */
  skipped: readonly SkippedBuff[]
}

/** What the buffs' words read beside their totals: the counted ones' names at their rank, and the skipped ones. */
export interface BuffNotes {
  counted?: readonly TrioBuff[]
  skipped?: readonly SkippedBuff[]
}

/**
 * " Not counted: Shroud of the Spirits (AC +26), not scribed.": the suggested buffs giving one of `keys` that the
 * character cannot cast now (owner, 2026-12-14: *"as long as i can use them"*); '' for none. Leads with a space.
 */
export function notCountedText(keys: readonly string[], o: Pick<OutsideStats, 'skipped'>): string {
  const hit = o.skipped.filter((b) => b.keys.some((k) => keys.includes(k)))
  return hit.length === 0 ? '' : ` Not counted: ${hit.map((b) => `${b.label} (${b.what}), ${b.because}`).join('; ')}.`
}

/** The character's own attributes with nothing worn and no buff. */
export function ownAttributes(race: string | null, classes: readonly ClassAbbr[], eminence: number): AttributeSum {
  const start = (race === null ? undefined : RACE_STATS[raceKey(race)]) ?? LEAST
  return Object.fromEntries(ORDER.map((a, i) => [a, start[i] + classes.reduce((sum, c) => sum + CLASS_STATS[c][i], 0) + EMINENCE_PER_RANK * eminence]))
}

/** Everything that is not gear. `buffs` are the suggested sets' totals (none = not counted); `notes` their words. */
export function outsideStats(
  who: { race: string | null; classes: readonly ClassAbbr[]; eminence: number },
  buffs: readonly BuffTotals[],
  notes: BuffNotes = {}
): OutsideStats {
  const own = ownAttributes(who.race, who.classes, who.eminence)
  const buffStats: Partial<Record<GearStatKey, number>> = {}
  const from: Partial<Record<GearStatKey, string[]>> = {}
  const labels = new Map((notes.counted ?? []).map((b) => [b.name, b.label] as const))
  // Haste is the one percent an item states too; run speed and the like are no board stat.
  for (const row of buffs.flatMap((b) => [...b.points, ...b.percents.filter((p) => p.key === 'HASTE')])) {
    if (!isGearStatKey(row.key)) continue
    buffStats[row.key] = (buffStats[row.key] ?? 0) + row.amount
    from[row.key] = [...(from[row.key] ?? []), ...row.from.map((n) => labels.get(n) ?? n)]
  }
  const sum = Object.fromEntries(ATTRIBUTES.flatMap((a) => (buffStats[a] === undefined ? [] : [[a, buffStats[a]]]))) as Partial<Record<Attribute, number>>
  const total = Object.fromEntries(ATTRIBUTES.map((a) => [a, (own[a] ?? 0) + (sum[a] ?? 0)]))
  const known = who.race !== null && RACE_STATS[raceKey(who.race)] !== undefined
  return { own, buffs: sum, total, race: known ? who.race : null, buffStats, from, skipped: notes.skipped ?? [] }
}

/**
 * The caps as the GEAR meets them: the room left under each once `outside` is in it. Past it a point
 * counts the cap's `over`, as before, so counting gear against this gives what the whole character's
 * total gains from the gear, to the point.
 */
export function roomFor(caps: StatCaps, outside: AttributeSum): StatCaps {
  return Object.fromEntries(
    ATTRIBUTES.flatMap((a) => {
      const cap = caps[a]
      return cap === undefined ? [] : [[a, { value: Math.max(0, cap.value - Math.max(0, outside[a] ?? 0)), over: cap.over }]]
    })
  )
}
