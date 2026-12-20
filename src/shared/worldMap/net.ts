// shared/worldMap/net.ts — the World map's zones and zone lines: the app's zone graph (main/zoneGraph.ts,
// every map pack's labelled seams) read once, era-gated, folded to one link per pair of zones. Pure.
//
// DIRECTION IS KEPT FOR THE ROUTE, NOT FOR THE DRAWING. A seam is two-way unless its label says it is
// a door with no way back (`oneWayExit`: `(click`, `(portal`); the route never walks out of the Plane
// of Hate through Oasis's click. The drawing shows one line per pair.

import type { ZoneEntry, ZoneEra } from '../zones'
import { ZONES } from '../zones'
import { oneWayExit, type ZoneGraph } from '../zoneTravel'
import { AREA, BESIDE, OFFSHORE, POSTER } from './data'
import { isFirepot, seamRule as fixRule } from '../seamFixes'
import type { ZoneType } from './filters'
import { zoneMark } from './layout'

/** walk, dock (a translocator NPC where the boats were), portal */
export type LinkKind = 'w' | 'd' | 'p'

export interface WorldZone {
  id: string
  name: string
  kunark: boolean
  city: boolean
  /** city, outdoor, dungeon or plane, for the zone type filter (`zoneTypeOf`) */
  type: ZoneType
  /** the expansion the zone shipped in (zones.ts); every drawn zone states one (zoneInEra needs it) */
  era?: ZoneEra
}

export interface WorldLink {
  a: string
  b: string
  kind: LinkKind
  /** a firepot of Timorous Deep's portal room: twelve lines over the whole map, so drawn only for a zone under the pointer */
  quiet?: true
}

/** One way out of a zone, for the route: where, how, and what it costs (a dock costs two). */
export interface WorldHop {
  to: string
  kind: LinkKind
  cost: number
}

export interface WorldNet {
  zones: WorldZone[]
  byId: ReadonlyMap<string, WorldZone>
  links: WorldLink[]
  /** directed: `adj.get(a)` are the zones you can step into from `a` */
  adj: ReadonlyMap<string, readonly WorldHop[]>
}

/** A zone's type for the filter: the map's own marks (a water zone is outdoor). Here, not in filters.ts,
 *  because the marks read the poster tables and filters.ts is shared with the Factions tab (`aroundLevel`). */
export function zoneTypeOf(id: string, city: boolean): ZoneType {
  const m = zoneMark(id, city)
  return m === 'city' || m === 'dungeon' || m === 'plane' ? m : 'outdoor'
}

export type PlacementKind = 'poster' | 'area' | 'offshore' | 'beside'

/** How a zone is placed on the sheet, or null when no table places it (it is not drawn). */
export function placementOf(id: string): PlacementKind | null {
  if (POSTER[id] !== undefined) return 'poster'
  if (AREA[id] !== undefined) return 'area'
  if (OFFSHORE[id] !== undefined) return 'offshore'
  return BESIDE[id] !== undefined ? 'beside' : null
}

const RANK: Readonly<Record<LinkKind, number>> = { w: 0, d: 1, p: 2 }
const COST: Readonly<Record<LinkKind, number>> = { w: 1, d: 2, p: 1 }

function kindOf(kind: string): LinkKind {
  return kind === 'walk' ? 'w' : kind === 'translocator' ? 'd' : 'p'
}

/** The packs' seams that are no zone line in EQ Legends (shared/seamFixes.ts: Timorous Deep's old boat
 *  stops, Veeshan's Peak's click-out), or the kind a kept Timorous dock takes; null keeps the seam as stated.
 *  main/zoneGraph.ts applies the same table before the graph reaches here; this keeps a raw graph honest too. */
function seamRule(a: string, b: string): 'drop' | LinkKind | null {
  const rule = fixRule(a, b)
  return rule === null || rule === 'drop' ? rule : kindOf(rule)
}

function zonesOf(inEra: (e: ZoneEntry) => boolean): WorldZone[] {
  return ZONES.filter((e) => inEra(e) && placementOf(e.short) !== null).map((e) => ({
    id: e.short,
    name: e.name.replace(/^The /, ''),
    kunark: e.era === 'kunark',
    city: e.city === true,
    type: zoneTypeOf(e.short, e.city === true),
    ...(e.era === undefined ? {} : { era: e.era })
  }))
}

interface Acc {
  links: Map<string, WorldLink>
  adj: Map<string, Map<string, WorldHop>>
}

function addHop(acc: Acc, from: string, to: string, kind: LinkKind): void {
  let m = acc.adj.get(from)
  if (m === undefined) acc.adj.set(from, (m = new Map<string, WorldHop>()))
  const held = m.get(to)
  if (held === undefined || RANK[kind] < RANK[held.kind]) m.set(to, { to, kind, cost: COST[kind] })
}

function addLink(acc: Acc, { a, b, kind, quiet }: WorldLink): void {
  const key = a < b ? `${a}|${b}` : `${b}|${a}`
  const held = acc.links.get(key)
  if (held === undefined || RANK[kind] < RANK[held.kind]) acc.links.set(key, { a: a < b ? a : b, b: a < b ? b : a, kind, ...(quiet === true ? { quiet } : {}) })
}

/** The hover of each zone the firepots touch: Timorous Deep names the cities, a city names the room. Empty with no graph. */
export function firepotTitles(net: Pick<WorldNet, 'links' | 'byId'>): ReadonlyMap<string, string> {
  const out = new Map<string, string>()
  const cities: string[] = []
  for (const l of net.links) {
    if (l.quiet !== true) continue
    const city = l.a === 'timorous' ? l.b : l.a
    cities.push(net.byId.get(city)?.name ?? city)
    out.set(city, "Timorous Deep's portal room brings you here, one way")
  }
  if (cities.length > 0) out.set('timorous', `Underwater portal room, one way to ${cities.sort((a, b) => a.localeCompare(b)).join(', ')}`)
  return out
}

/** The World map's zones (in era, placed) and the links between them. With no graph: zones, no links. */
export function worldNet(graph: ZoneGraph | null, inEra: (e: ZoneEntry) => boolean): WorldNet {
  const zones = zonesOf(inEra)
  const byId = new Map(zones.map((z) => [z.id, z]))
  const acc: Acc = { links: new Map(), adj: new Map() }
  for (const [from, exits] of graph ?? []) {
    if (!byId.has(from)) continue
    for (const e of exits) {
      if (e.zone === from || !byId.has(e.zone)) continue
      const rule = seamRule(from, e.zone)
      if (rule === 'drop') continue
      const kind = rule ?? kindOf(e.kind)
      const firepot = isFirepot(from, e.zone)
      addLink(acc, { a: from, b: e.zone, kind, ...(firepot ? { quiet: true } : {}) })
      addHop(acc, from, e.zone, kind)
      if (!firepot && !oneWayExit(e)) addHop(acc, e.zone, from, kind)
    }
  }
  const adj = new Map([...acc.adj].map(([k, m]) => [k, [...m.values()]]))
  return { zones, byId, links: [...acc.links.values()], adj }
}
