// shared/levelingGuide.ts — the Leveling guide's pure logic (owner, 2026-11-28;
// docs/community/requirements/leveling-zones.md). Rate rows in, ranked cells and a route out; the
// Dungeon Crawl token is levelingGuideToken.ts. It imports the cap, which FOLLOWS THE DATE (owner,
// 2026-11-29: "sure we can follow the date"): 50, then 55 from Rulers of Kunark, read at each call;
// and the Best visit / Typical choice (levelingGuideRate.ts, owner 2026-11-29: "we need to see the
// "best"").
//
// LEVELS ARE LABELED BY THE DING. A levels row carries the level dinged; a gold or motes row the
// level the player WAS at (ding = level + 1). A range "a-b" holds the dings a+1..b; the cap's own
// number ("50", "55" from Kunark) is time spent at the cap. Never zoneHistory's stated-level
// series: it files a climb restarted at 11 under its loadout's highest level (the "Befallen at 44"
// report, 2026-11-28).
//
// Every kind of content ranks together (D0 to D4, Dungeon Crawl): the point is the fastest option
// (owner, 2026-11-28).

import { levelCapNow } from './eraScope'
import { chosenSides, pooledSides, RATE_MODES, SINCE_CHOICES, visitCells, type Chosen, type GuideVisits, type RateMode, type SinceDays, type VisitNote } from './levelingGuideRate'
// visit rows (My log): levelingGuideRate.ts
export type { FarmVisitRow, GuideVisits, LevelVisitRow } from './levelingGuideRate'
import { bandRate, betterOf, eitherSide, perLevel, ROUTE_MIN_HOURS, ROUTE_MIN_LEVELS, type PerLevel } from './levelingGuideEither'

// the route's minimums and Either's side rule live in levelingGuideEither.ts
export { betterOf, ROUTE_MIN_HOURS, ROUTE_MIN_LEVELS }

export type GuideMode = 'S' | 'G'
/** Solo, group, or both summed. */
export type GuidePick = 'A' | GuideMode
export type GuideView = 'levels' | 'gold' | 'potential'
export type GroupBy = 1 | 2 | 3 | 5 | 10

export const GUIDE_VIEWS: readonly GuideView[] = ['levels', 'gold', 'potential']
export const GUIDE_PICKS: readonly GuidePick[] = ['S', 'G', 'A']
export const GROUP_BYS: readonly GroupBy[] = [1, 2, 3, 5, 10]

/** The level cap the ranges stop at, today's (`eraScope.levelCapNow`); was `LEVEL_CAP = 50`. */
export const guideLevelCap = (): number => levelCapNow()
/** The column for time at the cap (gold and Major Potential: no dings there), "50" then "55". */
export const atCapColumn = (): string => String(levelCapNow())

/** [zone, ding level, S|G, levels gained, active hours] */
export type LevelRow = readonly [string, number, GuideMode, number, number]
/** [zone, level the player was at, S|G, active hours, pp coin + auto-sold, pp kept loot at its merchant sale, else best vendor] */
export type GoldRow = readonly [string, number, GuideMode, number, number, number]
/**
 * [zone, level the player was at, Major Potential looted, S|G]: the mode the player was in when it
 * was looted, by Gold's rule (levelingGuideLog `whereOf().mode`). A row without the mode (the
 * Developer's route before 2026-11-29) has no split: it counts in All only, never in Solo or Group.
 */
export type MoteRow = readonly [string, number, number, GuideMode?]
/** [zone, Dungeon Crawl runs, average minutes per run] */
export type CrawlRow = readonly [string, number, number]
export interface GuideData {
  levels: readonly LevelRow[]
  gold: readonly GoldRow[]
  motes: readonly MoteRow[]
  dc: readonly CrawlRow[]
  /** absent on the Developer's route (final rates only): Best and Typical fall back to All */
  visits?: GuideVisits
}

// ---- reading the bundled data -------------------------------------------------------------------

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isMode = (v: unknown): boolean => v === 'S' || v === 'G'
const isZone = (v: unknown): boolean => typeof v === 'string' && v !== ''

function rowsOf<T>(raw: unknown, ok: (r: readonly unknown[]) => boolean): T[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((r: unknown): r is T => Array.isArray(r) && ok(r as unknown[]))
}

/** The four row lists of a guide file; a malformed row is dropped, a missing list is empty. */
export function parseGuideData(raw: unknown): GuideData {
  const o = (raw !== null && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    levels: rowsOf<LevelRow>(o.levels, (r) => isZone(r[0]) && isNum(r[1]) && isMode(r[2]) && isNum(r[3]) && isNum(r[4])),
    gold: rowsOf<GoldRow>(
      o.gold,
      (r) => isZone(r[0]) && isNum(r[1]) && isMode(r[2]) && isNum(r[3]) && isNum(r[4]) && isNum(r[5])
    ),
    // with or without the S|G split (owner, 2026-11-29: "toggle for solo/group"); no split is All only
    motes: rowsOf<MoteRow>(o.motes, (r) => isZone(r[0]) && isNum(r[1]) && isNum(r[2]) && (r.length === 3 || isMode(r[3]))),
    dc: rowsOf<CrawlRow>(o.dc, (r) => isZone(r[0]) && isNum(r[1]) && isNum(r[2]))
  }
}

// ---- zone names -----------------------------------------------------------------------------------

/** The game's printed names: "Befallen 4 (Refined)" is difficulty 4; no suffix is D0. */
const TIER_SUFFIX = / (\d) \((?:Refined|Fused|Adaptive|Awakened)\)$/
/** "The Plane of Hate - Group", "The Plane of Fear - Solo 4 (Refined)": a Dungeon Crawl. */
const CRAWL_NAME = / - (?:Solo|Group)\b/

export type ZoneKind = 'D0' | 'D1' | 'D2' | 'D3' | 'D4' | 'DC'

export function zoneKind(zone: string): ZoneKind {
  if (CRAWL_NAME.test(zone)) return 'DC'
  const m = TIER_SUFFIX.exec(zone)
  return m ? (`D${m[1] ?? '0'}` as ZoneKind) : 'D0'
}

/** The zone without its " N (Word)" difficulty suffix. */
export function baseZoneName(zone: string): string {
  return zone.replace(TIER_SUFFIX, '')
}

// ---- level ranges ---------------------------------------------------------------------------------

/** The range a ding falls in: "a-b" holds dings a+1..b. By 3 the last range is "48-50" at cap 50. */
export function rangeOf(ding: number, by: GroupBy): string {
  const top = Math.ceil(ding / by) * by
  return `${String(Math.max(1, top - by))}-${String(Math.min(guideLevelCap(), top))}`
}

/** The column of a gold or motes row, whose level is the one the player was at. */
export function farmRange(level: number, by: GroupBy): string {
  return level >= guideLevelCap() ? atCapColumn() : rangeOf(level + 1, by)
}

export function levelRanges(by: GroupBy): string[] {
  const out: string[] = []
  const cap = guideLevelCap()
  for (let ding = 2; ding <= cap; ding++) {
    const r = rangeOf(ding, by)
    if (out[out.length - 1] !== r) out.push(r)
  }
  return out
}

export function guideColumns(view: GuideView, by: GroupBy): string[] {
  return view === 'levels' ? levelRanges(by) : [...levelRanges(by), atCapColumn()]
}

// ---- the table ------------------------------------------------------------------------------------

/** A zone needs this much time in a cell to rank (default of the player's "Time in zone: 5+ min"). */
export const MIN_HOURS = 5 / 60
/** ...and, in Levels, this many levels gained there (default of "Levels gained: 0.5+"). */
export const MIN_LEVELS = 0.5
/** "any" time still needs this much (18 s): a rate over no time is not a rate. */
export const ANY_HOURS = 0.005
/** The player's choices (owner, 2026-11-28: "no fixed 15-minute floor: some zones take less"). */
export const MIN_MINUTES_CHOICES: readonly number[] = [0, 5, 10, 15]
export const MIN_LEVELS_CHOICES: readonly number[] = [0, 0.5, 1, 2, 3]
/**
 * ...and, in Major Potential, this many looted there (default of "Potential looted: 3+"). Without
 * it 2 motes in 8 minutes (15.2/hr, "The Permafrost Caverns - Group" at level 50) took a range
 * (owner, 2026-11-29). "any" still needs one. Gold has no such floor.
 */
export const MIN_DROPS = 3
export const MIN_DROPS_CHOICES: readonly number[] = [0, 3, 5, 10]

export interface GuideSide {
  amount: number
  hours: number
  /** Best visit or Typical: what the number rests on */
  note?: VisitNote
}

/** Some Major Potential row has no solo/group split (`MoteRow`): Solo and Group show nothing for it. */
export function hasUnsplitMotes(data: GuideData): boolean {
  return data.motes.some((r) => r[3] === undefined)
}

export interface GuideCell {
  zone: string
  col: string
  solo: GuideSide
  group: GuideSide
  /** Major Potential looted (Potential view), solo, group and unsplit together; `solo` and `group`
   *  carry the split motes as their amount */
  motes: number
  /** Major Potential looted with no solo/group split (`MoteRow`): in All only */
  unsplit: number
  /** under the solo/group pick */
  amount: number
  hours: number
  rate: number
  ranked: boolean
  soloRate: number | null
  groupRate: number | null
  /** Either (pick 'A'): the side the cell shows, its better one, never solo and group pooled; null
   *  under Solo or Group, and for Major Potential with no split (`unsplit`) */
  side: GuideMode | null
  /** Best visit or Typical: the picked side's visit, or the visits averaged */
  note: VisitNote | null
}

export interface GuideOptions {
  view: GuideView
  pick: GuidePick
  by: GroupBy
  /** Gold counts kept loot at its merchant sale, else a best-faction vendor's price */
  kept: boolean
  /** a cell's minimum active hours to rank; default MIN_HOURS */
  minHours?: number
  /** Levels: a cell's minimum levels gained to rank; default MIN_LEVELS */
  minLevels?: number
  /** Major Potential: a cell's minimum looted to rank; default MIN_DROPS */
  minDrops?: number
  /** keep only each range's fastest zone: the path alone (owner, 2026-11-28: "hide not as good ...
   *  so i can focus on the leveling path only") */
  bestOnly?: boolean
  /** also mark each range's 2nd and 3rd best, kept by Best only too (owner, 2026-11-29: "if I don't
   *  want to go to new seb it shows me the 2nd and 3rd runner up") */
  alternates?: boolean
  /** which number a cell shows (levelingGuideRate.ts); default 'all', the pooled average. Best and
   *  Typical need `GuideData.visits`; without them a cell shows All. */
  rateMode?: RateMode
}

/** Places marked per range: the best, then the 2nd and 3rd when `alternates` is on. */
export const PODIUM = 3

export interface GuideTable {
  columns: string[]
  /** every zone and column the data holds */
  cells: GuideCell[]
  /** the cells that rank under the options */
  shown: GuideCell[]
  best: Map<string, GuideCell>
  /** each range's ranked cells, best first, at most PODIUM (the best alone when alternates are off) */
  podium: Map<string, GuideCell[]>
  /** zones with a ranked cell, by their first column, then name */
  zones: string[]
  /** zones that win at least one column */
  winners: Set<string>
  /** only the winners are shown (`GuideOptions.bestOnly`) */
  bestOnly: boolean
}

/**
 * Each column's top `n` ranked cells by rate, best first: the star's rule, so place 1 is the
 * winner. Ties keep the cells' order (a stable sort; the star always kept the first seen).
 */
export function topByColumn(ranked: readonly GuideCell[], n: number): Map<string, GuideCell[]> {
  const out = new Map<string, GuideCell[]>()
  for (const c of [...ranked].sort((a, b) => b.rate - a.rate)) {
    const list = out.get(c.col) ?? []
    if (list.length < n) out.set(c.col, [...list, c])
  }
  return out
}

/** A cell's place in its range (1 the best, 2, 3), or null. */
export function placeOf(table: GuideTable, c: GuideCell): number | null {
  const i = table.podium.get(c.col)?.indexOf(c) ?? -1
  return i < 0 ? null : i + 1
}

const side = (): GuideSide => ({ amount: 0, hours: 0 })

type Acc = Pick<GuideCell, 'zone' | 'col' | 'solo' | 'group' | 'motes' | 'unsplit'>

function accumulate(data: GuideData, o: GuideOptions): Map<string, Acc> {
  const m = new Map<string, Acc>()
  const at = (zone: string, col: string): Acc => {
    const k = `${zone}|${col}`
    let e = m.get(k)
    if (!e) m.set(k, (e = { zone, col, solo: side(), group: side(), motes: 0, unsplit: 0 }))
    return e
  }
  const add = (e: Acc, mode: GuideMode, amount: number, hours: number): void => {
    const s = mode === 'S' ? e.solo : e.group
    s.amount += amount
    s.hours += hours
  }
  if (o.view === 'levels') {
    for (const [zone, ding, mode, lv, h] of data.levels) add(at(zone, rangeOf(ding, o.by)), mode, lv, h)
    return m
  }
  const potential = o.view === 'potential'
  // Potential: the gold rows' hours, each mode's own (the amount is the motes, below)
  for (const [zone, lvl, mode, h, coin, kept] of data.gold) {
    add(at(zone, farmRange(lvl, o.by)), mode, potential ? 0 : coin + (o.kept ? kept : 0), h)
  }
  if (potential) {
    for (const [zone, lvl, n, mode] of data.motes) {
      const e = m.get(`${zone}|${farmRange(lvl, o.by)}`)
      if (!e) continue
      e.motes += n
      if (mode === undefined) e.unsplit += n
      else add(e, mode, n, 0)
    }
  }
  return m
}

function passes(s: GuideSide, o: GuideOptions): boolean {
  const floor = o.view === 'levels' ? (o.minLevels ?? MIN_LEVELS) : o.view === 'potential' ? (o.minDrops ?? MIN_DROPS) : 0
  return s.hours >= Math.max(ANY_HOURS, o.minHours ?? MIN_HOURS) && s.amount > 0 && s.amount >= floor
}

/**
 * One cell under the pick. SOLO AND GROUP ARE NEVER POOLED (owner, 2026-11-29: "solo and group need
 * to be split that's not fair because if i suck, and i'm in a group with 4 bards doing DDD at 3k
 * dps... and i'm doing 300dps that's not valid"): each side is its own amount over its own hours and
 * passes the minimums on its own; Either (pick 'A') shows the better side that ranks, named by
 * `side`. Major Potential follows the switch as Levels and Gold do (owner, 2026-11-29: "they should
 * have the same feeling, toggle for solo/group"). The one pooled number left is Major Potential with
 * no split (the Developer's route before its regeneration): under Either, all its motes over all
 * hours, no side.
 */
function toCell(e: Acc, o: GuideOptions, chosen?: Chosen): GuideCell {
  const { solo, group, soloRate, groupRate } = sidesOf(e, o, chosen)
  const base = { ...e, solo: solo ?? e.solo, group: group ?? e.group, soloRate, groupRate }
  const rateOfSide = (s: GuideSide): number => (s.hours > 0 ? s.amount / s.hours : 0)
  if (o.pick === 'A' && e.unsplit > 0) {
    const both = { amount: e.solo.amount + e.group.amount + e.unsplit, hours: e.solo.hours + e.group.hours }
    return { ...base, ...both, rate: rateOfSide(both), ranked: passes(both, o), side: null, note: null }
  }
  const side = o.pick !== 'A' ? o.pick : eitherSide({ soloRate, groupRate, soloHours: e.solo.hours, groupHours: e.group.hours })
  const picked = side === 'S' ? solo : group
  const shown = picked ?? (side === 'S' ? e.solo : e.group)
  return {
    ...base,
    amount: shown.amount,
    hours: shown.hours,
    rate: rateOfSide(shown),
    ranked: (side === 'S' ? soloRate : groupRate) !== null,
    side: o.pick === 'A' ? side : null,
    note: picked?.note ?? null
  }
}

/** Each side under the Rate pick, and its rate where it ranks. Best or Typical: the pooled side must
 *  still pass the player's minimums, and a visit must qualify. */
function sidesOf(e: Acc, o: GuideOptions, chosen?: Chosen) {
  const solo = chosen ? chosen.S : e.solo
  const group = chosen ? chosen.G : e.group
  const rateOf = (s: GuideSide | null, p: GuideSide): number | null => (s !== null && s.amount > 0 && s.hours > 0 && passes(p, o) ? s.amount / s.hours : null)
  return { solo, group, soloRate: rateOf(solo, e.solo), groupRate: rateOf(group, e.group) }
}

/** Every zone against every level range, the winner of each range. */
export function buildGuide(data: GuideData, o: GuideOptions): GuideTable {
  const columns = guideColumns(o.view, o.by)
  const mode = o.rateMode === 'best' || o.rateMode === 'typical' ? o.rateMode : null
  const colOf = (level: number): string => (o.view === 'levels' ? rangeOf(level, o.by) : farmRange(level, o.by))
  // every Rate pick reads the same pieces (levelingGuideRate.ts), the minimums their pooled total
  const visits = data.visits !== undefined ? visitCells(data.visits, o, colOf) : null
  const floor = { view: o.view, minHours: o.minHours ?? MIN_HOURS, minDrops: o.minDrops ?? MIN_DROPS }
  const cells = [...accumulate(data, o).values()].map((e) => {
    if (visits === null) return toCell(e, o)
    const m = visits.get(`${e.zone}|${e.col}`)
    const pool = pooledSides(m)
    return toCell({ ...e, solo: pool.S ?? side(), group: pool.G ?? side() }, o, mode === null ? pool : chosenSides(m, mode, floor))
  })
  const ranked = cells.filter((c) => c.ranked)
  const podium = topByColumn(ranked, o.alternates === true ? PODIUM : 1)
  const best = new Map([...podium].flatMap(([col, list]) => (list[0] ? [[col, list[0]] as const] : [])))
  const bestOnly = o.bestOnly === true
  const onPodium = new Set([...podium.values()].flat())
  const shown = bestOnly ? ranked.filter((c) => onPodium.has(c)) : ranked
  const first = new Map<string, number>()
  for (const c of shown) {
    const i = columns.indexOf(c.col)
    first.set(c.zone, Math.min(first.get(c.zone) ?? i, i))
  }
  const zones = [...first.keys()].sort((a, b) => (first.get(a) ?? 0) - (first.get(b) ?? 0) || a.localeCompare(b))
  return { columns, cells, shown, best, podium, zones, winners: new Set([...best.values()].map((c) => c.zone)), bestOnly }
}

/** A cell whose Major Potential has no split, ranked under All: one All bar stands for it. */
export const unsplitRanked = (c: GuideCell): boolean => c.unsplit > 0 && c.ranked && c.soloRate === null && c.groupRate === null

/**
 * One column's zones, fastest first, by the better of solo and group (every view). A Potential cell
 * with no split ranks by its All rate while All is picked (`unsplitRanked`).
 */
export function rankColumn(table: GuideTable, col: string, view: GuideView): GuideCell[] {
  if (table.bestOnly) return table.podium.get(col) ?? []
  const all = (c: GuideCell): boolean => view === 'potential' && unsplitRanked(c)
  const top = (c: GuideCell): number => (all(c) ? c.rate : Math.max(c.soloRate ?? 0, c.groupRate ?? 0))
  return table.cells
    .filter((c) => c.col === col && (c.soloRate !== null || c.groupRate !== null || all(c)))
    .sort((a, b) => top(b) - top(a))
}

/** The range to show first: the stored pick while it still exists, else the first with a winner. */
export function pickColumn(table: GuideTable, stored: string | null): string | null {
  if (stored !== null && (stored === '' || table.columns.includes(stored))) return stored || null
  return table.columns.find((c) => table.best.has(c)) ?? table.columns[0] ?? null
}

// ---- the fastest route ----------------------------------------------------------------------------

/** A one-level band folds into its neighbour unless it is this much faster than that zone there. */
export const ROUTE_KEEP_FASTER = 1.15

export interface RouteBand {
  /** the band covers dings from+1..to: "from-to" */
  from: number
  to: number
  zone: string
  rate: number | null
  hours: number
  /** the side the rate is (Either: the band's better side over its levels; else the pick) */
  side: GuideMode
}

interface Win {
  ding: number
  zone: string | null
  rate: number | null
}
interface Span {
  s: number
  e: number
  zone: string | null
}

function levelWinners(cells: PerLevel): Win[] {
  const wins: Win[] = []
  const cap = guideLevelCap()
  for (let ding = 2; ding <= cap; ding++) {
    let best: Win = { ding, zone: null, rate: null }
    for (const [zone, s] of cells.get(ding) ?? new Map<string, GuideSide>()) {
      if (s.hours < ROUTE_MIN_HOURS || s.amount < ROUTE_MIN_LEVELS) continue
      const rate = s.amount / s.hours
      if (best.rate === null || rate > best.rate) best = { ding, zone, rate }
    }
    // no winner at a level: stay in the zone before it
    best.zone ??= wins.at(-1)?.zone ?? null
    wins.push(best)
  }
  return wins
}

function spans(wins: readonly Win[]): Span[] {
  const out: Span[] = []
  for (const w of wins) {
    const last = out.at(-1)
    if (last?.zone === w.zone) last.e = w.ding
    else out.push({ s: w.ding, e: w.ding, zone: w.zone })
  }
  return out
}

/** The zone a one-level band would fold into: the shared neighbour, else the longer one. */
function neighbourZone(p: Span | undefined, n: Span | undefined): string | null {
  if (p && n) return p.zone === n.zone || p.e - p.s >= n.e - n.s ? p.zone : n.zone
  return (p ?? n)?.zone ?? null
}

function rateAt(cells: PerLevel, ding: number, zone: string): number | null {
  const e = cells.get(ding)?.get(zone)
  return e !== undefined && e.hours > 0 ? e.amount / e.hours : null
}

function sameZone(p: Span | undefined, n: Span | undefined): boolean {
  if (!p || !n) return false
  return p.zone === n.zone
}

/** The zone a one-level band folds into, or null when it stands: it folds unless it is 15%+
 *  faster than that zone at that level; with no rate for that zone there, only between two
 *  bands of the same zone. */
function foldTarget(i: number, bands: readonly Span[], w: Win, cells: PerLevel): string | null {
  const p = bands[i - 1]
  const n = bands[i + 1]
  const into = neighbourZone(p, n)
  if (into === null) return null
  const intoRate = rateAt(cells, w.ding, into)
  if (intoRate === null) return sameZone(p, n) ? into : null
  return w.rate !== null && w.rate < ROUTE_KEEP_FASTER * intoRate ? into : null
}

/** Fold one blip if any qualifies; true when one did. */
function foldOne(wins: Win[], cells: PerLevel): boolean {
  const bands = spans(wins)
  for (let i = 0; i < bands.length; i++) {
    const b = bands[i]
    if (!b || b.s !== b.e || b.zone === null) continue
    const w = wins.find((x) => x.ding === b.s)
    const into = w ? foldTarget(i, bands, w, cells) : null
    if (w && into !== null) {
      w.zone = into
      return true
    }
  }
  return false
}

/** The fastest zone level by level, joined into bands, one-level blips folded. */
export function routeBands(rows: readonly LevelRow[], pick: GuidePick): { bands: RouteBand[]; folded: number } {
  const cells = perLevel(rows, pick)
  const wins = levelWinners(cells)
  let folded = 0
  while (foldOne(wins, cells)) folded++
  const bands: RouteBand[] = []
  for (const sp of spans(wins)) {
    if (sp.zone === null) continue
    bands.push({ from: sp.s - 1, to: sp.e, zone: sp.zone, ...bandRate(rows, pick, { s: sp.s, e: sp.e, zone: sp.zone }) })
  }
  return { bands, folded }
}

// ---- words and numbers ----------------------------------------------------------------------------

export function guideUnit(view: GuideView): string {
  return view === 'levels' ? 'lv/hr' : view === 'gold' ? 'pp/hr' : 'per hr'
}

export function formatGuideRate(view: GuideView, rate: number): string {
  if (view === 'gold' && rate >= 10) return Math.round(rate).toLocaleString('en-US')
  return rate.toFixed(1)
}

export function formatGuideHours(hours: number): string {
  return hours < 1 ? `${String(Math.round(hours * 60))} min` : `${hours.toFixed(1)} h`
}

// ---- remembered settings --------------------------------------------------------------------------

/** Whose numbers: the player's log, the developer's route, or the log when it has data. */
export type GuideSource = 'auto' | 'log' | 'dev'
export const GUIDE_SOURCES: readonly GuideSource[] = ['auto', 'log', 'dev']
/** Levels/hr at base rate (reincarnation penalty and XP events divided out) or as recorded. */
/** Levels/hr at base rate (reincarnation penalty and XP events divided out), as recorded, or as the
 *  player's next climb would level (base / that climb's penalty). */
export type LevelRate = 'base' | 'raw' | 'next'
export const LEVEL_RATES: readonly LevelRate[] = ['base', 'raw', 'next']

/** The next climb's race and three classes, as the reincarnation lines name them. */
export interface NextClimb {
  race: string
  classes: [string, string, string]
}

export interface GuidePrefs {
  view: GuideView
  pick: GuidePick
  by: GroupBy
  kept: boolean
  source: GuideSource
  rate: LevelRate
  minMinutes: number
  minLevels: number
  /** Major Potential looted a cell needs to rank */
  minDrops: number
  /** null: automatic initial choice; empty string: explicitly deselected */
  col: string | null
  /** zones hidden: a printed name, or a base name for all its versions */
  hidden: string[]
  wishOnly: boolean
  merge: boolean
  /** leave the raid bosses' instances out (levelingGuideZones `isGuideRaidZone`) */
  excludeRaid: boolean
  /** per climb (`climbKey`), the reincarnations its penalty counts: an edit of the default */
  climbRanks: Record<string, number>
  next: NextClimb
  /** show only each range's fastest zone */
  bestOnly: boolean
  /** mark each range's 2nd and 3rd best */
  alternates: boolean
  /** My log: Best visit, Typical or All (levelingGuideRate.ts) */
  rateMode: RateMode
  /** My log: the last N days only, 0 for every day */
  since: SinceDays
}

export const DEFAULT_GUIDE_PREFS: GuidePrefs = {
  view: 'levels',
  pick: 'A',
  by: 5,
  kept: true,
  source: 'auto',
  rate: 'base',
  minMinutes: 5,
  minLevels: MIN_LEVELS,
  minDrops: MIN_DROPS,
  col: null,
  hidden: [],
  wishOnly: false,
  merge: false,
  excludeRaid: false,
  climbRanks: {},
  next: { race: '', classes: ['', '', ''] },
  bestOnly: false,
  alternates: false,
  rateMode: 'best',
  since: 0
}

/** Reincarnations a penalty may count: +300% is the cap. */
export const MAX_CLIMB_RANK = 30

const str = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 80) : '')

function readRanks(v: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (v === null || typeof v !== 'object') return out
  for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
    if (typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MAX_CLIMB_RANK) out[k.slice(0, 32)] = n
  }
  return out
}

function readNext(v: unknown): NextClimb {
  const o = (v !== null && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const c = Array.isArray(o.classes) ? (o.classes as unknown[]) : []
  return { race: str(o.race), classes: [str(c[0]), str(c[1]), str(c[2])] }
}

function oneOf<T>(v: unknown, list: readonly T[], dflt: T): T {
  return list.includes(v as T) ? (v as T) : dflt
}

/** Stored JSON to settings; a field that does not read takes its default. */
export function sanitizeGuidePrefs(raw: unknown): GuidePrefs {
  const o = (raw !== null && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const d = DEFAULT_GUIDE_PREFS
  return {
    view: oneOf(o.view, GUIDE_VIEWS, d.view),
    pick: oneOf(o.pick, GUIDE_PICKS, d.pick),
    by: oneOf(o.by, GROUP_BYS, d.by),
    kept: typeof o.kept === 'boolean' ? o.kept : d.kept,
    source: oneOf(o.source, GUIDE_SOURCES, d.source),
    rate: oneOf(o.rate, LEVEL_RATES, d.rate),
    minMinutes: oneOf(o.minMinutes, MIN_MINUTES_CHOICES, d.minMinutes),
    minLevels: oneOf(o.minLevels, MIN_LEVELS_CHOICES, d.minLevels),
    minDrops: oneOf(o.minDrops, MIN_DROPS_CHOICES, d.minDrops),
    col: typeof o.col === 'string' ? o.col : null,
    hidden: Array.isArray(o.hidden) ? (o.hidden as unknown[]).map(str).filter((z) => z !== '').slice(0, 200) : [],
    wishOnly: o.wishOnly === true,
    merge: o.merge === true,
    excludeRaid: o.excludeRaid === true,
    climbRanks: readRanks(o.climbRanks),
    next: readNext(o.next),
    bestOnly: o.bestOnly === true,
    alternates: o.alternates === true,
    rateMode: oneOf(o.rateMode, RATE_MODES, d.rateMode),
    since: oneOf(o.since, SINCE_CHOICES, d.since)
  }
}
