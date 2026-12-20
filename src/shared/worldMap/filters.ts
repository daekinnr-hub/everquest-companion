// shared/worldMap/filters.ts — what the World map shows, narrowed by the player (owner, 2026-12-04: "we need
// more filter options to display stuff on the overlay map"; then "the world map filters appear to relate
// mainly to plan/quests, which are useless if they are not planning a quest"). Pure.
//
// Two groups. ZONE filters work with no plan at all: they set zones aside (drawn faint) and, while the
// plan's steps are drawn, drop the steps in those zones. QUEST filters narrow the plan's steps only, and
// count only while the Plan quests chip is on. The bubbles keep their size and spot either way (the layout
// reads every open step), so the map does not jump while the player types:
//   search      every word in a zone's name, or (Plan quests on) in a step's text (its line, NPC, zone,
//               quests, what it lacks); with the Wish list on, a wished item's name finds its zones
//   level       zones whose typical level band (the Leveling tab's) meets the range; a zone with too
//               little level data (most cities) is never set aside, and neither is a step with no zone
//   types       city, outdoor, dungeon, plane (none picked: every type)
//   expansions  the Maps tab's Era chip (`eraView.ts`): a zone of a release it leaves out is set aside
//   wish        only zones where an item on the wish list drops
//   good        only zones good to level in now: on your level, or a Where to level top pick
//   ports       only zones a druid or a wizard port lands in (ports.ts; the classes picked)
//   kinds       hand in, kill, loot or buy, talk, combine, other (none picked: every kind)
//   ready       only the steps ready now
//   quests      only these plan quests (none picked, or none still in the plan: every quest)

import type { ZoneLevelBand } from '../zoneLevels'
import { zoneEntryFromCatalog } from '../zones'
import { WORLD_MIN_EVIDENCE, type LevelHere, type WishHere } from './layers'
import { PORT_CLASSES, hasPort, type PortClass, type PortsHere } from './ports'
import type { WorldStep, WorldStepKind } from './steps'

export const WORLD_STEP_KINDS: readonly WorldStepKind[] = ['hand', 'kill', 'item', 'talk', 'combine', 'other']

export const STEP_KIND_LABEL: Readonly<Record<WorldStepKind, string>> = { hand: 'Hand in', kill: 'Kill', item: 'Loot or buy', talk: 'Talk', combine: 'Combine', other: 'Other' }

export type ZoneType = 'city' | 'outdoor' | 'dungeon' | 'plane'

export const ZONE_TYPES: readonly ZoneType[] = ['city', 'outdoor', 'dungeon', 'plane']

export const ZONE_TYPE_LABEL: Readonly<Record<ZoneType, string>> = { city: 'City', outdoor: 'Outdoor', dungeon: 'Dungeon', plane: 'Plane' }



/** The level fields' bounds. */
export const LEVEL_RANGE = [1, 70] as const

export interface WorldFilter {
  q: string
  kinds: WorldStepKind[]
  ready: boolean
  quests: string[]
  /** zone level range ends; null = open */
  lo: number | null
  hi: number | null
  types: ZoneType[]
  wish: boolean
  good: boolean
  /** zones a port of these classes lands in */
  ports: PortClass[]
}

export const NO_WORLD_FILTER: WorldFilter = { q: '', kinds: [], ready: false, quests: [], lo: null, hi: null, types: [], wish: false, good: false, ports: [] }

function level(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null
  return Math.min(LEVEL_RANGE[1], Math.max(LEVEL_RANGE[0], Math.round(v)))
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** The strings of `v` that are in `known`, each once. */
const known = <T extends string>(v: unknown, list: readonly T[]): T[] => [...new Set(strings(v).filter((k): k is T => (list as readonly string[]).includes(k)))]

/** The stored filter read back; anything that does not read is off. */
export function readWorldFilter(v: unknown): WorldFilter {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return NO_WORLD_FILTER
  const r = v as Record<string, unknown>
  return {
    q: typeof r.q === 'string' ? r.q.slice(0, 80) : '',
    kinds: known(r.kinds, WORLD_STEP_KINDS),
    ready: r.ready === true,
    quests: [...new Set(strings(r.quests))],
    lo: level(r.lo),
    hi: level(r.hi),
    types: known(r.types, ZONE_TYPES),
    wish: r.wish === true,
    good: r.good === true,
    ports: known(r.ports, PORT_CLASSES)
  }
}

/** A level field's text as a level end (blank: open). */
export const levelEnd = (text: string): number | null => (text.trim() === '' ? null : level(Number(text)))

/** The range the player means: ends in order. */
function range(f: WorldFilter): [number, number] | null {
  if (f.lo === null && f.hi === null) return null
  const a = f.lo ?? LEVEL_RANGE[0]
  const b = f.hi ?? LEVEL_RANGE[1]
  return a <= b ? [a, b] : [b, a]
}

/** "Around my level": the range a few levels either side of it. */
export function aroundLevel(lvl: number, by = 5): { lo: number; hi: number } {
  return { lo: Math.max(LEVEL_RANGE[0], lvl - by), hi: Math.min(LEVEL_RANGE[1], lvl + by) }
}

/** The zone types the drawn zones have, in the filter's order: only those get a chip. */
export function worldZoneTypes(zones: readonly { type: ZoneType }[]): ZoneType[] {
  const types = new Set(zones.map((z) => z.type))
  return ZONE_TYPES.filter((t) => types.has(t))
}

/** Good to level in now: on your level, or one of the Where to level list's top picks. */
export const goodToLevel = (l: LevelHere | undefined): boolean => l !== undefined && (l.fit === 'even' || l.best !== undefined)

const words = (q: string): string[] => q.toLowerCase().split(/\s+/).filter((w) => w !== '')
const hasAll = (text: string, ws: readonly string[]): boolean => ws.every((w) => text.includes(w))

/** The plan quests a filter still names (a quest taken off the plan no longer narrows anything). */
function questsIn(f: WorldFilter, plan: readonly string[]): Set<string> {
  return new Set(f.quests.filter((q) => plan.includes(q)))
}

/** How many zone filters are on (the search box shows itself). */
function zoneFilterCount(f: WorldFilter): number {
  return Number(range(f) !== null) + Number(f.types.length > 0) + Number(f.wish) + Number(f.good) + Number(f.ports.length > 0)
}

/** How many quest filters are on, counting a plan quest only while it is in the plan. */
function questFilterCount(f: WorldFilter, plan: readonly string[]): number {
  return Number(f.kinds.length > 0) + Number(f.ready) + Number(questsIn(f, plan).size > 0)
}

/** How many filters in the Filters popover are on; the quest filters count only while Plan quests is on. */
export function worldFilterCount(f: WorldFilter, plan: readonly string[], planOn: boolean): number {
  return zoneFilterCount(f) + (planOn ? questFilterCount(f, plan) : 0)
}

/** Any filter on, the search included. */
export const worldFilterOn = (f: WorldFilter, plan: readonly string[], planOn: boolean): boolean => words(f.q).length > 0 || worldFilterCount(f, plan, planOn) > 0

/** The step kinds the plan has, in the filter's order: only those get a chip. */
export function worldKindsPresent(steps: readonly WorldStep[]): WorldStepKind[] {
  const has = new Set(steps.map((s) => s.kind))
  return WORLD_STEP_KINDS.filter((k) => has.has(k))
}

/** Zone stem -> its typical level band, for the zones the catalog knows well enough (the Where to level floor). */
export function worldBandsByStem(bands: ReadonlyMap<string, ZoneLevelBand>): Map<string, ZoneLevelBand> {
  const out = new Map<string, ZoneLevelBand>()
  for (const [name, band] of bands) {
    const stem = zoneEntryFromCatalog(name)?.short
    if (stem !== undefined && band.n >= WORLD_MIN_EVIDENCE && !out.has(stem)) out.set(stem, band)
  }
  return out
}

export interface FilterZone {
  id: string
  name: string
  /** city, outdoor, dungeon, plane (net.ts `zoneTypeOf`: the map's own marks) */
  type: ZoneType
}

export interface FilterCtx {
  plan: readonly string[]
  questName: (page: string) => string
  /** every drawn zone */
  zones: readonly FilterZone[]
  /** zone stem -> typical level band (worldBandsByStem); needed only while a level range is set */
  bands?: ReadonlyMap<string, ZoneLevelBand>
  /** the wished items per zone (the Wish list layer's data): searched, and read by "On my wish list" */
  wish?: ReadonlyMap<string, readonly WishHere[]>
  /** the Where to level verdict per zone; "Good to level now" narrows nothing without it (no level yet) */
  levels?: ReadonlyMap<string, LevelHere>
  /** the druid and wizard ports per zone; a port filter narrows nothing until the table arrives */
  ports?: ReadonlyMap<string, PortsHere>
  /** the Maps tab's Era chip leaves this zone's release out (by the zone's name); absent while every box is ticked */
  leftOut?: (zoneName: string) => boolean
}

export interface WorldFiltered {
  steps: WorldStep[]
  /** zones the search or a zone filter set aside: drawn dim */
  dim: Set<string>
  /** any filter on that narrows the steps */
  on: boolean
}

function stepText(s: WorldStep, ctx: FilterCtx, zoneName: ReadonlyMap<string, string>): string {
  const zone = s.zone === null ? '' : (zoneName.get(s.zone) ?? '')
  return [s.verb, s.npc ?? '', s.zoneName ?? '', zone, ...s.quests.map(ctx.questName), ...s.lacks].join('\n').toLowerCase()
}

function levelOk(zone: string, r: [number, number] | null, bands: ReadonlyMap<string, ZoneLevelBand> | undefined): boolean {
  if (r === null) return true
  const b = bands?.get(zone)
  return b === undefined || (b.typical[1] >= r[0] && b.typical[0] <= r[1])
}

interface ZoneRules {
  types: ReadonlySet<ZoneType>
  wish: boolean
  good: boolean
  ports: readonly PortClass[]
}

/** A drawn zone against the wish list, port and leveling filters (the layers' data). */
function layerFits(id: string, x: ZoneRules, ctx: FilterCtx): boolean {
  if (x.wish && (ctx.wish?.get(id)?.length ?? 0) === 0) return false
  if (x.ports.length > 0 && !hasPort(ctx.ports?.get(id), x.ports)) return false
  return !x.good || goodToLevel(ctx.levels?.get(id))
}

/** A drawn zone against the type filter and the Era chip, then the layers'. */
function zoneFits(z: FilterZone, x: ZoneRules, ctx: FilterCtx): boolean {
  if (x.types.size > 0 && !x.types.has(z.type)) return false
  if (ctx.leftOut?.(z.name) === true) return false
  return layerFits(z.id, x, ctx)
}

/** The zone filters as one test of a zone stem. A zone the map does not draw is tested on its level only. */
function zoneRule(f: WorldFilter, ctx: FilterCtx): ((zone: string) => boolean) | null {
  const r = range(f)
  const x: ZoneRules = { types: new Set(f.types), wish: f.wish, good: f.good && ctx.levels !== undefined, ports: ctx.ports === undefined ? [] : f.ports }
  if (r === null && x.types.size === 0 && ctx.leftOut === undefined && !x.wish && !x.good && x.ports.length === 0) return null
  const byId = new Map(ctx.zones.map((z) => [z.id, z]))
  return (zone) => {
    const z = byId.get(zone)
    return levelOk(zone, r, ctx.bands) && (z === undefined || zoneFits(z, x, ctx))
  }
}

/** The zones the search or the zone filters set aside, given the zones that kept a step. */
function dimmed(ctx: FilterCtx, ws: readonly string[], keep: ((zone: string) => boolean) | null, hit: ReadonlySet<string>): Set<string> {
  const dim = new Set<string>()
  for (const z of ctx.zones) {
    const named = hasAll(z.name.toLowerCase(), ws) || (ctx.wish?.get(z.id) ?? []).some((w) => hasAll(w.item.toLowerCase(), ws))
    if ((keep !== null && !keep(z.id)) || (ws.length > 0 && !named && !hit.has(z.id))) dim.add(z.id)
  }
  return dim
}

/** The steps the filters keep, and the zones they dim. Pass no steps while Plan quests is off. */
export function filterWorld(steps: readonly WorldStep[], f: WorldFilter, ctx: FilterCtx): WorldFiltered {
  const ws = words(f.q)
  const keep = zoneRule(f, ctx)
  const qs = questsIn(f, ctx.plan)
  const kinds = new Set(f.kinds)
  if (ws.length === 0 && keep === null && qs.size === 0 && kinds.size === 0 && !f.ready) return { steps: [...steps], dim: new Set(), on: false }
  const zoneName = new Map(ctx.zones.map((z) => [z.id, z.name]))
  const kept = steps.filter(
    (s) =>
      (kinds.size === 0 || kinds.has(s.kind)) &&
      (!f.ready || s.ready) &&
      (qs.size === 0 || s.quests.some((q) => qs.has(q))) &&
      (s.zone === null || keep === null || keep(s.zone)) &&
      (ws.length === 0 || hasAll(stepText(s, ctx, zoneName), ws))
  )
  const hit = new Set(kept.flatMap((s) => (s.zone === null ? [] : [s.zone])))
  return { steps: kept, dim: dimmed(ctx, ws, keep, hit), on: true }
}
