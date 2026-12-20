// shared/worldMap/scene.ts — what the World map's layers draw, worked out here so the renderer only
// projects (the no-munging law): which zone is a bubble or a dot and in what order, what each wears (stop
// numbers, the ready arc, the layers' marks), which names want a label, the land and the words for the
// era, the terrain sites and the ground the Ink symbols keep clear of. Pure.

import { CONTINENT_LABELS, ISLES, LAKES, LAND, PATCHES, REGIONS, SEAS, type Isle, type Lake, type Land, type Terrain } from './data'
import { terrainOf, type Placed, type WorldLayout } from './layout'
import type { LevelHere, WishHere } from './layers'
import type { PortsHere } from './ports'
import type { VoidlingSpot } from '../voidlings'
import type { ItemPortsHere } from './itemPorts'
import type { WorldLink, WorldNet, WorldZone } from './net'
import type { Route, RouteStop } from './route'
import { portLegText, type PortMark, type RoutePort } from './routePorts'

/** The land for the era: Kunark's coast, isles and lakes only once Kunark is in. */
export function worldLand(kunark: boolean): { continents: Land[]; isles: Isle[]; lakes: Lake[]; patches: typeof PATCHES } {
  return {
    continents: LAND.filter((l) => kunark || l.kunark !== true),
    isles: ISLES.filter((e) => kunark || e.kunark !== true),
    lakes: LAKES.filter((l) => kunark || l.kunark !== true),
    patches: PATCHES.filter((p) => kunark || p[2] < 680)
  }
}

/** The words on the water and land: a sea or lake that is a drawn zone is named by its bubble instead. */
export function worldWords(kunark: boolean, shown: ReadonlySet<string>): { seas: typeof SEAS; lakes: Lake[]; continents: typeof CONTINENT_LABELS } {
  return {
    seas: SEAS.filter((s) => s.zone === undefined || !shown.has(s.zone)),
    lakes: LAKES.filter((l) => (kunark || l.kunark !== true) && l.r[0] > 20 && (l.zone === undefined || !shown.has(l.zone))),
    continents: CONTINENT_LABELS.filter((c) => kunark || c.kunark !== true)
  }
}

export interface ZoneDraw {
  zone: WorldZone
  p: Placed
  n: number
  ready: number
  /** the region's colour */
  region: string
  /** route stop numbers in this zone */
  stops: number[]
  /** on the route, a neighbour of the hovered zone, selected or where you start: its dot's name shows */
  lit: boolean
  sel: boolean
  start: boolean
  /** the filters set it aside: drawn faint, no label */
  dim: boolean
  wish?: readonly WishHere[]
  level?: LevelHere
  /** the Ports layer: the druid and wizard ports that land here */
  ports?: PortsHere
  /** the Clickables and Consumables layers: the item ports that land here (the kinds whose chip is on) */
  items?: ItemPortsHere
  /** the Voidlings layer: the raid voidling that stands here */
  voidling?: VoidlingSpot
  /** the Ports layer: Timorous Deep's portal room or a city it reaches, the mark's hover (net.ts `firepotTitles`) */
  firepot?: string
  /** where you are bound: the mark's hover */
  bind?: string
}

export interface BigLabel {
  id: string
  name: string
  sub: string
  ok: boolean
  hot: boolean
}

export interface MinorLabel {
  id: string
  name: string
  lit: boolean
  hot: boolean
}

export interface SceneInput {
  net: WorldNet
  layout: WorldLayout
  counts: ReadonlyMap<string, { n: number; ready: number }>
  regions: ReadonlyMap<string, number>
  route: Route | null
  sel: string | null
  hover: string | null
  start: string | null
  k: number
  /** zones the filters set aside (filters.ts) */
  dim?: ReadonlySet<string>
  wish?: ReadonlyMap<string, readonly WishHere[]>
  level?: ReadonlyMap<string, LevelHere>
  ports?: ReadonlyMap<string, PortsHere>
  items?: ReadonlyMap<string, ItemPortsHere>
  voidlings?: ReadonlyMap<string, VoidlingSpot>
  firepots?: ReadonlyMap<string, string>
  bind?: { zone: string; title: string }
}

export interface Scene {
  /** small first, so big bubbles draw on top */
  zones: ZoneDraw[]
  /** biggest first: the label placer reserves them in this order */
  bigs: BigLabel[]
  /** hovered, then lit, then the rest */
  minors: MinorLabel[]
  /** the hovered zone and its neighbours */
  near: Set<string>
}

function routeZones(route: Route | null): { on: Set<string>; stops: Map<string, number[]> } {
  const on = new Set<string>()
  const stops = new Map<string, number[]>()
  route?.stops.forEach((s, i) => {
    stops.set(s.zone, [...(stops.get(s.zone) ?? []), i + 1])
    for (const z of s.via ?? [s.zone]) on.add(z)
    on.add(s.zone)
  })
  return { on, stops }
}

/** The marks that are a place's own: the portal room and your bind point. */
function placeMarksOf(id: string, inp: SceneInput): Pick<ZoneDraw, 'firepot' | 'bind'> {
  const firepot = inp.firepots?.get(id)
  return { ...(firepot === undefined ? {} : { firepot }), ...(inp.bind?.zone === id ? { bind: inp.bind.title } : {}) }
}

/** The optional layers' marks a zone wears. */
function marksOf(id: string, inp: SceneInput): Pick<ZoneDraw, 'wish' | 'level' | 'ports' | 'items' | 'voidling'> {
  const wish = inp.wish?.get(id)
  const level = inp.level?.get(id)
  const ports = inp.ports?.get(id)
  const items = inp.items?.get(id)
  const voidling = inp.voidlings?.get(id)
  return { ...(wish === undefined ? {} : { wish }), ...(level === undefined ? {} : { level }), ...(ports === undefined ? {} : { ports }), ...(items === undefined ? {} : { items }), ...(voidling === undefined ? {} : { voidling }) }
}

function draw(z: WorldZone, inp: SceneInput, x: { on: ReadonlySet<string>; stops: ReadonlyMap<string, number[]>; near: ReadonlySet<string> }): ZoneDraw {
  const c = inp.counts.get(z.id) ?? { n: 0, ready: 0 }
  return {
    zone: z,
    p: inp.layout.pos[z.id],
    n: c.n,
    ready: c.ready,
    region: REGIONS[inp.regions.get(z.id) ?? 3].color,
    stops: x.stops.get(z.id) ?? [],
    lit: x.on.has(z.id) || x.near.has(z.id) || inp.sel === z.id || inp.start === z.id,
    sel: inp.sel === z.id,
    start: inp.start === z.id,
    dim: inp.dim?.has(z.id) === true,
    ...marksOf(z.id, inp),
    ...placeMarksOf(z.id, inp)
  }
}

export function worldScene(inp: SceneInput): Scene {
  const near = new Set<string>(inp.hover === null ? [] : [inp.hover, ...(inp.net.adj.get(inp.hover) ?? []).map((h) => h.to)])
  for (const l of inp.net.links) if (l.a === inp.hover || l.b === inp.hover) near.add(l.a === inp.hover ? l.b : l.a)
  const rz = routeZones(inp.route)
  const zones = inp.net.zones.filter((z) => inp.layout.pos[z.id] !== undefined).map((z) => draw(z, inp, { ...rz, near }))
  zones.sort((a, b) => a.p.r - b.p.r)
  const bigs = zones
    .filter((z) => z.n > 0 && !z.dim)
    .map((z) => ({ id: z.zone.id, name: z.zone.name, sub: `${String(z.ready)} of ${String(z.n)} ready`, ok: z.ready > 0, hot: near.has(z.zone.id) || z.sel }))
    .sort((a, b) => (inp.layout.pos[b.id]?.r ?? 0) - (inp.layout.pos[a.id]?.r ?? 0))
  const minors = zones
    .filter((z) => z.n === 0 && (z.dim ? z.zone.id === inp.hover || z.sel : z.lit || inp.k >= 1.6))
    .map((z) => ({ id: z.zone.id, name: z.zone.name, lit: z.lit, hot: z.zone.id === inp.hover || z.sel }))
    .sort((a, b) => Number(b.hot) - Number(a.hot) || Number(b.lit) - Number(a.lit))
  return { zones, bigs, minors, near }
}

/** A port leg of the route as the map draws it: a dotted line from where it is cast to its landing, its mark
 *  (D, W, C) at the middle, the hover in the stop list's words. */
export interface PortLegDraw {
  key: string
  x1: number
  y1: number
  x2: number
  y2: number
  mark: PortMark
  title: string
}

/** The route's drawing: the walked hops as one path (a port leg breaks it), and the port legs apart. */
export function routeDrawing(stops: readonly RouteStop[], pos: Readonly<Record<string, Placed>>, name: (zone: string) => string): { d: string; ports: PortLegDraw[] } {
  const f = (v: number): string => v.toFixed(1)
  const ports: PortLegDraw[] = []
  let d = ''
  let pen: string | null = null
  const hop = (a: string, b: string, leg: RoutePort | null): void => {
    const p = pos[a]
    const q = pos[b]
    if (p === undefined || q === undefined) return
    if (leg !== null) {
      ports.push({ key: `${String(ports.length)}|${a}|${b}`, x1: p.x, y1: p.y, x2: q.x, y2: q.y, mark: leg.mark, title: portLegText(leg, name) })
      return
    }
    if (pen !== a) d += `M${f(p.x)} ${f(p.y)}`
    d += `L${f(q.x)} ${f(q.y)}`
    pen = b
  }
  for (const s of stops) {
    const via = s.via ?? [s.zone]
    if (d === '' && ports.length === 0 && via.length === 1 && pos[via[0]] !== undefined) {
      d = `M${f(pos[via[0]].x)} ${f(pos[via[0]].y)}`
      pen = via[0]
    }
    for (let i = 1; i < via.length; i++) hop(via[i - 1], via[i], s.legs?.[i - 1] ?? null)
  }
  return { d, ports }
}

/** Each drawn zone's ground at its poster spot (the Painted and Ink terrain). */
export function worldSites(net: WorldNet, layout: WorldLayout): { x: number; y: number; t: Terrain }[] {
  return net.zones.flatMap((z) => {
    const t = terrainOf(z.id, z.name)
    const h = layout.homes.get(z.id)
    return t === null || h === undefined ? [] : [{ x: h[0], y: h[1], t }]
  })
}

/** What the Ink symbols keep clear of, in poster units: bubbles and dots, each bubble's label block, links. */
export function worldKeepClear(net: WorldNet, layout: WorldLayout, counts: ReadonlyMap<string, { n: number }>): { circles: [number, number, number][]; boxes: [number, number, number, number][]; segs: [number, number, number, number][] } {
  const { s, ox, oy } = layout.sheet
  const toS = (p: Placed): [number, number] => [(p.x - ox) / s, (p.y - oy) / s]
  const circles: [number, number, number][] = []
  const boxes: [number, number, number, number][] = []
  for (const z of net.zones) {
    const p = layout.pos[z.id]
    if (p === undefined) continue
    const [cx, cy] = toS(p)
    const big = (counts.get(z.id)?.n ?? 0) > 0
    circles.push([cx, cy, (big ? p.r + 4 : 6) / s])
    if (big) {
      const w = (z.name.length * 3.4 + 2) / s
      boxes.push([cx - w, cy + (p.r + 4) / s, cx + w, cy + (p.r + 30) / s])
    }
  }
  const segs = net.links.flatMap((l: WorldLink) => {
    const a = layout.pos[l.a]
    const b = layout.pos[l.b]
    return a === undefined || b === undefined ? [] : [[...toS(a), ...toS(b)] as [number, number, number, number]]
  })
  return { circles, boxes, segs }
}
