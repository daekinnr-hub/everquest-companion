// shared/classPools.ts — A CLASS'S HP AND MANA AT A LEVEL, from the game client's own `Resources/basedata.txt`
// (owner, 2026-12-15, on modelling the pools from the client's files: "sure if we know them").
//
// READ FROM THE PLAYER'S OWN INSTALL, the way `spells_us.txt` and the Collection tables are (main/ipc/classPools.ts):
// nothing of the game's is copied into this repo or shipped. TrioForge (a public EQ Legends gear planner) pointed us
// at the file; this reading is ours, from the file itself and the owner's log (agent/MEASURED.md "Class pools").
//
// THE FILE: no header, ten caret fields a row, 16 classes x levels 1 to 130.
//   level ^ class ^ HP ^ mana ^ endurance ^ (two small numbers, not read) ^ HP per STA ^ mana per point ^ endurance factor
// The class is the client's class number, in the order of `spells_us.txt`'s class columns (`spellsUsColumns.json`
// classOrder: 1 = WAR ... 16 = BER); the four pure melee classes have mana 0 and mana per point 0 (to level 85). HP per
// STA is HP / 300 and mana per point is mana / 200 on every row to level 80, the shape of the classic formulas
// (MEASURED.md "BiS sheet research"), with Legends' own numbers.
//
// WHAT THE OWNER'S LOG SHOWS (Perfect Self heals 50% of maximum health, by the client's own text): a trio's maximum HP
// follows this table's level curve to 2 HP, at the DISPLAYED level (the lowest class's), for every class. Which pools
// count: only the TWO LARGEST fit his STA (`HP_POOLS_COUNTED`; his gear read from a dump two days later, the one there
// is). Not known, so not used: how mana pools combine (one pool per casting stat, as before), the endurance formula, the
// constant and the STA knee the emulators use, Natural Durability's percent. No owner window has checked any of it yet
// (MEASURED.md names the one that would).
//
// PURE, relative value imports (the shared house rule) so the node test runner loads it.

import type { ClassAbbr } from './classCombo'
import COLUMNS from './spellsUsColumns.json'

/** The file, under the install's `Resources` folder. */
export const BASEDATA_FILE = 'basedata.txt'

/** Of a character's class pools, how many count for its maximum HP: the two largest (owner's log, MEASURED.md). */
export const HP_POOLS_COUNTED = 2

/**
 * A casting-stat point between 100 and 200 counts this many times its class's mana per point. The classic formula's
 * band (MEASURED.md "BiS sheet research"), kept where the file has nothing: basedata.txt states one factor a class.
 */
export const MANA_BAND_100_200 = 2.5

/** One class at one level, as the file states it. */
export interface ClassPoolRow {
  level: number
  cls: ClassAbbr
  hp: number
  mana: number
  end: number
  hpPerSta: number
  manaPerPoint: number
  endFactor: number
}

/** What main answers: the rows, or none with the reason the tab can name. */
export interface ClassPoolsPayload {
  rows: readonly ClassPoolRow[]
  /** the file read, or null when there was none to read */
  file: string | null
  /** the file's modified time and size when read ('' for none): the same stamp is the same table */
  stamp: string
}

export const NO_CLASS_POOLS: ClassPoolsPayload = { rows: [], file: null, stamp: '' }

const CLASS_ORDER = COLUMNS.classOrder as readonly ClassAbbr[]

/** A row of the file, or null for anything that is not ten numbers with a known class. */
function parseRow(line: string): ClassPoolRow | null {
  const f = line.trim().split('^')
  if (f.length < 10) return null
  const n = f.slice(0, 10).map(Number)
  if (n.some((v) => !Number.isFinite(v))) return null
  const cls = CLASS_ORDER[n[1] - 1]
  if (cls === undefined || !Number.isInteger(n[0]) || n[0] < 1) return null
  return { level: n[0], cls, hp: n[2], mana: n[3], end: n[4], hpPerSta: n[7], manaPerPoint: n[8], endFactor: n[9] }
}

/** Every well-formed row of `basedata.txt`'s text; a line that is not one is skipped. */
export function parseBaseData(text: string): ClassPoolRow[] {
  const rows: ClassPoolRow[] = []
  for (const line of text.split(/\r?\n/)) {
    const row = parseRow(line)
    if (row !== null) rows.push(row)
  }
  return rows
}

/** The rows by class and level, for lookups. */
export type ClassPoolTable = ReadonlyMap<string, ClassPoolRow>

const keyOf = (cls: ClassAbbr, level: number): string => `${cls}|${String(level)}`

export function classPoolTable(rows: readonly ClassPoolRow[]): ClassPoolTable {
  return new Map(rows.map((r) => [keyOf(r.cls, r.level), r]))
}

export function classPool(table: ClassPoolTable, cls: ClassAbbr, level: number): ClassPoolRow | undefined {
  return table.get(keyOf(cls, level))
}

/** What one point of an attribute is worth for a set of classes at a level, from the file. */
export interface PoolPoints {
  hpPerSta: number
  /** the classes whose HP pools STA counts in, the largest first */
  hpPools: readonly ClassAbbr[]
  /** a point of WIS and of INT between 100 and 200: the best class of that stat's mana per point x the band */
  manaPerWis: number
  manaPerInt: number
}

/**
 * The file's answer for `classes` at `level`, or undefined when a class has no row there (no file, a level past it).
 * HP: STA adds to every class pool that counts, the two largest (by the class's base HP, the order the pools keep at
 * any STA, since a pool is its base x (1 + STA / 300)). Mana: one pool per casting stat, the old rule.
 */
export function poolPoints(table: ClassPoolTable, classes: readonly ClassAbbr[], level: number, manaStat: (c: ClassAbbr) => 'INT' | 'WIS' | undefined): PoolPoints | undefined {
  if (classes.length === 0) return undefined
  const rows: ClassPoolRow[] = []
  for (const c of classes) {
    const row = classPool(table, c, level)
    if (row === undefined) return undefined
    rows.push(row)
  }
  const counted = [...rows].sort((a, b) => b.hp - a.hp).slice(0, HP_POOLS_COUNTED)
  const best = (stat: 'INT' | 'WIS'): number => Math.max(0, ...rows.filter((r) => manaStat(r.cls) === stat).map((r) => r.manaPerPoint))
  return {
    hpPerSta: counted.reduce((sum, r) => sum + r.hpPerSta, 0),
    hpPools: counted.map((r) => r.cls),
    manaPerWis: best('WIS') * MANA_BAND_100_200,
    manaPerInt: best('INT') * MANA_BAND_100_200
  }
}
