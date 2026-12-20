// mobs/MobMapDoor.tsx — the mob page's way to the Maps tab (owner, 2026-12-16, on Arch Inspector Nibi`zi's page: "i
// need to be able to go from this page to the map, and also, can we show that widget we already have, the mini map,
// and the location of this mob?").
//
// "SHOW ON MAP ›" IS THE ROUTER'S OWN DOOR. With a pin the Maps tab would draw, it is `appRouting.openMapAt`: the Zone
// map opens with the mob's pin ringed and centred, as the Tradeskills merchants', the quest NPC panel's and the
// Faction Planner's links do (maps/mapFocus.ts). With no pin (the page states no loc, or names several zones), it is
// `openMapZone`: the zone alone. No zone the zone table resolves, no link.
//
// THE MINIMAP IS LAZY (MobPageMap.tsx): its module, and the map canvas with it, load only when there is a zone to draw.

import { lazy, Suspense, useMemo, type JSX } from 'react'
import type { MobEntry, MobKnowledge } from '@shared/types'
import type { ZoneShort } from '@shared/maps'
import { mobMapSpot, type MapFocus, type MobMapSpot } from '../maps/mapFocus'
import { useMapsEra } from '../maps/useMapData'
import { MOB_CATALOG } from './mobSearch'
import { mobRowFor } from './mobNameIndex'

const LazyMobPageMap = lazy(() => import('./MobPageMap'))

/** The page's two map doors, as its host routes them. */
export interface MobMapDoors {
  onOpenMapZone?: ((zone: ZoneShort) => void) | undefined
  onOpenMapAt?: ((focus: MapFocus) => void) | undefined
}

export interface MobMapDoor {
  /** where the map is, the mob's sidebar row there and its pin; null when no zone can be named */
  spot: MobMapSpot | null
  /** the catalog row the spot was read from */
  entry: MobEntry | undefined
  /** "Show on map ›": the pin when there is one, else the zone; undefined when the host routes neither */
  onShow: (() => void) | undefined
}

/** The spot and the door for this page: its catalog row (pinned, or found by name and page), its zone line's zone. */
export function useMobMapDoor(mob: string, pinned: MobEntry | undefined, data: MobKnowledge | null, doors: MobMapDoors): MobMapDoor {
  const eraOnly = useMapsEra()
  const page = data?.page
  const zone = data?.zone
  const entry = useMemo(() => pinned ?? mobRowFor(mob, MOB_CATALOG, page), [pinned, mob, page])
  const spot = useMemo(() => mobMapSpot(entry, zone, eraOnly), [entry, zone, eraOnly])
  return { spot, entry, onShow: showDoor(spot, doors) }
}

/** The pin when the Maps tab draws one and the host routes `openMapAt`, else the zone; undefined with neither. */
function showDoor(spot: MobMapSpot | null, { onOpenMapAt, onOpenMapZone }: MobMapDoors): (() => void) | undefined {
  if (spot === null) return undefined
  const focus = spot.focus
  if (focus !== null && onOpenMapAt !== undefined) return () => onOpenMapAt(focus)
  if (onOpenMapZone === undefined) return undefined
  return () => onOpenMapZone(spot.zone)
}

/** The zone line's "Show on map ›": only when no minimap is drawn, whose own link says it (review 2026-12-16: the page
 *  showed it twice). */
export function zoneLineShow(door: MobMapDoor, shown: boolean): (() => void) | undefined {
  return shown && door.spot !== null ? undefined : door.onShow
}

/** The minimap under the spawn line, loaded on first use; nothing while it loads or when there is no zone. */
export function MobMapSlot({ door, shown }: { door: MobMapDoor; shown: boolean }): JSX.Element | null {
  if (!shown || door.spot === null) return null
  return (
    <Suspense fallback={null}>
      <LazyMobPageMap spot={door.spot} entry={door.entry} onShow={door.onShow} />
    </Suspense>
  )
}
