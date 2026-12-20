// shared/levelingGuideRate.ts — which number a Leveling guide cell shows over the player's own log:
// the best visit, the typical visit, or every visit pooled (owner, 2026-11-29: "if I go to a zone and
// i'm killing things slowly just goofing around, that might be say 2 motes per hour. Then i go back
// with intent, and i'm killing as fast as I can, that might be 5 motes per hour. we need to see the
// "best"", then "yes we want our best visit, probably an average excluding outliers right? then they
// can choose, default being best?"; requirements/leveling-zones.md). Pure; types only from
// levelingGuide.ts, which calls in here.
//
// A VISIT is one continuous stay in one zone: a zone line to the next zone line or a logout
// (levelingGuideLog.ts `visitStart`), split by level range as cells are, and by solo or group by the
// moment's party rule. Visit rows carry the stay's first instant as its id (`GuideVisits`).
//
//   * Best visit: the fastest single qualifying visit.
//   * Typical: the qualifying visits' time-weighted average (their amounts over their hours), after
//     dropping outliers by the 1.5 x IQR rule on per-visit rates when there are 4 or more.
//   * Every visit: all visits pooled, from the same pieces (`pooledSides`); the Developer's route,
//     which keeps no visits, pools its rows.
// Each is per side: solo and group are never pooled (owner, 2026-11-29: "solo and group need to be
// split that's not fair"); the Either pick shows the better side.
// A visit qualifies when it passes the player's own "Time in zone" and, in Major Potential,
// "Potential looted" picks, nothing stricter (owner, 2026-11-29: "why would best have a 20 min rule
// that contradicts the drop down selection"). A cell where no visit passes falls back to every visit
// pooled, so it never vanishes where Every visit shows it.
// TYPICAL GOLD AND POTENTIAL COUNT EVERY VISIT OF ACTIVE PLAY (owner, 2026-12-06: "If we are actively
// killing mobs, that should be the timeframe counted toward the motes timeframe ... If we were in a
// zone, and we had 20 mins active time tracked on the exp tab, that same 20 mins should apply towards
// the other gold and potentials tabs"): a visit's hours are its active time (the XP view's own gaps,
// levelingGuideLog.ts `activeGaps`), and a visit that looted nothing in them is a rate of 0, not
// left out. Typical used to drop visits with no drops (and, in Potential, under the "Potential
// looted" pick), which made "4.5 h of nothing, then 6 motes in 0.5 h" read 12 an hour, not 1.2. The
// drops pick still holds for the cell (levelingGuide.ts `passes`) and for Best's single visit.

import type { GuideMode, GuidePick, GuideSide, GuideView, LevelRow } from './levelingGuide'

/** One visit's piece of a LevelRow (levelingGuideRate.ts): [zone, ding level, S|G, levels, active
 *  hours, the visit's first instant] */
export type LevelVisitRow = readonly [string, number, GuideMode, number, number, number]
/** One visit's piece of a GoldRow and MoteRow: [zone, level the player was at, S|G, active hours,
 *  pp coin + auto-sold, pp kept loot, Major Potential looted, the visit's first instant] */
export type FarmVisitRow = readonly [string, number, GuideMode, number, number, number, number, number]

/** The rows again, visit by visit, for the Best visit and Typical rates: My log only. */
export interface GuideVisits {
  levels: readonly LevelVisitRow[]
  farm: readonly FarmVisitRow[]
}

export type RateMode = 'best' | 'typical' | 'all'
export const RATE_MODES: readonly RateMode[] = ['best', 'typical', 'all']

/** "Since" over My log: every day (0), or the last 90, 30 or 7 days. */
export type SinceDays = 0 | 90 | 30 | 7
export const SINCE_CHOICES: readonly SinceDays[] = [0, 90, 30, 7]

/** The least active time a visit's rate stands on, under every "Time in zone" pick ("any" included). */
export const VISIT_MIN_HOURS = 1 / 60
/** A stay's piece at one level shorter than this joins its neighbour (`visitCells`). */
export const FOLD_HOURS = 5 / 60
/** Typical drops outliers only from this many visits up. */
export const TYPICAL_MIN_VISITS = 4
/** The fence: rates outside [Q1 - k IQR, Q3 + k IQR] are outliers. */
export const IQR_K = 1.5

/** What a Best or Typical number rests on: the hover says it. */
export interface VisitNote {
  mode: 'best' | 'typical'
  /** Best: the visit's first instant */
  start: number | null
  /** visits averaged (Best: 1) */
  used: number
  /** Typical: outliers left out */
  dropped: number
  /** qualifying visits in the cell */
  of: number
  /** no single visit was long enough: every visit pooled instead (owner, 2026-11-29: "i did a lot of
   *  D4 new seb 1-10 and it's not showing up anymore?") */
  pooled?: boolean
}

/** One visit's amount and active hours on one side of a cell. */
export interface VisitSide {
  start: number
  amount: number
  hours: number
}

export interface VisitFloor {
  view: GuideView
  /** the player's "Time in zone", hours */
  minHours?: number
  /** the player's "Potential looted" */
  minDrops?: number
}

/**
 * A visit counts for Best and Typical when it passes the player's own "Time in zone" and, in Major
 * Potential, "Potential looted" picks, nothing stricter (owner, 2026-11-29: "why would best have a 20
 * min rule that contradicts the drop down selection"). Typical Gold and Potential take every visit of
 * active play, one that looted nothing as a rate of 0 (owner, 2026-12-06, the header).
 */
export function visitQualifies(s: Pick<VisitSide, 'amount' | 'hours'>, f: VisitFloor, mode: 'best' | 'typical' = 'best'): boolean {
  // "any" still means a minute of play: a rate over seconds is not a rate
  if (s.hours < Math.max(VISIT_MIN_HOURS, f.minHours ?? 0)) return false
  if (mode === 'typical' && f.view !== 'levels') return true
  if (s.amount <= 0) return false
  return f.view !== 'potential' || s.amount >= (f.minDrops ?? 0)
}

/** The q-quantile of ascending values, linearly interpolated (the spreadsheet's QUARTILE.INC). */
export function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return NaN
  const at = (sorted.length - 1) * q
  const lo = Math.floor(at)
  const a = sorted[lo] ?? 0
  const b = sorted[Math.min(sorted.length - 1, lo + 1)] ?? a
  return a + (b - a) * (at - lo)
}

/** Per rate, whether Typical keeps it: all of them under 4 or when Q1 = Q3, else those inside the 1.5 x IQR fences. */
export function iqrKeep(rates: readonly number[]): boolean[] {
  if (rates.length < TYPICAL_MIN_VISITS) return rates.map(() => true)
  const s = [...rates].sort((a, b) => a - b)
  const q1 = quantile(s, 0.25)
  const q3 = quantile(s, 0.75)
  // a fence of no width is no outlier rule: most visits share one rate (26 of 30 Lake Nerius visits
  // looted no Major Potential, 2026-12-06), and it would drop every visit that differs, so all stay
  if (q3 === q1) return rates.map(() => true)
  const fence = IQR_K * (q3 - q1)
  return rates.map((r) => r >= q1 - fence && r <= q3 + fence)
}

/** One side of a cell under Best or Typical, from its visits; null when none qualifies. */
export function chooseVisits(visits: readonly VisitSide[], mode: 'best' | 'typical', f: VisitFloor): GuideSide | null {
  const ok = visits.filter((v) => visitQualifies(v, f, mode))
  if (ok.length === 0) {
    // No single visit reaches the floor (a fast low level cut by "Group levels by 1" is minutes
    // long): the cell falls back to every visit pooled, so it never vanishes where Every visit
    // shows it (owner, 2026-11-29: "i did a lot of D4 new seb 1-10 and it's not showing up
    // anymore?"). The pooled number still has to pass the player's minimums (sidesOf).
    const all = visits.filter((v) => v.hours > 0)
    if (all.length === 0) return null
    return {
      amount: all.reduce((a, v) => a + v.amount, 0),
      hours: all.reduce((a, v) => a + v.hours, 0),
      note: { mode, start: null, used: all.length, dropped: 0, of: 0, pooled: true }
    }
  }
  if (mode === 'best') {
    // the fastest; a tie keeps the earlier visit
    const best = ok.reduce((a, v) => (v.amount / v.hours > a.amount / a.hours ? v : a))
    return { amount: best.amount, hours: best.hours, note: { mode, start: best.start, used: 1, dropped: 0, of: ok.length } }
  }
  const keep = iqrKeep(ok.map((v) => v.amount / v.hours))
  const kept = ok.filter((_v, i) => keep[i])
  return {
    amount: kept.reduce((a, v) => a + v.amount, 0),
    hours: kept.reduce((a, v) => a + v.hours, 0),
    note: { mode, start: null, used: kept.length, dropped: ok.length - kept.length, of: ok.length }
  }
}

/** A cell's visits, by visit start, each with its solo and group pieces. */
export type VisitPieces = Map<number, Record<GuideMode, VisitSide>>

export function addPiece(m: VisitPieces, mode: GuideMode, piece: VisitSide): void {
  const { start } = piece
  let v = m.get(start)
  if (!v) m.set(start, (v = { S: { start, amount: 0, hours: 0 }, G: { start, amount: 0, hours: 0 } }))
  v[mode].amount += piece.amount
  v[mode].hours += piece.hours
}

/** A cell's sides under Best or Typical; null where no visit qualifies. */
export type Chosen = Record<GuideMode, GuideSide | null>

export function chosenSides(m: VisitPieces | undefined, mode: 'best' | 'typical', f: VisitFloor): Chosen {
  const pick = (p: GuideMode): GuideSide | null => (m === undefined ? null : chooseVisits(sideVisits(m, p), mode, f))
  return { S: pick('S'), G: pick('G') }
}

/**
 * Every cell's visits, keyed `<zone>|<column>` as the guide keys cells; `colOf` is the column of a
 * row's level (the ding's range in Levels, the farm range in Gold and Major Potential).
 */
export function visitCells(v: GuideVisits, o: { view: GuideView; kept: boolean }, colOf: (level: number) => string): Map<string, VisitPieces> {
  const out = new Map<string, VisitPieces>()
  const at = (zone: string, level: number): VisitPieces => {
    const k = `${zone}|${colOf(level)}`
    let m = out.get(k)
    if (!m) out.set(k, (m = new Map<number, Record<GuideMode, VisitSide>>()))
    return m
  }
  if (o.view === 'levels') {
    for (const [zone, ding, mode, lv, hours, start] of v.levels) addPiece(at(zone, ding), mode, { start, amount: lv, hours })
    return out
  }
  // A DING DOES NOT MAKE A PIECE ON ITS OWN in Gold and Major Potential (owner, 2026-11-29:
  // "something in the calculation seems off, there is no way i did 4 in 0 mins"): a stay's piece at
  // one level shorter than FOLD_HOURS (the seconds after a ding with a Reward Chest) joins the next
  // piece of the same stay, or the one before at the stay's end; a joined piece goes to the column
  // where most of its time was. Moving a whole stay to one column instead emptied the columns of a
  // fast climb and left 0.0 behind (owner, 2026-11-29: "how is every visit showing better numbers
  // than best?").
  for (const st of farmStays(v.farm, o, colOf).flatMap(foldShort)) {
    const k = `${st.zone}|${mostCol(st.byCol)}`
    let m = out.get(k)
    if (!m) out.set(k, (m = new Map<number, Record<GuideMode, VisitSide>>()))
    addPiece(m, st.mode, { start: st.start, amount: st.amount, hours: st.hours })
  }
  return out
}

/** A stay's pieces joined so far, and their hours by column. */
interface Seg {
  zone: string
  mode: GuideMode
  start: number
  amount: number
  hours: number
  byCol: Map<string, number>
}

/** Each stay's pieces, one per level, in level order. */
function farmStays(farm: readonly FarmVisitRow[], o: { view: GuideView; kept: boolean }, colOf: (level: number) => string): Seg[][] {
  const stays = new Map<string, { lvl: number; seg: Seg }[]>()
  for (const [zone, lvl, mode, hours, coin, kept, motes, start] of farm) {
    const k = `${zone}|${mode}|${String(start)}`
    const amount = o.view === 'potential' ? motes : coin + (o.kept ? kept : 0)
    const list = stays.get(k) ?? []
    stays.set(k, [...list, { lvl, seg: { zone, mode, start, amount, hours, byCol: new Map([[colOf(lvl), hours]]) } }])
  }
  return [...stays.values()].map((l) => [...l].sort((x, y) => x.lvl - y.lvl).map((p) => p.seg))
}

function join(a: Seg, b: Seg): void {
  a.amount += b.amount
  a.hours += b.hours
  for (const [c, h] of b.byCol) a.byCol.set(c, (a.byCol.get(c) ?? 0) + h)
}

/** A stay's pieces with every one under FOLD_HOURS joined to the next (the last to the one before). */
export function foldShort(pieces: readonly Seg[]): Seg[] {
  const segs: Seg[] = []
  for (const p of pieces) {
    const last = segs[segs.length - 1]
    if (last !== undefined && last.hours < FOLD_HOURS) join(last, p)
    else segs.push({ ...p, byCol: new Map(p.byCol) })
  }
  const tail = segs[segs.length - 1]
  const prev = segs[segs.length - 2]
  if (tail !== undefined && prev !== undefined && tail.hours < FOLD_HOURS) {
    segs.pop()
    join(prev, tail)
  }
  return segs
}

/** The column with the most hours (the first on a tie). */
function mostCol(byCol: ReadonlyMap<string, number>): string {
  let col = ''
  let most = -1
  for (const [c, h] of byCol) {
    if (h > most) [col, most] = [c, h]
  }
  return col
}

/** Every visit: each side's visits pooled, null where the side has none. Built from the same pieces
 *  as Best and Typical, so Best is never below it. */
export function pooledSides(m: VisitPieces | undefined): Chosen {
  const pool = (p: GuideMode): GuideSide | null => {
    const vs = m === undefined ? [] : sideVisits(m, p)
    if (vs.length === 0) return null
    return { amount: vs.reduce((a, v) => a + v.amount, 0), hours: vs.reduce((a, v) => a + v.hours, 0) }
  }
  return { S: pool('S'), G: pool('G') }
}

/** One side's visits. Never solo and group together (owner, 2026-11-29: "solo and group need to be
 *  split"): a visit with both is two visits here, one per side. */
export function sideVisits(m: VisitPieces, mode: GuideMode): VisitSide[] {
  return [...m.values()].map((v) => v[mode]).filter((v) => v.hours > 0 || v.amount > 0)
}

/**
 * The fastest route's rows under Best or Typical: per zone, ding and side, that side's chosen visits
 * as one row (both sides under Either; the route takes the better). Under Every visit, or with no
 * visits (the Developer's route), the level rows unchanged. A level whose visits are all under the
 * player's "Time in zone" has no row and the route keeps the zone before it there.
 */
export function routeRows(
  levels: readonly LevelRow[],
  visits: readonly LevelVisitRow[] | undefined,
  o: { pick: GuidePick; mode: RateMode; minHours?: number }
): readonly LevelRow[] {
  const { pick, mode, minHours } = o
  if (mode === 'all' || visits === undefined) return levels
  const per = new Map<string, { zone: string; ding: number; m: VisitPieces }>()
  for (const [zone, ding, side, lv, h, start] of visits) {
    const k = `${zone}|${String(ding)}`
    let e = per.get(k)
    if (!e) per.set(k, (e = { zone, ding, m: new Map<number, Record<GuideMode, VisitSide>>() }))
    addPiece(e.m, side, { start, amount: lv, hours: h })
  }
  const rows: LevelRow[] = []
  const sides: readonly GuideMode[] = pick === 'A' ? ['S', 'G'] : [pick]
  for (const { zone, ding, m } of per.values()) {
    for (const side of sides) {
      const s = chooseVisits(sideVisits(m, side), mode, { view: 'levels', minHours })
      if (s) rows.push([zone, ding, side, s.amount, s.hours])
    }
  }
  return rows
}

/** The start of a "Since" window: local midnight `days` days before `now`; null for every day. */
export function sinceFrom(days: SinceDays, now: number): number | null {
  if (days === 0) return null
  const d = new Date(now)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - days).getTime()
}
