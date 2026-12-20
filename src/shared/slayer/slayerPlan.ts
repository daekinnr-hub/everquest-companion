// slayerPlan.ts — WHERE TO GO for a set of Slayer counters. Pure: no Node, no Electron, no React.
//
// THE QUESTION (owner ask, 2026-09-28): one achievement wants gargoyles or scarecrows, another
// wants bats, and a place that has both is the better trip. So the unit of the answer is a ZONE,
// and a zone is better the more of the picked counters it serves at once.
//
// WHAT A ZONE IS RANKED ON, in this order:
//   1. how many of the picked counters have at least one mob there;
//   2. `advances`: counter ticks per clear of the zone's matching spawn points. A spawn point
//      whose mob counts toward three picked counters is three ticks (one gnoll kill moves
//      `Gnolls` in Conquest, Special and Skill together);
//   3. the name, so the order is total.
//
// WHAT A SPAWN POINT IS. The wiki's stated `/loc` rows on the mob's page (`MobEntry.loc`). A mob
// whose page states none counts as one, and so does a mob whose page names several zones, because
// the page does not say which location is in which zone. It is a count of places to stand, not a
// kill rate: the catalog states a respawn time for one page in twenty.
//
// WHAT IS LEFT OUT, and each is a switch on `PlanOptions`:
//   - a mob whose lowest stated level is above `maxLevel`;
//   - a zone every era reading places in a later expansion than the server has opened;
//   - a mob the era rules put out of era (`MobEntry.outOfEra`, computed at data build from the
//     page's banner and its zones). The zone alone cannot say it: the Fear/Hate revamp refilled a
//     classic zone, so A Hatebone Drake (`{{FearHateRevamp Era}}`) is filed under The Plane of
//     Hate and passed the zone rule (owner, 2026-10-17). It is left out of the zone's mobs, its
//     spawn points, its level range and its counts, and a zone left with nothing in era is not
//     listed. THE FLAG IS THE ONLY WITNESS: a raw banner is not read here, because it hides mobs
//     the player fights (a cave bat is bannered Velious and lives in a classic zone). The verdict
//     is `shared/mobEra.mobOutOfEra`, the one mob era predicate, and the player's own log outranks
//     the flag there (a mob they killed, conned or looted from is in era for them). It is read at
//     plan time, never stored on a `SlayerMob`: the catalog index is built once, the log's
//     evidence arrives later (`eraVersion()` keys the memos over a plan, `PlanOptions.met`).
// A zone the era table makes no claim about stays in (`unknown` is not `out-of-era`), and so does
// a mob with no flag. The "Zones not open yet" switch brings both kinds back.

import type { ZoneShort } from '../maps'
import { EVERY_RELEASE, mobHidden, zoneHiddenHere, type EraView } from '../eraView'
import type { MobEntry } from '../mobTypes'
import { achievementKey, type SlayerCounter } from '../outputs/slayer'
import { eraVerdict } from '../planner/era'
import { ZONES, zoneKey, zoneShortNameFromCatalog } from '../zones'
import {
  labelMatcher,
  mobFacts,
  raceYields,
  strictMatcher,
  type LabelMatcher,
  type MatchBasis,
  type MobFacts
} from './slayerMatch'

/** A counter with its requirement line compiled. */
export interface SlayerTarget {
  id: string
  counter: SlayerCounter
  matcher: LabelMatcher
}

/** A counter's identity: `I'm a People Person!` has one counter per race under one name. */
export function counterId(c: SlayerCounter): string {
  return `${c.achievement} / ${c.label}`
}

/** The one achievement that counts the race itself (slayerMatch.ts `strictMatcher`). */
const STRICT_ACHIEVEMENT = "i'm a people person!"

export function slayerTarget(counter: SlayerCounter): SlayerTarget {
  const strict = achievementKey(counter.achievement) === STRICT_ACHIEVEMENT
  const matcher = strict ? strictMatcher(counter.label) : labelMatcher(counter.label)
  return { id: counterId(counter), counter, matcher }
}

/** A catalog mob with everything the join reads, computed once. */
export interface SlayerMob {
  entry: MobEntry
  facts: MobFacts
  /** the page's race as the wiki writes it, when it gave way to the name (slayerMatch.ts `yieldsTo`) */
  yieldedRace?: string
  /** the lowest and highest level the page states; null when it states none */
  low: number | null
  high: number | null
  /** the wiki says a kill lowers a faction (`mobFactions.json`); false when it says none or nothing */
  factionHit: boolean
  /** the zones the page files the mob under, each resolved once (`SlayerPlace`) */
  places: readonly SlayerPlace[]
}

/** One zone a page files a mob under, resolved once per catalog (whole-app review 2026-11-06:
 *  `zoneKey` and the map-stem lookup ran ~5 times per (mob, zone) link per plan). */
export interface SlayerPlace {
  /** the page's spelling, without the closing period a page sometimes leaves on it (`Lake of Ill Omen.`) */
  catalogName: string
  /** the plan's zone key: the map stem when the zone table knows the zone, else the `zoneKey` fold */
  key: string
  short: ZoneShort | null
  /** a place to go, not one of the catalog's placeholders (`isPlaceholder`) */
  isPlace: boolean
}

function placeOf(raw: string): SlayerPlace {
  const catalogName = raw.replace(/\.\s*$/, '')
  const short = zoneShortNameFromCatalog(catalogName)
  const key = zoneKey(catalogName)
  return { catalogName, key: short ?? key, short, isPlace: !isPlaceholder(key) }
}

/** The number the text opens with, and the one a dash (hyphen, en or em), a tilde, a slash or `to`
 *  joins to it: the wiki's pages write a range every one of those ways. A comma is not a join. */
const LEVEL_RE = /^\D{0,12}?(\d+)(?:\s*(?:-|–|—|~|\/|to)\s*(\d+))?/

/**
 * `36-40`, `2 - 4`, `8 ~ 14`, `18`, `50+`. ONLY THE OPENING OF THE TEXT IS READ: the field is prose on some
 * pages (`6 (strangely cons dark blue to me at lvl 42, at night)`), and a number further in is
 * somebody's character, not the mob.
 */
export function levelSpan(text: string | undefined): { low: number | null; high: number | null } {
  const found = LEVEL_RE.exec(text ?? '')
  if (found === null) return { low: null, high: null }
  const a = Number(found[1])
  const b = found[2] === undefined ? a : Number(found[2])
  return { low: Math.min(a, b), high: Math.max(a, b) }
}

/** A span as the tab prints it: `14-17`, `20`, or nothing when the page stated no level. */
function levelText(low: number | null, high: number | null): string {
  if (low === null || high === null) return ''
  return low === high ? String(low) : `${String(low)}-${String(high)}`
}

export function slayerMobs(
  catalog: readonly MobEntry[],
  raceOf: (page: string) => string | undefined,
  hitsFaction: (page: string) => boolean = () => false
): SlayerMob[] {
  return catalog.map((entry) => {
    const race = raceOf(entry.page)
    return {
      entry,
      facts: mobFacts(entry.name, race),
      ...(race !== undefined && raceYields(entry.name, race) ? { yieldedRace: race } : {}),
      ...levelSpan(entry.level),
      factionHit: hitsFaction(entry.page),
      places: (entry.zones ?? []).map(placeOf)
    }
  })
}

export interface PlanOptions {
  /** leave out mobs whose lowest stated level is above this; null keeps every level */
  maxLevel: number | null
  /** keep zones from expansions the server has not opened, and mobs flagged out of era */
  outOfEra: boolean
  /** leave out mobs the wiki says lower a faction; a mob it is silent on stays */
  noFactionHits: boolean
  /** the tab's Era chip (its last row is `outOfEra`): a release it leaves out is neither a zone nor a mob here */
  era?: EraView
  /** the log evidence version (`metInLog.eraVersion()`, which moves only when a name a verdict
   *  has read arrives or leaves) the plan is read under. Nothing here reads it: `mobOutOfEra`
   *  reads the evidence itself. A memo keyed by the options carries it so the plan recomputes
   *  when the evidence moves. */
  met?: number
}

/** One mob in a zone that counts toward at least one picked counter. */
export interface PlanMob {
  /** the catalog row, which is what a link to the mob's page pins its identity with */
  entry: MobEntry
  name: string
  /** the stated level as numbers (`14-17`), '' when the page stated none */
  level: string
  spawns: number
  /** `name` when any counter it is listed for was read off its name */
  basis: MatchBasis
  /** on a row read off its name because the page's race gave way: that race as the wiki writes
   *  it, and the kind the name states */
  yielded?: { race: string; kind: string }
  targets: string[]
}

/**
 * What the `est.` chip's tooltip says, or null for a row that carries no chip (basis 'race'). A
 * row whose wiki race was set aside names that race: the mob's own page says it, so a bare `est.`
 * there reads as the app being wrong.
 */
export function estimateNote(mob: Pick<PlanMob, 'basis' | 'yielded'>): string | null {
  if (mob.basis !== 'name') return null
  if (mob.yielded === undefined) return 'Its kind is read from its name, not from a race on its wiki page.'
  const { race, kind } = mob.yielded
  return `Read from its name: the wiki says ${race}, but the game counts ${kind} separately.`
}

export interface PlanZone {
  key: string
  name: string
  /** the map stem, when the zone table knows the zone */
  short: ZoneShort | null
  mobs: PlanMob[]
  /** the picked counters with a mob here, in the order they were picked */
  targets: string[]
  spawns: number
  advances: number
  low: number | null
  high: number | null
  /** the counting mobs' lowest levels, averaged over their spawn points; null when none states one */
  level: number | null
}

let NAME_BY_SHORT: Map<ZoneShort, string> | null = null

function zoneNameByShort(): Map<ZoneShort, string> {
  NAME_BY_SHORT ??= new Map(ZONES.map((z) => [z.short, z.name]))
  return NAME_BY_SHORT
}

/** The catalog writes placeholders where a zone belongs; they are not places to go. Besides
 *  these, any `various ...` (`Various Starter Zones`) and any guess ending in `?` (`Warsliks?`). */
const NOT_A_ZONE = new Set(['', 'various', 'varies', 'unknown', 'none', '?'])

function isPlaceholder(key: string): boolean {
  return NOT_A_ZONE.has(key) || key.startsWith('various') || key.endsWith('?')
}

function spawnPoints(entry: MobEntry): number {
  if ((entry.zones?.length ?? 0) !== 1) return 1
  return Math.max(1, entry.loc?.length ?? 0)
}

/** The level cap, read off the LOWEST stated level. The zone list and the map shading both ask
 *  this, so a mob the list leaves out is not shaded either. */
export function withinLevel(mob: SlayerMob, maxLevel: number | null): boolean {
  return maxLevel === null || mob.low === null || mob.low <= maxLevel
}

/** The options that leave a MOB out, which the zone list and the map shading both apply. */
export type MobCap = Pick<PlanOptions, 'maxLevel' | 'noFactionHits' | 'outOfEra' | 'met' | 'era'>

export const NO_CAP: MobCap = { maxLevel: null, noFactionHits: false, outOfEra: true }

/** The mob is under the level cap, costs no faction while the faction switch is on, and is in era
 *  unless the switch for what is not open yet is on. */
export function keptMob(mob: SlayerMob, cap: MobCap): boolean {
  if (mobHidden(mob.entry, cap.era ?? !cap.outOfEra)) return false
  return withinLevel(mob, cap.maxLevel) && !(cap.noFactionHits && mob.factionHit)
}

/** The picked counters inverted: each wiki race and each term to the counters (by position) that
 *  claim it, so a mob reads its few counters instead of being matched against every one (whole-app
 *  review 2026-11-06). Positions ascend in each list, so the hits keep the pick order. */
interface TargetIndex {
  targets: readonly SlayerTarget[]
  byRace: ReadonlyMap<string, readonly number[]>
  byTerm: ReadonlyMap<string, readonly number[]>
}

function targetIndex(targets: readonly SlayerTarget[]): TargetIndex {
  const byRace = new Map<string, number[]>()
  const byTerm = new Map<string, number[]>()
  const add = (m: Map<string, number[]>, k: string, i: number): void => {
    const had = m.get(k)
    if (had === undefined) m.set(k, [i])
    else had.push(i)
  }
  targets.forEach((t, i) => {
    for (const race of t.matcher.races) add(byRace, race, i)
    for (const term of t.matcher.terms) add(byTerm, term, i)
  })
  return { targets, byRace, byTerm }
}

/** The counters (by position, ascending) a mob counts toward, and the row's basis: the same answer
 *  as `matchMob` per counter. A race claim is 'race'; a counter reached by a term alone is 'name',
 *  and one such counter makes the row's basis 'name'. Null when it counts toward nothing picked. */
function hitsOf(facts: MobFacts, index: TargetIndex): { at: readonly number[]; basis: MatchBasis } | null {
  const raced = facts.race === '' ? undefined : index.byRace.get(facts.race)
  let named: number[] | undefined
  for (const term of facts.nameTerm === null ? facts.always : [...facts.always, facts.nameTerm]) {
    const claimed = index.byTerm.get(term)
    if (claimed !== undefined) (named ??= []).push(...claimed)
  }
  // Most of the catalog counts toward nothing picked: no allocation on that path.
  if (raced === undefined && named === undefined) return null
  if (named === undefined) return { at: raced ?? [], basis: 'race' }
  const basis: MatchBasis = named.some((i) => !raced?.includes(i)) ? 'name' : 'race'
  return { at: [...new Set([...(raced ?? []), ...named])].sort((a, b) => a - b), basis }
}

/** Does the mob count toward any of the counters: the zone list's own join (`planZones`). */
export function countsToward(targets: readonly SlayerTarget[]): (mob: SlayerMob) => boolean {
  const index = targetIndex(targets)
  return (mob) => hitsOf(mob.facts, index) !== null
}

/** The mob as one zone row's line, or null when it counts toward nothing picked. */
function planMob(mob: SlayerMob, index: TargetIndex): PlanMob | null {
  const found = hitsOf(mob.facts, index)
  if (found === null) return null
  const { basis } = found
  const hits = found.at.map((i) => index.targets[i].id)
  const { entry } = mob
  const race = mob.yieldedRace
  const kind = mob.facts.nameTerm
  const yielded = basis === 'name' && race !== undefined && kind !== null ? { yielded: { race, kind } } : {}
  return {
    entry,
    name: entry.name,
    level: levelText(mob.low, mob.high),
    spawns: spawnPoints(entry),
    basis,
    ...yielded,
    targets: hits
  }
}

function emptyZone({ key, short, catalogName }: SlayerPlace): PlanZone {
  const name = (short === null ? undefined : zoneNameByShort().get(short)) ?? catalogName
  return { key, name, short, mobs: [], targets: [], spawns: 0, advances: 0, low: null, high: null, level: null }
}

function addMob(zone: PlanZone, row: PlanMob, mob: SlayerMob): void {
  zone.mobs.push(row)
  zone.spawns += row.spawns
  zone.advances += row.spawns * row.targets.length
  if (mob.low !== null) zone.low = zone.low === null ? mob.low : Math.min(zone.low, mob.low)
  if (mob.high !== null) zone.high = zone.high === null ? mob.high : Math.max(zone.high, mob.high)
}

/** The places a mob is filed under that the options keep: the era reading is taken at plan time,
 *  because it reads the log's evidence (`PlanOptions.met`). */
export function keptPlaces(mob: SlayerMob, opts: PlanOptions): SlayerPlace[] {
  const era = opts.era ?? EVERY_RELEASE
  return mob.places.filter((p) => p.isPlace && !zoneHiddenHere(p.catalogName, era) && (opts.outOfEra || eraVerdict([p.catalogName]) !== 'out-of-era'))
}

function byRank(a: PlanZone, b: PlanZone): number {
  return (
    b.targets.length - a.targets.length || b.advances - a.advances || a.name.localeCompare(b.name)
  )
}

/** Every zone with a mob that counts toward a picked counter, best first. */
export function planZones(
  mobs: readonly SlayerMob[],
  targets: readonly SlayerTarget[],
  opts: PlanOptions
): PlanZone[] {
  const zones = new Map<string, PlanZone>()
  const levels = new Map<PlanZone, { sum: number; spawns: number }>()
  const index = targetIndex(targets)
  for (const mob of mobs) {
    if (!keptMob(mob, opts)) continue
    const row = planMob(mob, index)
    if (row === null) continue
    for (const place of keptPlaces(mob, opts)) {
      const { key } = place
      const zone = zones.get(key) ?? emptyZone(place)
      zones.set(key, zone)
      addMob(zone, row, mob)
      if (mob.low === null) continue
      const l = levels.get(zone) ?? { sum: 0, spawns: 0 }
      levels.set(zone, { sum: l.sum + mob.low * row.spawns, spawns: l.spawns + row.spawns })
    }
  }
  const order = new Map(targets.map((t, i) => [t.id, i]))
  for (const zone of zones.values()) {
    const l = levels.get(zone)
    zone.level = l === undefined ? null : Math.round(l.sum / l.spawns)
    const seen = new Set(zone.mobs.flatMap((m) => m.targets))
    zone.targets = [...seen].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0))
    zone.mobs.sort((a, b) => b.spawns * b.targets.length - a.spawns * a.targets.length)
  }
  return [...zones.values()].sort(byRank)
}

/** How the zone list is ordered: by how many picked counters a zone serves (the plan's own
 *  ranking), by spawn points, or by level, lowest first. Each falls back to the plan's ranking. */
export type ZoneOrder = 'matches' | 'spawns' | 'level'

const NO_LEVEL = Number.MAX_SAFE_INTEGER

export function sortZones(zones: readonly PlanZone[], order: ZoneOrder): PlanZone[] {
  if (order === 'matches') return [...zones]
  if (order === 'spawns') return [...zones].sort((a, b) => b.spawns - a.spawns || byRank(a, b))
  return [...zones].sort((a, b) => (a.level ?? NO_LEVEL) - (b.level ?? NO_LEVEL) || byRank(a, b))
}

/** The counters with a mob in this zone, by id. */
export function countersIn(zones: readonly PlanZone[], zone: ZoneShort): Set<string> {
  return new Set(zones.filter((z) => z.short === zone).flatMap((z) => z.targets))
}

/** How many zones and spawn points each counter has, over a plan made for ALL of them. */
export function targetReach(zones: readonly PlanZone[]): Map<string, { zones: number; spawns: number }> {
  const reach = new Map<string, { zones: number; spawns: number }>()
  for (const zone of zones) {
    const here = new Map<string, number>()
    for (const mob of zone.mobs) {
      for (const id of mob.targets) here.set(id, (here.get(id) ?? 0) + mob.spawns)
    }
    for (const [id, spawns] of here) {
      const r = reach.get(id) ?? { zones: 0, spawns: 0 }
      reach.set(id, { zones: r.zones + 1, spawns: r.spawns + spawns })
    }
  }
  return reach
}
