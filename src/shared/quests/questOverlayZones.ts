// shared/quests/questOverlayZones.ts — how many zones away each overlay row's zone is (plan D30's
// "closest zone" sort). Pure, and kept apart from questOverlay.ts so the overlay window, which only
// reads the rows, never loads the zone tables.
//
// THE ONE ZONE GRAPH THE APP HAS is the map files' labelled zone lines (main/zoneGraph.ts, the Maps
// tab's "closest port" search; shared/zoneTravel.ts `zoneHops` walks it). With no graph (no map
// files found yet), only "here" is known; every other zone sorts by name.

import type { ZoneShort } from '../maps'
import { zoneHops, type ZoneGraph } from '../zoneTravel'
import { zoneEntryFor, zoneShortName } from '../zones'
import type { QuestGraph } from './questGraphTypes'
import type { QuestOverlayRow } from './questOverlay'
import { itemZoneSource } from './questZone'
import type { QuestItemIndex } from './types'

/** How far the overlay's walk looks: a step further away than this sorts by zone name. */
export const QUEST_OVERLAY_MAX_HOPS = 12

/** The player's zone as the catalog spells it (the log may write it another way). */
export function questOverlayHere(zone: string | undefined): string | undefined {
  if (zone === undefined || zone === '') return undefined
  return zoneEntryFor(zone)?.name ?? zone
}

/** A step's zone is the player's `here`: one map stem through the zone table (the hop count's 0, so
 *  "Firiona Vie" is "Tomar's Terrorfields" and "Cabilis East" is "Cabilis"), else the same name. The Quests
 *  tab plan page's This zone (questPlanHere.ts) asks this; the overlay reads the same answer off `hops`. */
export function questZoneHere(zone: string, here: string): boolean {
  const a = zoneShortName(zone)
  const b = zoneShortName(here)
  if (a !== null && b !== null) return a === b
  return zone.trim().toLowerCase() === here.trim().toLowerCase()
}

/** The rows with `hops` set from the player's zone: 0 for the same zone, else the walk's answer. A step of several zones
 *  takes the nearest: its `zone` becomes that one and `zones` lists them nearest first (those out of the walk's reach
 *  last, in the order they came). */
export function withQuestOverlayHops(rows: readonly QuestOverlayRow[], here: string | undefined, graph: ZoneGraph | null): QuestOverlayRow[] {
  const start = zoneShortName(here)
  if (start === null) return rows.map(({ hops: _drop, ...r }) => r)
  const dist: ReadonlyMap<ZoneShort, number> = graph === null ? new Map([[start, 0]]) : zoneHops(graph, start, { maxHops: QUEST_OVERLAY_MAX_HOPS })
  const hopsTo = (zone: string | undefined): number | undefined => {
    const stem = zoneShortName(zone)
    return stem === null ? undefined : stem === start ? 0 : dist.get(stem)
  }
  return rows.map(({ hops: _drop, ...r }) => {
    const zones = r.zones === undefined ? undefined : nearestFirst(r.zones, hopsTo)
    const near = zones === undefined ? r : { ...r, zone: zones[0], zones }
    const d = hopsTo(near.zone)
    return d === undefined ? near : { ...near, hops: d }
  })
}

function nearestFirst(zones: readonly string[], hopsTo: (zone: string) => number | undefined): string[] {
  const far = (z: string): number => hopsTo(z) ?? Number.MAX_SAFE_INTEGER
  return [...zones].sort((a, b) => far(a) - far(b))
}

/** The rows of several zones with `at`: how the item is got in the row's own (nearest) zone, where the step's words name
 *  no source of it there ("Buy Bandages from Klan Smith" while the row says West Freeport). After the hops. */
export function withQuestOverlayAt(rows: readonly QuestOverlayRow[], graph: QuestGraph, items: QuestItemIndex): QuestOverlayRow[] {
  return rows.map((r) => {
    const n = r.zones === undefined ? undefined : graph.byKey.get(r.key)
    const how = n === undefined || r.zone === undefined ? undefined : itemZoneSource(n, r.zone, items)
    return how === undefined ? r : { ...r, at: how }
  })
}
