// shared/worldMap/panel.ts — the World map's side panel rows, render-ready (the no-munging law): the
// route's stops with their steps and the walk between, a zone's neighbours with their counts, the nearest
// zones further on with something ready, the start picker's list. Pure.

import type { LinkKind, WorldNet } from './net'
import { hopPath, hopsFrom, type Route, type RouteStop } from './route'
import { portLegText } from './routePorts'
import type { WorldStep } from './steps'
import { trickLine, type RouteTrick } from './routeTricks'

type Counts = ReadonlyMap<string, { n: number; ready: number }>

export interface StopRow {
  no: number
  zone: string
  name: string
  steps: WorldStep[]
  /** how many of them waited on an earlier stop (or on a step done here first) */
  unlocked: number
  /** the walk from the last stop: zone lines crossed and the zones passed on the way (names) */
  hops: number
  via: string[]
  /** the way from the last stop in words: "2 hops via Najena", "Port: Ring of Lavastorm (ritual) to The
   *  Lavastorm Mountains, then 1 hop"; empty for the first stop at the start */
  travel: string
  /** the port legs taken on the way, in order (the e2e and the drawing read them) */
  ports: string[]
  /** the route's one succor trick, on the stop it is taken on the way to: a short line and its hover */
  trick?: { text: string; why: string }
}

const hopWord = (n: number): string => `${String(n)} ${n === 1 ? 'hop' : 'hops'}`

/** The way from the last stop in words: walks as hops with the zones passed, port legs by name. */
export function stopTravel(st: RouteStop, name: (zone: string) => string): string {
  const via = st.via
  if (via === null) return ''
  const legs = st.legs ?? via.slice(1).map(() => null)
  const parts: string[] = []
  let walkFrom = 0
  const flushWalk = (to: number): void => {
    if (to === walkFrom) return
    const passed = via.slice(walkFrom + 1, to).map(name)
    parts.push(`${hopWord(to - walkFrom)}${passed.length > 0 ? ` via ${passed.join(', ')}` : ''}`)
  }
  legs.forEach((port, i) => {
    if (port === null) return
    flushWalk(i)
    parts.push(portLegText(port, name))
    walkFrom = i + 1
  })
  flushWalk(via.length - 1)
  return parts.join(', then ')
}

export function worldStopRows(route: Route, steps: readonly WorldStep[], net: WorldNet, trick: RouteTrick | null = null): StopRow[] {
  const byKey = new Map(steps.map((s) => [s.key, s]))
  const name = (z: string): string => net.byId.get(z)?.name ?? z
  return route.stops.map((st, i) => ({
    no: i + 1,
    zone: st.zone,
    name: name(st.zone),
    steps: st.steps.flatMap((k) => {
      const s = byKey.get(k)
      return s === undefined ? [] : [s]
    }),
    unlocked: st.steps.filter((k) => route.unlockedBy.has(k)).length,
    hops: st.via === null ? 0 : st.via.length - 1,
    via: st.via === null ? [] : st.via.slice(1, -1).map(name),
    travel: stopTravel(st, name),
    ports: (st.legs ?? []).flatMap((l) => (l === null ? [] : [l.spell])),
    ...(trick?.stop === i ? { trick: trickLine(trick, name) } : {})
  }))
}

export interface NeighbourRow {
  id: string
  name: string
  kind: LinkKind
  n: number
  ready: number
}

/** The zones one zone line away, busiest first, then by name. */
export function worldNeighbours(net: WorldNet, zone: string, counts: Counts): NeighbourRow[] {
  const seen = new Map<string, LinkKind>()
  for (const l of net.links) {
    if (l.a === zone) seen.set(l.b, l.kind)
    else if (l.b === zone) seen.set(l.a, l.kind)
  }
  return [...seen]
    .map(([id, kind]) => ({ id, name: net.byId.get(id)?.name ?? id, kind, n: counts.get(id)?.n ?? 0, ready: counts.get(id)?.ready ?? 0 }))
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
}

export interface FurtherRow {
  id: string
  name: string
  n: number
  ready: number
  hops: number
  /** the first zone on the way */
  via: string
}

/** The nearest zones two or more zone lines away with something ready, at most `max`. */
export function worldFurther(net: WorldNet, zone: string, counts: Counts, o: { open: (z: string) => boolean; max?: number }): FurtherRow[] {
  const hops = hopsFrom(zone, net.adj, o.open)
  return [...hops]
    .filter(([id, h]) => h > 1 && (counts.get(id)?.ready ?? 0) > 0)
    .sort((a, b) => a[1] - b[1] || (net.byId.get(a[0])?.name ?? '').localeCompare(net.byId.get(b[0])?.name ?? ''))
    .slice(0, o.max ?? 5)
    .map(([id, h]) => {
      const path = hopPath(zone, id, net.adj, o.open) ?? [zone, id]
      return { id, name: net.byId.get(id)?.name ?? id, n: counts.get(id)?.n ?? 0, ready: counts.get(id)?.ready ?? 0, hops: h, via: net.byId.get(path[1])?.name ?? path[1] }
    })
}

/** The start picker: every drawn zone A to Z, with how many steps are ready there. */
export function worldStartOptions(net: WorldNet, counts: Counts): { id: string; name: string; ready: number }[] {
  return net.zones.map((z) => ({ id: z.id, name: z.name, ready: counts.get(z.id)?.ready ?? 0 })).sort((a, b) => a.name.localeCompare(b.name))
}

/** The plan's totals: open steps, ready now, zones with steps. */
export function worldTotals(steps: readonly WorldStep[]): { open: number; ready: number; zones: number } {
  return { open: steps.length, ready: steps.filter((s) => s.ready).length, zones: new Set(steps.flatMap((s) => (s.zone === null ? [] : [s.zone]))).size }
}

export interface PlainRows {
  /** the Where to level list's top picks the map draws, best first (the Where to level layer or filter on) */
  picks: { id: string; name: string; best: number }[]
  /** zones where wished items drop, most first, at most `max` (the Wish list layer or filter on) */
  wished: { id: string; name: string; n: number }[]
  /** zones the search and the zone filters keep */
  shown: number
}

/** The side panel with Plan quests off: the layers' best zones to go to, and how many zones the filters keep. */
export function worldPlainRows(net: WorldNet, o: { wish?: ReadonlyMap<string, readonly unknown[]>; level?: ReadonlyMap<string, { best?: number }>; dim: ReadonlySet<string>; max?: number }): PlainRows {
  const name = (z: string): string => net.byId.get(z)?.name ?? z
  const picks = [...(o.level ?? [])]
    .flatMap(([id, l]) => (l.best === undefined || !net.byId.has(id) ? [] : [{ id, name: name(id), best: l.best }]))
    .sort((a, b) => a.best - b.best)
  const wished = [...(o.wish ?? [])]
    .flatMap(([id, list]) => (list.length === 0 || !net.byId.has(id) ? [] : [{ id, name: name(id), n: list.length }]))
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
    .slice(0, o.max ?? 8)
  return { picks, wished, shown: net.zones.filter((z) => !o.dim.has(z.id)).length }
}
