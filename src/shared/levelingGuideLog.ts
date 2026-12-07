// shared/levelingGuideLog.ts — the Leveling guide's rows from the player's own log (owner,
// 2026-11-28, Part B1; requirements/leveling-zones.md). Pure. Out come the SAME row shapes as the
// developer's route (levelingGuide.ts LevelRow / GoldRow / MoteRow), so buildGuide and routeBands
// run unchanged over either source.
//
// THE METHOD is the one behind the developer's route (agent/MEASURED.md, "XP per kill"):
//   * Active time: a gap of 10 minutes or less between two activity samples (XP lines and credited
//     kills), in one zone interval, with no logged-out stretch inside it, is added to that zone.
//     The developer's run also counted damage lines; the snapshot keeps none.
//   * Solo or group per XP sample: `expFlag` bit 2 (party experience) is Group. A gap takes the
//     mode of the latest XP sample at its end.
//   * A ding's one level is split across zone and mode by the XP percent earned there since the
//     previous ding; by kill count when some zone paid XP with no percent stated.
//   * Only a ding one above the previous (or a ding to 2 after a reincarnation) is a measured level;
//     a stretch over 6 hours is dropped as implausible.
//
// Solo or group for gold and motes: the mode at the moment (a gap's end, a coin line, a loot), the
// latest XP sample's, as above.
//
// KEPT LOOT is valued at what a merchant paid for it (the Leveling tab's oldest-first pairing of sales
// to loot), else at the best-vendor price of its instant sale (levelingGuideCoin.ts `keptValue`; owner,
// 2026-12-06). Merchant sales are never coin rows: they are the kept loot they paid for.
//
// LEVELS ARE THE DING (Part A's design law). Gold and motes are filed at the level the player WAS
// at: the previous ding's level while the next ding is one higher. A stretch that ends in a LOWER
// ding (a loadout swap or a reincarnation) is split at the reincarnation, or, from the cap, at the
// latest of the first stated percent, the last login and one level of stated percent back from the
// lower ding (levelingGuideSpans.ts `splitAt`: a swap prints nothing, and the cap can state a percent); any other such
// stretch is at no known level and left out. Never zoneHistory's stated-level series (the Befallen-at-44 report).
//
// BASE RATE: a climb's levels times its penalty's multiplier, with each XP sample inside an XP event
// divided by the event's boost. The penalty is reincarnationPenalty.ts's rule: 10% x the highest
// count among the race and classes the climb's reincarnation named (never the character's total),
// capped at x4, and only up to the level each was reincarnated from (a reincarnation made at 50 does
// not slow dings 51-55 after Rulers of Kunark). A climb the player leveled on another loadout takes
// the per-climb override of Part B2.
//
// VISITS (owner, 2026-11-29: "we need to see the "best""; levelingGuideRate.ts): every row is also
// kept visit by visit (`GuideData.visits`), a visit being one stay in one zone, a zone line to the
// next zone line or a logout (`visitStart`). A ding's level is split over visits by the same stated
// percents that split it over zones, so a zone's visits add up to its row. `window` ("Since") cuts
// the active time, coin and loot as well as the dings.

import type { ProgressionSnap } from './progressionTypes'
import type { AASpendEvent, LevelEvent, LootEvent } from './types'
import type { FarmVisitRow, GoldRow, GuideData, GuideMode, LevelRate, LevelRow, LevelVisitRow, MoteRow } from './levelingGuide'
import { coinBySecond, keptPrices, keptValue, type KeptPrices } from './levelingGuideCoin'
import { reincarnations } from './reincarnationClimbs'
import { climbRankAt, penaltyBook, reincarnationMultiplier, type PenaltyBook } from './reincarnationPenalty'
import { xpBoosts, type XpBoosts } from './levelingGuideXp'
import { lastAtOrBefore, levelLookup, levelSpans, type LevelSpan } from './levelingGuideSpans'
import { floorOf } from './progressionFloors'
import { isPotentialItem } from './currencyLedger'

/** A gap longer than this between two activity samples is not active time. */
export const ACTIVE_GAP_MS = 10 * 60_000
/** A level that took longer than this is dropped (a log hole, not a level). */
export const MAX_LEVEL_MS = 6 * 3_600_000
// the reincarnation penalty's rule: reincarnationPenalty.ts
export { REINCARNATION_MAX, REINCARNATION_STEP, reincarnationMultiplier } from './reincarnationPenalty'

// XP events: which lines are divided, and by how much, is levelingGuideXp.ts.
export { XP_EVENTS, xpEventFactor } from './levelingGuideXp'
export { instantSales, type KeptPrices } from './levelingGuideCoin'
// the level a player was at: levelingGuideSpans.ts
export { lastAtOrBefore, levelLookup, levelSpans, type LevelSpan }

export interface GuideLogInput {
  snap: ProgressionSnap
  /** LevelingSnap.levels: the ding lines, uncapped */
  dings: readonly LevelEvent[]
  /** LevelingSnap.aaSpends: the reincarnation lines are among them */
  spends: readonly AASpendEvent[]
  loot: readonly LootEvent[]
  rate: LevelRate
  /** rate 'next': base rates are divided by the next climb's multiplier at each ding's level
   *  (`nextClimbMultiplier`: none past the level its race and classes were reincarnated from) */
  nextClimb?: (level: number) => number
  /** per climb (`climbKey`), the reincarnations its penalty counts, where the player edited it */
  climbRanks?: Readonly<Record<string, number>>
  /** Only dings whose whole stretch lies inside this span are measured: a log read in pieces
   *  (scripts/community/dev-route.mts) must not count a ding at a piece's edge twice. Active time,
   *  coin and loot outside it are left out too (the Guide's "Since"). */
  window?: { from: number; to: number }
  /** What kept loot is worth (`keptPrices`); absent, worked out from `snap` and `loot`. A log read in
   *  pieces (dev-route.mts) passes the whole history's, so a loot sold in a later piece keeps its sale. */
  prices?: KeptPrices
}

/** A climb's key: the reincarnation that started it, or `pre` for the time before the first. */
export const PRE_CLIMB = 'pre'
export function climbKey(reincTs: number | null): string {
  return reincTs === null ? PRE_CLIMB : String(reincTs)
}

/** The climb a moment belongs to: the latest reincarnation before it. */
export function climbAt(reinc: readonly number[], t: number): string {
  const i = lastAtOrBefore(reinc, t - 1)
  return climbKey(i < 0 ? null : (reinc[i] ?? null))
}

export interface GuideLog {
  data: GuideData
  /** the XP column's coverage start, clipped to the window; null with no XP in scope */
  since: number | null
  /** dings measured into level rows */
  levelsMeasured: number
  /** dings where no experience line stated a percent: not enough data, no zone credited */
  levelsUnstated: number
  /** `(with a bonus)` lines outside every known XP event: left as recorded, flagged in the UI */
  unknownBonus: { lines: number; first: number | null }
  activeHours: number
}

const HOUR = 3_600_000


// ---- where, how and when ----------------------------------------------------------------------

/** Lookups over the snapshot: zone interval, solo or group, logged out. */
interface Where {
  zoneIdx: (t: number) => number
  zone: (t: number) => string | null
  mode: (t: number) => GuideMode
  offlineBetween: (a: number, b: number) => boolean
  /** the visit an instant in a zone stay belongs to: its first instant, the zone line or the login
   *  after the latest logout in that stay */
  visitStart: (t: number) => number
}

function whereOf(snap: ProgressionSnap): Where {
  const zoneIdx = (t: number): number => {
    const i = lastAtOrBefore(snap.zoneStart, t)
    if (i < 0) return -1
    const end = snap.zoneEnd[i] || Infinity
    return t < end ? i : -1
  }
  const mode = (t: number): GuideMode => {
    const i = Math.max(0, lastAtOrBefore(snap.expTs, t))
    return ((snap.expFlag[i] ?? 0) & 2) !== 0 ? 'G' : 'S'
  }
  const offlineBetween = (a: number, b: number): boolean => {
    const i = lastAtOrBefore(snap.offlineStart, b)
    return i >= 0 && snap.offlineEnd[i] > a
  }
  return {
    zoneIdx,
    zone: (t) => {
      const i = zoneIdx(t)
      return i < 0 ? null : (snap.zoneName[i] ?? null)
    },
    mode,
    offlineBetween,
    visitStart: (t) => {
      const zs = snap.zoneStart[zoneIdx(t)] ?? -Infinity
      const k = lastAtOrBefore(snap.offlineEnd, t)
      return k >= 0 ? Math.max(zs, snap.offlineEnd[k] ?? zs) : zs
    }
  }
}

/** One counted gap of active time, ending at `ts`. */
interface Gap {
  ts: number
  ms: number
  zone: string
  mode: GuideMode
  /** `Where.visitStart` */
  visit: number
}

/** An XP line was earned where the player stood when a kill they saw (theirs, a bound pet's, or a
 *  `slain by` line of somebody else's) landed in the same zone stay within this of it. */
export const OWN_XP_WINDOW_MS = 30_000

/**
 * Which XP lines the player earned where they stood. PARTY XP ARRIVES ACROSS ZONES (owner's log,
 * 2026-11-21: 71 no-percent party lines in two minutes while the player banked in the New Sebilis
 * hub and killed nothing, the group fighting elsewhere), so the zone the player is in says nothing
 * about where a line was earned. Only kills in the player's own zone place XP there: a line with
 * a kill in the same zone stay within `OWN_XP_WINDOW_MS` counts for that zone. The player's credited
 * kills, and the witnessed `slain by` lines too: in a group the killing blow is often a group-mate's
 * (owner's ding 46 to 47: a fifth of Hate's stated percent came with no blow of the player's), and
 * a group fighting in another zone prints no slain line here. The rest was earned elsewhere: it is
 * in the ding's stated total but credited to no zone, and adds no active time.
 */
export function ownXp(snap: ProgressionSnap): boolean[] {
  const w = whereOf(snap)
  const nearIn = (col: readonly number[], ts: number, zi: number): boolean => {
    const k = lastAtOrBefore(col, ts)
    return [k, k + 1].some((j) => j >= 0 && j < col.length && Math.abs((col[j] ?? 0) - ts) <= OWN_XP_WINDOW_MS && w.zoneIdx(col[j] ?? 0) === zi)
  }
  return snap.expTs.map((ts) => {
    const zi = w.zoneIdx(ts)
    return zi >= 0 && (nearIn(snap.killTs, ts, zi) || nearIn(snap.witnessTs, ts, zi))
  })
}

/** The player's own activity in time order: credited kills, and the XP lines that are their own. */
function activityTimes(snap: ProgressionSnap, own: readonly boolean[]): number[] {
  const out: number[] = []
  let i = 0
  let j = 0
  while (i < snap.expTs.length || j < snap.killTs.length) {
    const a = snap.expTs[i] ?? Infinity
    const b = snap.killTs[j] ?? Infinity
    if (a <= b) {
      if (own[i]) out.push(a)
      i++
    } else {
      out.push(b)
      j++
    }
  }
  return out
}

/** Every gap of active time, in time order: both ends the player's own activity in one zone stay. */
export function activeGaps(snap: ProgressionSnap, own: readonly boolean[] = ownXp(snap)): Gap[] {
  const w = whereOf(snap)
  const ts = activityTimes(snap, own)
  const out: Gap[] = []
  for (let k = 1; k < ts.length; k++) {
    const a = ts[k - 1]
    const b = ts[k]
    const ms = b - a
    if (ms <= 0 || ms > ACTIVE_GAP_MS || w.offlineBetween(a, b)) continue
    const zi = w.zoneIdx(b)
    if (zi < 0 || zi !== w.zoneIdx(a)) continue
    out.push({ ts: b, ms, zone: snap.zoneName[zi] ?? '', mode: w.mode(b), visit: w.visitStart(b) })
  }
  return out
}

// ---- levels ----------------------------------------------------------------------------------

/** What one zone and mode gathered between two dings. */
interface Share {
  pct: number
  /** the percent with event boosts divided out */
  pctBase: number
  n: number
  ms: number
}

type Key = string
const keyOf = (zone: string, mode: GuideMode): Key => `${mode}|${zone}`
const unkey = (k: Key): [string, GuideMode] => [k.slice(2), k[0] as GuideMode]

function shareOf(m: Map<Key, Share>, k: Key): Share {
  let s = m.get(k)
  if (!s) m.set(k, (s = { pct: 0, pctBase: 0, n: 0, ms: 0 }))
  return s
}

/** The measured stretches: [start, ding] for each ding one above the previous, or a ding to 2. */
function measuredDings(dings: readonly LevelEvent[], reinc: readonly number[]): { t0: number; ding: LevelEvent }[] {
  const d = [...dings].sort((a, b) => a.ts - b.ts)
  const out: { t0: number; ding: LevelEvent }[] = []
  for (let i = 0; i < d.length; i++) {
    const prev = d[i - 1]
    const r = [...reinc].reverse().find((t) => t < d[i].ts && (prev === undefined || t > prev.ts))
    if (r !== undefined) {
      if (d[i].level === 2) out.push({ t0: r, ding: d[i] })
    } else if (prev && d[i].level === prev.level + 1) out.push({ t0: prev.ts, ding: d[i] })
    else if (!prev && d[i].level === 2) out.push({ t0: -Infinity, ding: d[i] })
  }
  return out
}

interface Timed {
  gaps: readonly Gap[]
  /** the gaps' end times, for the binary search */
  gapTs: readonly number[]
  /** the XP event boost to divide out of each line */
  boost: XpBoosts
  /** per XP line, earned where the player stood (`ownXp`) */
  own: readonly boolean[]
}

/** A visit's key: `<visit start>#<mode>|<zone>`; `byVisit` shares are split per visit. */
const visitKey = (visit: number, k: Key): Key => `${String(visit)}#${k}`
const unvisit = (k: Key): [number, Key] => {
  const i = k.indexOf('#')
  return [Number(k.slice(0, i)), k.slice(i + 1)]
}

function gatherShares(o: { snap: ProgressionSnap; w: Where; timed: Timed; t0: number; t1: number; byVisit?: boolean }): Map<Key, Share> {
  const { snap, w, t0, t1 } = o
  const { gaps, gapTs } = o.timed
  const m = new Map<Key, Share>()
  const by = (k: Key, visit: number): Key => (o.byVisit === true ? visitKey(visit, k) : k)
  for (let i = lastAtOrBefore(snap.expTs, t0) + 1; i < snap.expTs.length && snap.expTs[i] <= t1; i++) {
    const ts = snap.expTs[i]
    const zone = w.zone(ts)
    if (zone === null) continue
    // Earned elsewhere: part of the level, credited to no zone (`ELSEWHERE`, skipped by levelRows).
    const s = shareOf(m, o.timed.own[i] ? by(keyOf(zone, (snap.expFlag[i] & 2) !== 0 ? 'G' : 'S'), w.visitStart(ts)) : ELSEWHERE)
    s.n++
    const pct = snap.expPct[i] >= 0 ? snap.expPct[i] : 0
    s.pct += pct
    s.pctBase += pct / o.timed.boost.factor(ts, snap.expFlag[i])
  }
  for (let i = lastAtOrBefore(gapTs, t0) + 1; i < gaps.length && gaps[i].ts <= t1; i++) {
    shareOf(m, by(keyOf(gaps[i].zone, gaps[i].mode), gaps[i].visit)).ms += gaps[i].ms
  }
  return m
}

type Part = [Key, number, number, number]

/**
 * One ding's level split over zone and mode: [key, levels as recorded, levels at base event rate,
 * ms]; `null` when no line in the ding stated a percent (not enough data: no zone gets a guess).
 *
 * ONLY STATED PERCENTS SPLIT A LEVEL (owner ruling, 2026-11-28: "nah if it doesn't show, it's so
 * small it doesn't even matter basically :)"). A line that prints no percent counts as zero, the
 * Dungeon Crawl reward line included: share = the key's stated % / the ding's stated %. The old
 * line-count fallback gave the New Sebilis hub 0.30 of the owner's ding 46 to 47 for 45 no-percent
 * party lines (Hate 41.41% and Old Paineel 22.98% stated) and made it the 45-50 winner. Stated
 * percents earned elsewhere (`ELSEWHERE`) stay in the denominator and are dropped by levelRows.
 */
function splitLevel(m: Map<Key, Share>): Part[] | null {
  const all = [...m.values()]
  const stated = all.reduce((a, s) => a + s.pct, 0)
  if (stated <= 0) return null
  const ms = all.reduce((a, s) => a + s.ms, 0)
  if (ms === 0 || ms > MAX_LEVEL_MS) return []
  const out: Part[] = []
  for (const [k, s] of m) {
    if (s.pct <= 0) continue
    const share = s.pct / stated
    out.push([k, share, (share * s.pctBase) / s.pct, s.ms])
  }
  return out
}

/** The share of a level earned away from the player's own kills: in the split, never a row. */
const ELSEWHERE: Key = 'E|'


type LevelAcc = Map<string, [string, number, GuideMode, number, number, number]>

/** One ding's parts added to rows keyed by part and ding: [zone, ding, mode, levels, hours, visit]
 *  (visit NaN for a zone's row; `byVisit` parts carry it in their key). */
function addParts(acc: LevelAcc, parts: readonly Part[], ding: number, level: (raw: number, evBase: number) => number): void {
  for (const [vk, raw, evBase, ms] of parts) {
    if (vk === ELSEWHERE) continue
    const [visit, k] = vk.includes('#') ? unvisit(vk) : [NaN, vk]
    const [zone, mode] = unkey(k)
    const rk = `${vk}|${String(ding)}`
    const row = acc.get(rk) ?? [zone, ding, mode, 0, 0, visit]
    row[3] += level(raw, evBase)
    row[4] += ms / HOUR
    acc.set(rk, row)
  }
}

function levelRows(
  input: GuideLogInput,
  w: Where,
  timed: Timed,
  climbs: { reinc: readonly number[]; book: PenaltyBook }
): { rows: LevelRow[]; visits: LevelVisitRow[]; measured: number; unstated: number } {
  const { reinc } = climbs
  let unstated = 0
  const acc: LevelAcc = new Map()
  const byVisit: LevelAcc = new Map()
  let measured = 0
  const win = input.window
  const inWindow = (t0: number, t1: number): boolean =>
    win === undefined || (t1 >= win.from && t1 <= win.to && t0 >= win.from)
  for (const { t0, ding } of measuredDings(input.dings, reinc)) {
    if (!inWindow(t0, ding.ts)) continue
    const split = splitLevel(gatherShares({ snap: input.snap, w, timed, t0, t1: ding.ts }))
    if (split === null) unstated++
    // A level earned wholly elsewhere, or with no stated percent, ranks no zone (none is invented).
    const parts = (split ?? []).filter((p) => p[0] !== ELSEWHERE)
    if (parts.length === 0) continue
    measured++
    // the climb's penalty at this ding's level: none past the level its loadout was reincarnated from
    const rank = climbRankAt(climbs.book, lastAtOrBefore(reinc, ding.ts - 1), ding.level, input.climbRanks?.[climbAt(reinc, ding.ts)])
    const factor = reincarnationMultiplier(rank) / (input.rate === 'next' ? (input.nextClimb?.(ding.level) ?? 1) : 1)
    const level = (raw: number, evBase: number): number => (input.rate === 'raw' ? raw : evBase * factor)
    addParts(acc, parts, ding.level, level)
    // the same level split over visits: the same stated percents, keyed by visit too
    addParts(byVisit, splitLevel(gatherShares({ snap: input.snap, w, timed, t0, t1: ding.ts, byVisit: true })) ?? [], ding.level, level)
  }
  const rows = [...acc.values()].map(([zone, d, mode, lv, h]): LevelRow => [zone, d, mode, lv, h])
  return { rows, visits: [...byVisit.values()], measured, unstated }
}

// ---- gold and motes --------------------------------------------------------------------------

/** Major Potential is what the guide counts; a Fragment or Mote of any tier is `isPotentialItem` (currencyLedger.ts). */
const MAJOR_POTENTIAL = 'Major Potential'

/** Loot the player kept (bags, hoard, depot): not auto-sold, destroyed, combined or a currency, not
 *  from a Reward Chest, not a Fragment or Mote. */
function keptLoot(ev: LootEvent): boolean {
  if (ev.disposition !== undefined && ev.disposition !== 'hoard' && ev.disposition !== 'depot') return false
  return ev.source !== 'Reward Chest' && !isPotentialItem(ev.item)
}

type GoldCells = [string, number, GuideMode, number, number, number]
type VisitCells = [string, number, GuideMode, number, number, number, number, number]

/** Gold rows keyed by mode, level and zone; `at` files a moment where the player was. Each row is
 *  kept again per visit (`visits`: hours, coin, kept and Major Potential). */
class GoldBook {
  readonly rows = new Map<string, GoldCells>()
  readonly visits = new Map<string, VisitCells>()
  constructor(
    readonly w: Where,
    readonly levelAt: (t: number) => number | null
  ) {}
  cell(zone: string, level: number, mode: GuideMode): GoldCells {
    const k = `${mode}|${String(level)}|${zone}`
    let row = this.rows.get(k)
    if (!row) this.rows.set(k, (row = [zone, level, mode, 0, 0, 0]))
    return row
  }
  visit(zone: string, level: number, mode: GuideMode, start: number): VisitCells {
    const k = `${String(start)}|${mode}|${String(level)}|${zone}`
    let row = this.visits.get(k)
    if (!row) this.visits.set(k, (row = [zone, level, mode, 0, 0, 0, 0, start]))
    return row
  }
  /** the pooled row and the visit's row of a moment, or null at no known zone or level */
  at(ts: number): [GoldCells, VisitCells] | null {
    const zone = this.w.zone(ts)
    const level = this.levelAt(ts)
    if (zone === null || level === null) return null
    const mode = this.w.mode(ts)
    return [this.cell(zone, level, mode), this.visit(zone, level, mode, this.w.visitStart(ts))]
  }
}

/**
 * A Major Potential loot, a stack by its count, filed at its zone, level and SOLO OR GROUP by Gold's
 * rule (`GoldBook.at`): the mode of the latest experience line at the loot (party XP is Group), so
 * the Potential view's Solo / Group switch splits motes as Gold splits coin (owner, 2026-11-29).
 */
function addMote(motes: Map<string, MoteRow>, book: GoldBook, ev: LootEvent): void {
  const zone = book.w.zone(ev.ts)
  const level = book.levelAt(ev.ts)
  if (zone === null || level === null) return
  const mode = book.w.mode(ev.ts)
  const k = `${mode}|${String(level)}|${zone}`
  const m = motes.get(k)
  motes.set(k, [zone, level, (m?.[2] ?? 0) + (ev.count ?? 1), mode])
  book.visit(zone, level, mode, book.w.visitStart(ev.ts))[6] += ev.count ?? 1
}

/** Kept loot at what a merchant paid for it, else at what a best-standing vendor pays for its instant
 *  sale (`keptValue`); an item neither sold nor ever auto-sold is left out. */
function addKept(book: GoldBook, prices: KeptPrices, ev: LootEvent): void {
  const value = keptValue(prices, ev)
  const rows = value === null ? null : book.at(ev.ts)
  if (!rows || value === null) return
  for (const row of rows) row[5] += value / 1000
}

/** Windowed journeys count elapsed time at each known level, not the level at a gap's end.
 * Half-open overlaps leave a gap ending exactly on a ding entirely at the preceding level. */
function addWindowHours(book: GoldBook, gaps: readonly Gap[], spans: readonly LevelSpan[]): void {
  const starts = spans.map((s) => s.t0)
  for (const g of gaps) {
    const from = g.ts - g.ms
    for (let i = Math.max(0, lastAtOrBefore(starts, from)); i < spans.length && spans[i].t0 < g.ts; i++) {
      const s = spans[i]
      const ms = Math.min(g.ts, s.t1) - Math.max(from, s.t0)
      if (ms <= 0) continue
      book.cell(g.zone, s.level, g.mode)[3] += ms / HOUR
      book.visit(g.zone, s.level, g.mode, g.visit)[3] += ms / HOUR
    }
  }
}

function farmRows(
  input: GuideLogInput,
  w: Where,
  gaps: readonly Gap[],
  spans: readonly LevelSpan[]
): { gold: GoldRow[]; motes: MoteRow[]; visits: FarmVisitRow[] } {
  const { snap } = input
  const win = input.window
  const inWin = (t: number): boolean => win === undefined || (t >= win.from && t <= win.to)
  // "Since": loot outside the window is left out; prices still come from every instant sale
  const loot = input.loot.filter((ev) => inWin(ev.ts))
  const book = new GoldBook(w, levelLookup(spans))
  if (win !== undefined) addWindowHours(book, gaps, spans)
  else {
    for (const g of gaps) {
      const level = book.levelAt(g.ts)
      if (level === null || w.zone(g.ts) === null) continue
      book.cell(g.zone, level, g.mode)[3] += g.ms / HOUR
      book.visit(g.zone, level, g.mode, g.visit)[3] += g.ms / HOUR
    }
  }
  for (const [ts, copper] of coinBySecond(snap)) {
    const rows = inWin(ts) ? book.at(ts) : null
    if (rows) for (const row of rows) row[4] += copper.reduce((a, c) => a + c, 0) / 1000
  }
  // prices come from every sale on record, the window's or not
  const prices = input.prices ?? keptPrices(snap, input.loot)
  const motes = new Map<string, MoteRow>()
  for (const ev of loot) {
    if (ev.item.includes(MAJOR_POTENTIAL)) addMote(motes, book, ev)
    else if (keptLoot(ev)) addKept(book, prices, ev)
  }
  return { gold: [...book.rows.values()], motes: [...motes.values()], visits: [...book.visits.values()] }
}

// ---- the whole --------------------------------------------------------------------------------

/** The player's rows in the developer route's shapes, plus what the log covers. */
export function guideFromLog(input: GuideLogInput): GuideLog {
  const { snap } = input
  const found = reincarnations(input.dings, input.spends).sort((a, b) => a.ts - b.ts)
  const reinc = found.map((r) => r.ts)
  const w = whereOf(snap)
  const own = ownXp(snap)
  const win = input.window
  // "Since": active time outside the window is left out (a log piece's window holds all of its own)
  const gaps = activeGaps(snap, own).flatMap((g) => {
    if (win === undefined) return [g]
    const ts = Math.min(g.ts, win.to)
    const ms = ts - Math.max(g.ts - g.ms, win.from)
    return ms > 0 ? [{ ...g, ts, ms, mode: w.mode(ts) }] : []
  })
  const boost = xpBoosts(snap)
  const lv = levelRows(input, w, { gaps, gapTs: gaps.map((g) => g.ts), boost, own }, { reinc, book: penaltyBook(found) })
  const { gold, motes, visits } = farmRows(input, w, gaps, levelSpans(input.dings, reinc, snap))
  const from = Math.max(floorOf(snap, 'exp'), win?.from ?? -Infinity)
  const start = lastAtOrBefore(snap.expTs, from - 1) + 1
  const end = lastAtOrBefore(snap.expTs, win?.to ?? Infinity) + 1
  const first = start < end ? snap.expTs[start] : undefined
  // Keep the full snapshot's event-marker evidence for rate normalization, but scope warnings.
  const scopedBoost = win === undefined ? boost : xpBoosts({
    expTs: snap.expTs.slice(start, end), expFlag: snap.expFlag.slice(start, end)
  })
  const { rows: levels, measured, unstated } = lv
  return {
    data: { levels, gold, motes, dc: [], visits: { levels: lv.visits, farm: visits } },
    since: (win === undefined || first !== undefined) && snap.expTs[0] !== undefined ? Math.max(snap.expTs[0], from) : null,
    levelsMeasured: measured,
    levelsUnstated: unstated,
    activeHours: gaps.reduce((a, g) => a + g.ms, 0) / HOUR,
    unknownBonus: { lines: scopedBoost.unknown, first: scopedBoost.unknownFirst }
  }
}

/** The log has something to rank: a measured level or some active time. */
export function guideLogHasData(log: GuideLog): boolean {
  return log.data.levels.length > 0 || log.data.gold.some((g) => g[3] > 0)
}
