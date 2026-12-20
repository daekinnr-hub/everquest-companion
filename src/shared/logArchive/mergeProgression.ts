// shared/logArchive/mergeProgression.ts — the `progression` module across an archive and the live
// log (step 4.5).
//
// The columns join older first and are NOT cut to the engine's caps (audit, 2026-11-29). The caps
// exist for the live fold's memory; this copy is built in main per read, and every row it keeps is
// history a reader needs. Cutting it made the coin column's 20,000-row cap set one `windowStart`
// (Oct 13 on the owner's log) that every reader took as "the record ends here", though experience,
// kills, zones and levels reached back to Aug 12: the Guide's "since 10/13", 54% of all coin gone,
// 210 of 446 dings refused as clipped. Untrimmed, the owner's merged progression is 3.6 MB, not 2.7.
// Three things are more than a join:
//
//   * `killZone` indexes `zoneName`, so the live side's indexes move up by the archive's zone count.
//   * The archive's last zone band is still open (it ends at 0). The fold closes an open band at the
//     next zone line, so it is closed at the live log's first zone start.
//   * A live kill before the live log's first zone line has no zone (-1, and '' in the named ring).
//     Read as one log, the fold puts it in the zone the archive ended in, so the merge does the same.
//     Only when the live side has dropped nothing: then -1 can mean nothing else.
//   * `dropped` and `windowStart` are each side's own (a side the engine cut keeps its floor; a live
//     side cut after the archive leaves a hole, and its floor is the later one): nothing is cut here.
//     `floors` states each column group's own (progressionFloors.ts), so a reader of experience is
//     not held to the coin column's floor.
//
// The level and AA columns are uncapped, as in the fold. The named recent-kills ring keeps its last
// `RECENT_KILL_CAP` by count.

import type { ProgressionSnap } from '../types'
import { joinedFloors } from '../progressionFloors'

/** `progression.rs` RECENT_KILL_CAP. */
const RECENT_KILL_CAP = 50

/** The snapshot's required keys: an optional column is merged by `OPTIONAL_GROUPS` instead. */
type Required_<T> = { [K in keyof T]-?: undefined extends T[K] ? never : K }[keyof T]
type Column = Exclude<Required_<ProgressionSnap>, 'recentKills' | 'lastTs' | 'windowStart' | 'dropped'>

interface Group {
  /** Index-aligned columns; the first holds the timestamps `windowStart` is read from. */
  cols: readonly Column[]
  /** `progression.rs` cap, or null for an uncapped column: what the engine cuts a live log to. */
  cap: number | null
}

const GROUPS: readonly Group[] = [
  { cols: ['expTs', 'expPct', 'expFlag'], cap: 40_000 },
  { cols: ['killTs', 'killZone', 'killCredit'], cap: 40_000 },
  { cols: ['witnessTs'], cap: 20_000 },
  { cols: ['lootTs'], cap: 20_000 },
  { cols: ['zoneStart', 'zoneEnd', 'zoneName'], cap: 4_000 },
  { cols: ['offlineStart', 'offlineEnd', 'offlineCamped'], cap: 4_000 },
  { cols: ['levelTs', 'levelValue'], cap: null },
  { cols: ['aaGainTs', 'aaGainAmount'], cap: null }
]

type Columns = Record<Column, (number | string)[]>

/** Columns a newer fold adds (coin and deaths, `coin-and-deaths`), merged when either side has them,
 * so this file builds with or without that branch and an archive made before it reads as none. */
const OPTIONAL_GROUPS: readonly { cols: readonly string[]; cap: number }[] = [
  { cols: ['coinTs', 'coinCopper', 'coinSold'], cap: 20_000 },
  { cols: ['deathTs', 'deathKiller'], cap: 4_000 },
  { cols: ['crawlTs'], cap: 4_000 },
  { cols: ['tokenTs', 'tokenStep'], cap: 4_000 },
  { cols: ['voidTs'], cap: 4_000 },
  { cols: ['raidTs', 'raidTask', 'raidStep'], cap: 4_000 },
  { cols: ['gotTs', 'gotItem', 'gotVia', 'gotCount'], cap: 4_000 },
  { cols: ['spendTs', 'spendCurrency', 'spendAmount'], cap: 4_000 }
]

/**
 * The kill columns the Leveling guide added (2026-11-28), aligned with `killTs`: `killName` indexes
 * `killNames`, so the live side's indexes are remapped into the merged table (the archive's names
 * first, the live side's new ones after). A side folded before them reads as -1 per kill.
 * `killConLevel` (2026-12-05) is joined only when either side has it, -1 for the side without.
 */
function killExtras(older: ProgressionSnap, newer: ProgressionSnap): Partial<ProgressionSnap> {
  if (older.killName === undefined && newer.killName === undefined) return {}
  const killNames = [...(older.killNames ?? [])]
  const at = new Map(killNames.map((n, i) => [n, i]))
  const remap = (newer.killNames ?? []).map((n) => {
    const i = at.get(n) ?? killNames.push(n) - 1
    at.set(n, i)
    return i
  })
  const side = (s: ProgressionSnap, c: 'killName' | 'killExpPct' | 'killExpFlag' | 'killConLevel'): number[] => s[c] ?? s.killTs.map(() => -1)
  const con = older.killConLevel === undefined && newer.killConLevel === undefined ? {} : { killConLevel: [...side(older, 'killConLevel'), ...side(newer, 'killConLevel')] }
  return {
    ...con,
    killName: [...side(older, 'killName'), ...side(newer, 'killName').map((i) => (i >= 0 ? (remap[i] ?? -1) : -1))],
    killExpPct: [...side(older, 'killExpPct'), ...side(newer, 'killExpPct')],
    killExpFlag: [...side(older, 'killExpFlag'), ...side(newer, 'killExpFlag')],
    killNames
  }
}

const arrayOr = (v: unknown): unknown[] => (Array.isArray(v) ? (v as unknown[]) : [])

/** One side's column, or '' for each of its rows when it lacks it (a fold from before `coinSold`). */
const column = (side: Record<string, unknown>, c: string, lead: string): unknown[] =>
  Array.isArray(side[c]) ? (side[c] as unknown[]) : arrayOr(side[lead]).map(() => '')

/** The optional columns joined older first, uncut, where either side has them. */
function optional(older: ProgressionSnap, newer: ProgressionSnap): Record<string, unknown[]> {
  const o = older as unknown as Record<string, unknown>
  const n = newer as unknown as Record<string, unknown>
  const cols: Record<string, unknown[]> = {}
  for (const g of OPTIONAL_GROUPS) {
    if (!g.cols.some((c) => Array.isArray(o[c]) || Array.isArray(n[c]))) continue
    for (const c of g.cols) cols[c] = [...column(o, c, g.cols[0]), ...column(n, c, g.cols[0])]
  }
  return cols
}

export function isProgressionSnap(x: unknown): x is ProgressionSnap {
  if (x === null || typeof x !== 'object') return false
  const s = x as Record<string, unknown>
  if (!Array.isArray(s.recentKills)) return false
  if (![s.lastTs, s.windowStart, s.dropped].every((n) => typeof n === 'number')) return false
  return GROUPS.every((g) => {
    const lens = g.cols.map((c) => (Array.isArray(s[c]) ? (s[c] as unknown[]).length : -1))
    return lens[0] >= 0 && lens.every((n) => n === lens[0])
  })
}

/** Every column joined, older first, with the live side's zone indexes moved past the archive's. */
function joined(older: ProgressionSnap, newer: ProgressionSnap, carried: number): Columns {
  const out = {} as Columns
  for (const g of GROUPS) for (const c of g.cols) out[c] = [...older[c], ...newer[c]]
  const shift = older.zoneStart.length
  out.killZone = [...older.killZone, ...newer.killZone.map((z) => (z >= 0 ? z + shift : carried))]
  const last = older.zoneEnd.length - 1
  if (last >= 0 && older.zoneEnd[last] === 0 && newer.zoneStart.length > 0) out.zoneEnd[last] = newer.zoneStart[0]
  return out
}

/** The join's per-group floors, absent while nothing is cut. */
function floorsOf(older: ProgressionSnap, newer: ProgressionSnap): Pick<ProgressionSnap, 'floors'> {
  const floors = joinedFloors(older, newer)
  return floors === undefined ? {} : { floors }
}

/** `older` then `newer`, or null when either is not a progression snapshot. */
export function mergeProgression(older: unknown, newer: unknown): ProgressionSnap | null {
  if (!isProgressionSnap(older) || !isProgressionSnap(newer)) return null
  // The zone the archive ended in, for live kills before the live log's first zone line.
  const carried = newer.windowStart === 0 ? older.zoneStart.length - 1 : -1
  const carriedName = carried >= 0 ? older.zoneName[carried] : ''
  const cols = joined(older, newer, carried)
  const live = newer.recentKills.map((k) => (k.zone === '' ? { ...k, zone: carriedName } : { ...k }))
  return {
    ...(cols as unknown as Omit<ProgressionSnap, 'recentKills' | 'lastTs' | 'windowStart' | 'dropped'>),
    ...optional(older, newer),
    ...killExtras(older, newer),
    recentKills: [...older.recentKills.map((k) => ({ ...k })), ...live].slice(-RECENT_KILL_CAP),
    lastTs: Math.max(older.lastTs, newer.lastTs),
    windowStart: Math.max(older.windowStart, newer.windowStart),
    ...floorsOf(older, newer),
    dropped: older.dropped + newer.dropped
  }
}
