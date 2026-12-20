// shared/tradeskillSellers.ts — the merchants a material's own wiki page lists (`|soldby`, the item
// parser's `soldBy`), as a material's Buy at cell draws them (owner, 2026-12-07, of the Rebreather's
// materials: "do we really have not even 1 location to show for where to buy these? (Also would be
// cool to show closest to walk or port to)"). Pure.
//
// ERA. A row is out of era (hidden under the era setting, and counted, as a material's drops are,
// shared/tradeskillBook.ts `materialDrops`) when the merchant's own mob page is (`mobOutOfEra`), or
// when its zone and the row's own mark say so by the page rule (`layeredVerdict`): a
// `{{ItemWhereRowVel}}` row reads as a page bannered Velious, so its red badge holds until Velious
// ships; any other row goes by its zone. A merchant the player's log has met is in era (owner ruling
// 2026-10-17: the log outranks the tables).
//
// NEAREST FIRST. With the character's zone known, each seller's zone is routed from it by the World
// map's own route (shared/worldMap/route.ts `buildRoute`, one step in that zone, `near`), with the
// character's ports when they are known (routePorts.ts: the spellbook export, else the classes the log
// saw, plus owned clickables), so a long walk is a port where that is cheaper. Sellers are ordered by
// what the route spends (a zone line 1, a port `PORT_COST`); a seller the route cannot reach, or whose
// zone the map does not place, comes after, in the wiki's order. With no zone known, the wiki's order.

import { eraLimited, eraViewOf, zoneHiddenHere, type EraAsk } from './eraView'
import { mobOutOfEra } from './mobEra'
import { wasMet } from './metInLog'
import type { MobEntry } from './mobTypes'
import { layeredVerdict } from './planner/era'
import type { ItemSoldBy } from './types'
import { buildRoute, type RouteInput } from './worldMap/route'
import { PORT_COST, type RoutePort } from './worldMap/routePorts'
import { zoneShortNameFromCatalog } from './zones'

/** The page's row mark as a banner, for the page rule. */
const VELIOUS_TAG = 'Velious'

/** The merchant's mob page, as far as the era rule reads it. */
export type SellerMob = Pick<MobEntry, 'outOfEra' | 'name' | 'page' | 'eraTag'>

/** Is this row out of era for the player today? `mob`: the merchant's own catalog page, when the app knows it. */
export function sellerOutOfEra(row: ItemSoldBy, mob: SellerMob | null): boolean {
  if (wasMet('mobs', row.vendor)) return false
  if (mob !== null && mobOutOfEra(mob)) return true
  return layeredVerdict(row.zone === undefined ? [] : [row.zone], row.velious === true ? VELIOUS_TAG : undefined) === 'out-of-era'
}

/** The era setting over a material's rows: the ones kept, in page order, and how many it left out. */
export function inEraSellers(rows: readonly ItemSoldBy[], eraOnly: EraAsk, mobOf: (row: ItemSoldBy) => SellerMob | null): { kept: ItemSoldBy[]; outOfEra: number } {
  const view = eraViewOf(eraOnly)
  if (!eraLimited(view)) return { kept: [...rows], outOfEra: 0 }
  const kept = rows.filter((row) => !(row.zone !== undefined && zoneHiddenHere(row.zone, view)) && (view.later || !sellerOutOfEra(row, mobOf(row))))
  return { kept, outOfEra: rows.length - kept.length }
}

/** Where the route starts and what it may use: the World map's net, the character's zone and ports. */
export type SellerTravel = Pick<RouteInput, 'adj' | 'open' | 'ports' | 'start'>

/** The way to a seller: the zones from the character's to the seller's, both ends, and how each hop is made. */
export interface SellerTrip {
  /** the zones entered, the character's first; one zone when the seller is where the character stands */
  zones: string[]
  /** legs[i] takes zones[i] to zones[i+1]: a port, or null for a walk (a zone line, a dock, a portal) */
  legs: (RoutePort | null)[]
  /** what the route spends: a walk 1, a port `PORT_COST` */
  cost: number
}

/** One seller with its way there; `trip` null when no zone is known, the map does not place its zone, or the route cannot reach it. */
export interface PlacedSeller {
  row: ItemSoldBy
  trip: SellerTrip | null
}

/** The route from the character's zone to one zone (the World map's `buildRoute`); null when unreachable. */
export function tripTo(travel: SellerTravel, zone: string): SellerTrip | null {
  if (zone === travel.start) return travel.open(zone) ? { zones: [zone], legs: [], cost: 0 } : null
  const route = buildRoute({ ...travel, steps: [{ key: zone, zone, blockers: [], hard: false }], mode: 'near' })
  const via = route.stops.find((s) => s.zone === zone)?.via
  if (via === null || via === undefined) return null
  const legs = route.stops.find((s) => s.zone === zone)?.legs ?? via.slice(1).map(() => null)
  return { zones: via, legs, cost: legs.reduce((sum, leg) => sum + (leg === null ? 1 : PORT_COST), 0) }
}

/** The row's position in /loc order, or null: a `(0, 0)` is the page's placeholder, not a spot (Shadewood Bowstave's rows). */
export function sellerLoc(row: ItemSoldBy): { ns: number; ew: number; z?: number } | null {
  const loc = row.loc
  if (loc === undefined || (loc.y === 0 && loc.x === 0)) return null
  return { ns: loc.y, ew: loc.x, ...(loc.z === undefined ? {} : { z: loc.z }) }
}

/** The map stem of a row's zone, or null when the zone table does not know it. */
export function sellerStem(row: ItemSoldBy): string | null {
  return row.zone === undefined ? null : zoneShortNameFromCatalog(row.zone)
}

/**
 * The sellers, nearest first by the route from the character's zone; with `travel` null (no zone
 * known), the wiki's order with no trips. Ties and the unplaced keep the wiki's order.
 */
export function nearestSellers(rows: readonly ItemSoldBy[], travel: SellerTravel | null): PlacedSeller[] {
  if (travel === null) return rows.map((row) => ({ row, trip: null }))
  const trips = new Map<string, SellerTrip | null>()
  const placed = rows.map((row) => {
    const stem = sellerStem(row)
    if (stem === null) return { row, trip: null }
    if (!trips.has(stem)) trips.set(stem, tripTo(travel, stem))
    return { row, trip: trips.get(stem) ?? null }
  })
  const costOf = (p: PlacedSeller): number => p.trip?.cost ?? Infinity
  return placed.map((p, i) => ({ p, i })).sort((a, b) => costOf(a.p) - costOf(b.p) || a.i - b.i).map(({ p }) => p)
}

const zonesWord = (n: number): string => `${String(n)} zone${n === 1 ? '' : 's'}`

/**
 * How far a seller is, briefly: "your zone", "2 zones", "port to Toxxulia Forest + 1 zone". `zoneName`
 * prints a map stem. Empty when there is no trip.
 */
export function tripText(trip: SellerTrip | null, zoneName: (zone: string) => string): string {
  if (trip === null) return ''
  if (trip.legs.length === 0) return 'your zone'
  const parts: string[] = []
  let walks = 0
  const flush = (): void => {
    if (walks > 0) parts.push(zonesWord(walks))
    walks = 0
  }
  for (const leg of trip.legs) {
    if (leg === null) {
      walks++
      continue
    }
    flush()
    parts.push(`port to ${zoneName(leg.to)}`)
  }
  flush()
  return parts.join(' + ')
}

/** The way spelled out, for the hover: each zone in order, a port leg named with its spell. */
export function tripDetail(trip: SellerTrip, zoneName: (zone: string) => string): string {
  if (trip.legs.length === 0) return 'Where you stand now.'
  const steps = trip.legs.map((leg, i) => (leg === null ? zoneName(trip.zones[i + 1]) : `${leg.spell} to ${zoneName(leg.to)}`))
  return `From ${zoneName(trip.zones[0])}: ${steps.join(', then ')}.`
}
