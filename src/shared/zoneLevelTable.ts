// zoneLevelTable.ts - WHERE TO LEVEL, AS THE WIKI'S OWN TABLE (owner, 2026-12-09: "get rid of the normal
// view and just make the detailed view it"). One flat table in ranking order: zone, region, type, range,
// ZEM, and a dot per level step (1, 5 ... the cap) in the wiki's four marks.
//
// BAKED AT DEV TIME (owner, 2026-12-09: "we should not recalculate this on the fly, it should be done
// during DEV TIME and hard coded into the app every release"): `scripts/gen-zone-level-table.mts` writes
// `zoneLevelTable.json` from the wiki's "Recommended Levels and ZEM List" (zoneRecommended.json), the
// zone pages' ZEM, the two players' measured ZEM (zemMeasured.json) and the bestiary's mob levels
// (zoneLevels.ts: townsfolk out, one name at one level once, 2 x IQR fences; raid targets out too).
// The wiki delta re-runs it. What runs here, per picked level, is only arithmetic on that file: the
// con mix of the baked mob levels, the fit against the range, the ZEM multiplier, the order. The one
// live input is the player's wish list (the Wish list goal).
//
// THE RULES, each the owner's (2026-12-09):
//   * The wiki's range leads; the mobs' band stands in where the wiki has no row.
//   * ZEM: proven or measured from two players' logs replaces the wiki's; else the wiki's; else the
//     average of the wiki's ZEMs, flagged `est` ("put a known flag or something").
//   * Raid targets never count for a zone (they spawn only in the raid version: "like Trakanon"), except
//     the ones the owner named as spawning outside it (raidOnly.ts: Hand of the Maestro).
//   * HUNT TARGETS, NOT THE WHOLE ZONE ("you don't have to kill ALL mobs in a zone ... Rathe Mountains have
//     hill giants ... in The Hole I just kill the ghosts at the end instead of the golems"): a level suits
//     a zone by HOW MANY mobs con light blue to yellow there (`huntTargets`), never by the share of the
//     zone's mobs that do. The derived dots and the fit score both read that count.
//   * Cities never list (the wiki's type City; The Rathe Mountains is "City; Hills" and stays).
//   * Solo only ("EQL is designed to be solo").
//   * "Only for specific reasons" is never ranked for experience; "not recommended" never for
//     experience or mote grade.
// DATE-FREE BAKE: the file holds every expansion's mobs, staged by the era a mob counts from
// (`ZoneStage`); which stage applies is read at runtime (`currentEra()`), so a release day never
// changes the committed bytes (only a data refresh does).
// PURE: no React, node-tested (tests/zoneLevelTable.test.mts).

import DATA from './zoneLevelTable.json'
import { currentEra } from './eraScope'
import { eraRank, type Era } from './planner/era'

export type LevelDot = 'efficient' | 'inefficient' | 'notRecommended' | 'special'
export type ZemSource = 'proven' | 'measured' | 'wiki' | 'est'
export type TableGoal = 'exp' | 'motes' | 'wish'

export interface TableSpan {
  min: number
  /** absent for an open top ("60+") */
  max?: number
}

/** One era's view of a zone's mobs: every mob counted from `era` on (earlier eras' mobs included). */
export interface ZoneStage {
  era: Era
  levels: number[]
  band?: { lo: number; hi: number; n: number }
  top?: { name: string; level: number }
  left: TableZone['left']
  /** the derived dots at this stage (absent on a zone the wiki marks) */
  dots?: (LevelDot | null)[]
}

/** A zone as baked: its era stages, earliest first; `zoneAt` reads the one in play. */
export interface BakedZone extends Omit<TableZone, 'levels' | 'band' | 'top' | 'left' | 'dots'> {
  /** the wiki's own marks, one per step; absent on a derived zone (its dots are per stage) */
  dots?: (LevelDot | null)[]
  stages: ZoneStage[]
}

/** A zone as the table judges it at one era. */
export interface TableZone {
  /** the zone row's name, the bestiary's band key (`zoneBands`), so the wish join lines up */
  zone: string
  /** the wiki table's region heading; absent where the wiki has no row */
  region?: string
  /** the wiki's Type column (Open / Dungeon / City ...); empty where it has none */
  type: string[]
  /** the wiki's range, as written and as numbers; absent where the wiki has no row */
  wiki?: { text: string; spans: TableSpan[]; note?: string }
  /** the mob band (townsfolk, raid targets and odd levels out); absent with no levelled mob */
  band?: { lo: number; hi: number; n: number }
  /** every counted mob level (townsfolk and raid targets out, one name at one level once), ascending */
  levels: number[]
  zem: { pct: number; source: ZemSource; wikiPct?: number }
  /** one per `steps` entry: the wiki's mark, or the one derived from the mob levels */
  dots: (LevelDot | null)[]
  dotSource: 'wiki' | 'derived'
  /** raid targets the wiki files here (raid version only), with their level when stated */
  raid: { name: string; level?: number }[]
  /** the highest counted mob */
  top?: { name: string; level: number }
  /** what the band leaves out */
  left: { townsfolk: number; high: string[]; highN: number; low: string[]; lowN: number }
  /** the zone's own level gate (Plane of Fear opens at 46) */
  minLevel?: number
}

export interface LevelTable {
  source: { page: string; pageid: number; revid: number }
  levelCap: number
  steps: number[]
  /** the average of the wiki's ZEM percents, the `est` stand-in */
  zemAverage: number
  zemCount: number
  /** the measured ratios are scaled to this zone's wiki ZEM (the logs give ratios only) */
  zemAnchor: { zone: string; pct: number }
  zones: BakedZone[]
}

/** The baked table, as committed. */
export const ZONE_LEVEL_TABLE = DATA as LevelTable

/** A baked zone at one era: the latest stage at or before it (none: no mob counts yet). */
export function zoneAt(z: BakedZone, era: Era, steps: number): TableZone {
  const { stages, dots, ...rest } = z
  const rank = eraRank(era)
  const stage = [...stages].reverse().find((s) => eraRank(s.era) <= rank)
  const none = { townsfolk: 0, high: [], highN: 0, low: [], lowN: 0 }
  return {
    ...rest,
    levels: stage?.levels ?? [],
    ...(stage?.band === undefined ? {} : { band: stage.band }),
    ...(stage?.top === undefined ? {} : { top: stage.top }),
    left: stage?.left ?? none,
    dots: dots ?? stage?.dots ?? new Array<LevelDot | null>(steps).fill(null)
  }
}

/** Mobs conning light blue to yellow at a level that make a step "efficient" (measured 2026-12-09: 90% of
 *  the wiki's own efficient cells have at least 4 such mobs, 85 cells across the 36 zones it marks). */
export const EFFICIENT_TARGETS = 4
/** The weighted target count (EXP_BY_CON) a zone's fit saturates at: about the wiki's median efficient cell. */
export const TARGET_CAP = 6

/** How many of a zone's counted mobs suit a level: `good` con light blue to yellow, `red` above it, `low` gray or green. */
export function huntTargets(levels: readonly number[], level: number): { good: number; red: number; low: number } {
  let good = 0
  let red = 0
  let low = 0
  for (const l of levels) {
    const c = conIndex(level, l)
    if (c >= 2 && c <= 5) good++
    else if (c === 6) red++
    else low++
  }
  return { good, red, low }
}

/** Each mark's weight as a fit (the wiki's mark wins over the range arithmetic at its column). */
export const DOT_FIT: Readonly<Record<LevelDot, number>> = { efficient: 1, inefficient: 0.55, notRecommended: 0, special: 0.4 }

/** Experience by con index (gray .. red), solo: white leads, red costs more than it pays. */
const EXP_BY_CON = [0, 0.3, 0.55, 0.8, 1, 0.9, 0.25]
/** Motes per 100 kills by con index, from the owner's logged fights (zoneAdvice.ts). */
const MOTES_BY_CON = [0, 3.1, 4.2, 4.2, 8.5, 8.5, 8.5]

/**
 * The con index of a mob level against yours: 0 gray, 1 green, 2 light blue, 3 blue, 4 white,
 * 5 yellow, 6 red. APPROXIMATE (the classic thresholds, scaled by level): the log states a con's
 * clause, never the gap, so no measured table exists to replace it.
 */
export function conIndex(me: number, mob: number): number {
  const d = mob - me
  if (d >= 3) return 6
  if (d >= 1) return 5
  if (d === 0) return 4
  if (d >= -Math.max(2, Math.round(me * 0.09))) return 3
  if (d >= -Math.max(3, Math.round(me * 0.18))) return 2
  if (d >= -Math.max(5, Math.round(me * 0.28))) return 1
  return 0
}

/** The range the row is judged by: the wiki span nearest the level, else the mob band. */
export function mainRange(z: TableZone, level: number, cap: number): { lo: number; hi: number; open: boolean; src: 'wiki' | 'mobs' } | null {
  const spans = z.wiki?.spans ?? []
  if (spans.length > 0) {
    let best = spans[0]
    let gap = Infinity
    for (const s of spans) {
      const hi = s.max ?? cap
      const d = level < s.min ? s.min - level : level > hi ? level - hi : 0
      if (d < gap) {
        gap = d
        best = s
      }
    }
    return { lo: best.min, hi: best.max ?? cap, open: best.max === undefined, src: 'wiki' }
  }
  return z.band === undefined ? null : { lo: z.band.lo, hi: z.band.hi, open: false, src: 'mobs' }
}

/** The step a level reads its dot from: the nearest one (the wiki's columns are 1, 5, 10 ...). */
export function stepIndex(steps: readonly number[], level: number): number {
  let best = 0
  for (let i = 1; i < steps.length; i++) if (Math.abs(steps[i] - level) < Math.abs(steps[best] - level)) best = i
  return best
}

export interface TableRow {
  z: TableZone
  lo: number
  hi: number
  open: boolean
  src: 'wiki' | 'mobs'
  /** the dot at the picked level's step, and whether it is the wiki's own */
  dot: LevelDot | null
  /** the con shares, gray .. red */
  share: number[]
  /** 0-1: the fit and con blend times the evidence weight */
  match: number
  /** what the order sorts by: `match` x ZEM for experience */
  score: number
  wished: number
  under: number
  over: number
  /** mobs conning light blue to yellow at the level (`huntTargets`) */
  good: number
}

/** The con shares of a zone's counted mob levels at one level, gray .. red (all zero with no mob). */
export function conShares(levels: readonly number[], level: number): number[] {
  const mix = [0, 0, 0, 0, 0, 0, 0]
  for (const l of levels) mix[conIndex(level, l)]++
  return mix.map((c) => (levels.length > 0 ? c / levels.length : 0))
}

/**
 * The weighted count of a zone's hunt targets at a level for a goal, GRADED 0-1: `1 - e^(-w / scale)`, so
 * more targets always help but each helps less (6 weighted targets 0.63, 12 0.86, 24 0.98). A hard cap
 * (min(1, w / 6), until 2026-12-10) put every decent zone at 1.0, so the ZEM alone ordered the table and
 * ties fell out arbitrarily (owner's level 55 list: a mobs-only zone first).
 */
function targetFit(goal: TableGoal, levels: readonly number[], level: number): number {
  let w = 0
  for (const l of levels) {
    const c = conIndex(level, l)
    if (goal === 'motes') w += c >= 3 ? (MOTES_BY_CON[c] / 8.5) * (c === 6 ? 0.4 : 1) : 0
    else if (c >= 2 && c <= 5) w += EXP_BY_CON[c]
  }
  return 1 - Math.exp(-w / (goal === 'motes' ? TARGET_CAP * 0.7 : TARGET_CAP))
}

/**
 * Where the level sits in a range, 0-1: inside it 0.85 at an edge rising to 1 at 60% of the way up (high in
 * a range is where most mobs con white to yellow); outside it the old fall-off, 1/5 a level under and 1/4 a
 * level over.
 */
function rangePosition(lo: number, hi: number, level: number): number {
  if (level < lo) return Math.max(0, 1 - (lo - level) / 5)
  if (level > hi) return Math.max(0, 1 - (level - hi) / 4)
  const p = hi > lo ? (level - lo) / (hi - lo) : 0.6
  return 0.85 + 0.15 * (1 - Math.abs(p - 0.6) / 0.6)
}

/** A mobs-only zone (no wiki row) is known through its mob count alone: full weight at 60 counted mobs. */
export const FULL_EVIDENCE = 60

/** How much a mobs-only zone's evidence is worth: sqrt(n / 60), at most 1, times 0.9 for having no wiki row. */
function evidenceWeight(z: TableZone): number {
  return 0.9 * Math.sqrt(Math.min(1, (z.band?.n ?? 0) / FULL_EVIDENCE))
}

/**
 * The 0-1 blend a goal ranks by, before the ZEM. `fit` is the wiki's mark at the level (or 0 for a column it
 * leaves blank); `pos` is where the level sits in the row's range. A wiki row blends its mark (else the
 * position in its range) with the hunt targets; a mobs-only row is the hunt targets and its band position,
 * weighed by its evidence, so thin mob data never outranks the wiki (2026-12-10: Nektropos Castle and Lake
 * Nerius led the owner's level 55 list on an estimated ZEM and no wiki row).
 */
function matchOf(goal: TableGoal, z: TableZone, level: number, r: { fit: number | null; src: 'wiki' | 'mobs'; pos: number }): number {
  if (z.levels.length === 0) return 0.55 * (r.fit ?? r.pos) + 0.225
  const targets = targetFit(goal, z.levels, level)
  if (r.src === 'mobs') return (0.5 * r.pos + 0.5 * targets) * evidenceWeight(z)
  return 0.5 * (r.fit ?? r.pos) + 0.5 * targets
}

/**
 * The ZEM as the experience order multiplies it. A known ZEM (proven, measured, the wiki's) counts in full;
 * the `est` average counts at half its bonus (132% reads 116%): an estimate may lift a zone, never lead one.
 */
export function zemFactor(zem: TableZone['zem']): number {
  const f = zem.pct / 100
  return zem.source === 'est' ? 1 + (f - 1) / 2 : f
}

const LAST_COLUMN = new WeakMap<LevelTable, Map<string, number>>()

/**
 * The last step the zone's own wiki table has a column for: the furthest mark any zone under the same region
 * heading carries. The page's tables differ (2026-12-18: Rulers of Kunark added a 55 column, the classic and
 * Planes tables still end at 50), so one page-wide last column sent every classic zone's 55 to a blank.
 */
function lastWikiColumn(t: LevelTable, z: TableZone): number {
  let byRegion = LAST_COLUMN.get(t)
  if (byRegion === undefined) {
    byRegion = new Map()
    for (const x of t.zones) {
      const key = x.region ?? ''
      let last = byRegion.get(key) ?? -1
      x.dots?.forEach((d, i) => d !== null && i > last && (last = i))
      byRegion.set(key, last)
    }
    LAST_COLUMN.set(t, byRegion)
  }
  return byRegion.get(z.region ?? '') ?? -1
}

/**
 * The wiki's mark at the level. Past its table's last column (a level 55 read off a table whose columns end
 * at 50) the wiki has said nothing either way, so the last column's mark stands while the level is still
 * inside the zone's wiki range (The Plane of Hate, 45-55, stays efficient at 55; Kedge Keep, 35-50, does
 * not carry its 50 mark to 55). 2026-12-10: a blank there read as "the wiki refuses" and sank every
 * high-end zone at 55.
 */
function wikiMark(t: LevelTable, z: TableZone, level: number, hi: number): LevelDot | null {
  const at = stepIndex(t.steps, level)
  const last = lastWikiColumn(t, z)
  if (at <= last || last < 0 || level > hi) return z.dots[at] ?? null
  return z.dots[last] ?? null
}

/** One zone judged at one level for one goal (`wished`: the zone's wished-item count). */
export function judgeZone(t: LevelTable, z: TableZone, q: { level: number; goal: TableGoal; wished?: number }): TableRow | null {
  const r = mainRange(z, q.level, t.levelCap)
  if (r === null) return null
  const under = Math.max(0, r.lo - q.level)
  const over = Math.max(0, q.level - r.hi)
  const marked = z.dotSource === 'wiki'
  const dot = marked ? wikiMark(t, z, q.level, r.open ? t.levelCap : r.hi) : null
  // The wiki's mark leads. A column the wiki leaves blank on a zone it marks is a fit of 0: the zone
  // still lists on its hunt targets (Rathe's hill giants), ranked under the zones the wiki marks there.
  // With no marks, the wiki's range still weighs (High Keep's 40s nobles do not make a 20-30 zone a
  // level 45 zone); a zone with neither a wiki range nor a mark is judged by its hunt targets alone.
  const fit = dot !== null ? DOT_FIT[dot] : marked && z.levels.length > 0 ? 0 : null
  const share = conShares(z.levels, q.level)
  const match = matchOf(q.goal, z, q.level, { fit, src: r.src, pos: rangePosition(r.lo, r.hi, q.level) })
  const score = q.goal === 'exp' ? match * zemFactor(z.zem) : match
  return { z, lo: r.lo, hi: r.hi, open: r.open, src: r.src, dot, share, match, score, wished: q.wished ?? 0, under, over, good: huntTargets(z.levels, q.level).good }
}

export type LeftOutReason = 'city' | 'locked' | 'special' | 'notRecommended' | 'thin' | 'high' | 'low' | 'noWish'

/** Zones the bestiary knows through fewer mobs than this, with no wiki range, are held back. */
export const MIN_EVIDENCE = 8

/** The zone's own refusals, whatever the goal: a town, or a gate above the level. */
function zoneRefusal(z: TableZone, level: number): LeftOutReason | null {
  // Typed City and nothing else: The Rathe Mountains is "City; Hills" and stays a hunting zone.
  if (z.type.length === 1 && z.type[0] === 'City') return 'city'
  if (z.minLevel !== undefined && level < z.minLevel) return 'locked'
  return null
}

/** The wiki's mark at the level, read as a refusal for experience and motes. */
function markRefusal(row: TableRow, goal: TableGoal): LeftOutReason | null {
  if (row.dot === 'notRecommended') return 'notRecommended'
  if (row.dot === 'special' && goal === 'exp') return 'special'
  return null
}

/** A zone with counted mobs: listed while anything there suits the level (hunt targets, not the whole zone). */
function targetRefusal(row: TableRow, level: number, goal: TableGoal): LeftOutReason | null {
  if (row.good === 0) return row.z.levels[0] > level ? 'high' : 'low'
  return goal === 'motes' && row.share[4] + row.share[5] + row.share[6] === 0 ? 'low' : null
}

/** How far past a wiki range's ends a level may sit and still list: the range's own verdict beyond that. */
export const WIKI_OVER = 5
export const WIKI_UNDER = 4

/**
 * With no wiki mark at the level: too little evidence, a level well outside the wiki's range, no hunt
 * target, or a range too far from the level. THE WIKI'S RANGE GOVERNS ITS ZONE (2026-12-10: Butcherblock,
 * 1-15, and Everfrost, 1-12, ranked at 55 on a few stray high mobs): past it by more than WIKI_OVER levels
 * the zone is too low, under it by more than WIKI_UNDER too high, whatever its mobs say. Stray mobs speak
 * only for a zone the wiki has no row for.
 */
function wikiRangeRefusal(row: TableRow): LeftOutReason | null {
  if (row.src !== 'wiki') return null
  if (!row.open && row.over > WIKI_OVER) return 'low'
  return row.under > WIKI_UNDER ? 'high' : null
}

function rangeRefusal(row: TableRow, level: number, goal: TableGoal): LeftOutReason | null {
  if ((row.z.band?.n ?? 0) < MIN_EVIDENCE && row.src !== 'wiki') return 'thin'
  if (row.dot !== null) return null
  const wiki = wikiRangeRefusal(row)
  if (wiki !== null) return wiki
  if (row.z.levels.length > 0) return targetRefusal(row, level, goal)
  if (row.lo > level + 4) return 'high'
  if (1 - row.under / 5 - row.over / 4 <= 0) return row.under > 0 ? 'high' : 'low'
  if (goal === 'motes' && row.hi < level) return 'low'
  return null
}

/** Whether the row lists for this goal, or the plain reason it does not. */
export function admitRow(row: TableRow, level: number, goal: TableGoal): 'ok' | LeftOutReason {
  const refused = zoneRefusal(row.z, level)
  if (refused !== null) return refused
  if (goal === 'wish') return row.wished > 0 ? 'ok' : 'noWish'
  return markRefusal(row, goal) ?? rangeRefusal(row, level, goal) ?? 'ok'
}

export interface TableResult {
  rows: TableRow[]
  /** zones left out, by reason, named */
  leftOut: Map<LeftOutReason, string[]>
}

/**
 * The table for one level and goal: the zones `huntable` lets through (the expansion chips, the era
 * rules, the zone table's refusals: `zoneAdvice.zoneHuntable`), judged, admitted and ordered.
 */
export function rankLevelTable(
  t: LevelTable,
  level: number,
  goal: TableGoal,
  o: { huntable: (zone: string) => boolean; wished?: ReadonlyMap<string, number>; search?: string; era?: Era }
): TableResult {
  const era = o.era ?? currentEra()
  const rows: TableRow[] = []
  const leftOut = new Map<LeftOutReason, string[]>()
  const needle = (o.search ?? '').trim().toLowerCase()
  for (const baked of t.zones) {
    if (!o.huntable(baked.zone)) continue
    if (needle !== '' && !baked.zone.toLowerCase().includes(needle)) continue
    const z = zoneAt(baked, era, t.steps.length)
    const row = judgeZone(t, z, { level, goal, wished: o.wished?.get(z.zone) ?? 0 })
    if (row === null) continue
    const a = admitRow(row, level, goal)
    if (a === 'ok') rows.push(row)
    else leftOut.set(a, [...(leftOut.get(a) ?? []), z.zone])
  }
  if (goal === 'wish') rows.sort((a, b) => b.wished - a.wished || b.score - a.score)
  else rows.sort((a, b) => b.score - a.score || b.good - a.good || (b.z.band?.n ?? 0) - (a.z.band?.n ?? 0))
  return { rows, leftOut }
}

const plural = (n: number, word: string): string => `${String(n)} ${word}${n === 1 ? '' : 's'}`

/** Where the level sits against the row's range, in words. */
function rangeWords(row: TableRow, level: number): string {
  const src = row.src === 'wiki' ? "the wiki's" : 'the mob'
  const range = row.open ? `${String(row.lo)}+` : `${String(row.lo)}-${String(row.hi)}`
  if (row.under > 0) return `${plural(row.under, 'level')} under ${src} range ${range}`
  if (row.over > 0) return `${plural(row.over, 'level')} over ${src} range ${range}`
  const p = (level - row.lo) / Math.max(1, row.hi - row.lo)
  return `${p < 0.34 ? 'low in' : p > 0.66 ? 'high in' : 'middle of'} ${src} range ${range}`
}

/** The ZEM, in words, for the experience goal; null when there is nothing worth saying. */
function zemWords(zem: TableZone['zem']): string | null {
  if (zem.source === 'proven') return `proven ZEM ${String(zem.pct)}%${zem.wikiPct === undefined ? '' : ` (the wiki says ${String(zem.wikiPct)}%)`}`
  if (zem.source === 'measured') return `measured ZEM about ${String(zem.pct)}%, not yet proven`
  if (zem.source === 'est') return `no ZEM known, the ${String(zem.pct)}% average stands in`
  return zem.pct >= 120 ? `ZEM ${String(zem.pct)}% (wiki)` : null
}

/** The row's plain reason, the hover's first line. */
export function rowReason(row: TableRow, level: number, goal: TableGoal): string {
  const out: string[] = []
  if (goal === 'wish') out.push(`${plural(row.wished, 'wished item')} drop here`)
  out.push(rangeWords(row, level))
  if (row.z.levels.length > 0) {
    out.push(goal === 'motes' ? `${plural(Math.round((row.share[5] + row.share[6]) * row.z.levels.length), 'mob')} con above you` : `${plural(row.good, 'mob')} to hunt at ${String(level)} (con light blue to yellow)`)
  }
  const zem = goal === 'exp' ? zemWords(row.z.zem) : null
  if (zem !== null) out.push(zem)
  const text = out.join('; ')
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`
}

/** What the mob band leaves out, in words; null when nothing. */
function leftWords(left: TableZone['left']): string | null {
  const more = (shown: readonly string[], n: number): string => `${shown.join(', ')}${n > shown.length ? ', ...' : ''}`
  const parts: string[] = []
  if (left.townsfolk > 0) parts.push(`${String(left.townsfolk)} townsfolk`)
  if (left.highN > 0) parts.push(`${String(left.highN)} odd high levels (${more(left.high, left.highN)})`)
  if (left.lowN > 0) parts.push(`${String(left.lowN)} odd low levels (${more(left.low, left.lowN)})`)
  return parts.length > 0 ? `Mobs here leaves out: ${parts.join('; ')}` : null
}

/** The raid version's bosses at or above the range, in words; null when none. */
function raidWords(z: TableZone, lo: number): string | null {
  const raid = z.raid.filter((x) => x.level === undefined || x.level >= lo)
  if (raid.length === 0) return null
  return `Raid version only: ${raid.map((x) => (x.level === undefined ? x.name : `${x.name} (L${String(x.level)})`)).join(', ')}`
}

/** The row's hover: the reason, then the mob facts the table does not draw. */
export function rowDetails(row: TableRow, level: number, goal: TableGoal): string[] {
  const z = row.z
  const lines: (string | null)[] = [
    rowReason(row, level, goal),
    z.band === undefined ? null : `Mobs here ${String(z.band.lo)}-${String(z.band.hi)} (${plural(z.band.n, 'mob')})`,
    z.top !== undefined && z.top.level >= level + 5 ? `Watch out: up to L${String(z.top.level)} (${z.top.name})` : null,
    raidWords(z, row.lo),
    leftWords(z.left),
    z.wiki?.note === undefined ? null : `Wiki note: ${z.wiki.note}`,
    z.dotSource === 'wiki' ? "Dots: the wiki's own marks" : 'Dots: derived from mob levels'
  ]
  return lines.filter((x): x is string => x !== null)
}

/** The plain words for each left-out reason, the "Why aren't other zones listed?" list. */
export const LEFT_OUT_WORDS: Readonly<Record<LeftOutReason, string>> = {
  city: 'Cities (the wiki files them as towns)',
  locked: 'Locked at this level',
  special: 'The wiki says only for specific reasons at this level',
  notRecommended: 'The wiki says not recommended at this level',
  thin: 'Too few mobs known and no wiki range',
  high: 'Too high for this level',
  low: 'Too low for this level',
  noWish: 'Nothing on your wish list drops there'
}
