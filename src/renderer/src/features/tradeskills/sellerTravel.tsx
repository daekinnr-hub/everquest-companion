// tradeskills/sellerTravel.tsx — what a material's wiki sellers are ordered by (shared/tradeskillSellers.ts,
// owner 2026-12-07: "closest to walk or port to"): the World map's own route inputs, worked out once per
// panel and handed down. Where the character stands (the `character` module's zone), the zone graph the map
// packs give (`useZoneGraph`, one fetch per window, in-era zones only: `worldNet`), and the character's ports
// as the World map's route takes them (`useMyPorts`: the spellbook export the Exports menu writes "so the
// World map route knows your ritual ports", else the classes the log saw at its level, plus the clickables
// the inventory dump holds, and Gate to the bind). A line outside a provider, or before the zone is known,
// gets null: the wiki's order.

import { createContext, useContext, useMemo, type JSX, type ReactNode } from 'react'
import type { CharacterSnap } from '@shared/characterTypes'
import { heldCount } from '@shared/tradeskillBook'
import type { SellerTravel } from '@shared/tradeskillSellers'
import type { ProgressionSnap } from '@shared/types'
import { worldNet } from '@shared/worldMap/net'
import { zoneInEra } from '@shared/zoneTravel'
import { zoneEntryFor, zoneShortName } from '@shared/zones'
import { useModule } from '../../lib/useModule'
import { EMPTY_PROGRESSION } from '../leveling/progressionDelta'
import { useStatedLevel } from '../leveling/useStatedLevel'
import { useZoneGraph } from '../maps/useZoneTravel'
import { useMyPorts } from '../maps/world/useMyPorts'
import type { WorldBind } from '../maps/world/useWorldData'
import { useWorldPorts } from '../maps/world/useWorldPorts'
import { useFacts } from './benchFacts'

export interface SellerTravelState {
  /** null until the character's zone is known and on the map */
  travel: SellerTravel | null
  /** a map stem as the map names it */
  zoneName: (zone: string) => string
}

const TravelContext = createContext<SellerTravelState | null>(null)

function useSellerTravelState(): SellerTravelState {
  const { held } = useFacts()
  const who = useModule<CharacterSnap>('character')
  const here = zoneShortName(who?.zone)
  const graph = useZoneGraph()
  const net = useMemo(() => worldNet(graph, zoneInEra), [graph])
  const index = held.index
  const owned = useMemo(() => (item: string): boolean => index !== null && heldCount(index, item) > 0, [index])
  const level = useStatedLevel(useModule<ProgressionSnap>('progression') ?? EMPTY_PROGRESSION).level
  const [bindZone, bindTs] = [who?.bind?.zone, who?.bind?.ts]
  const bind = useMemo((): WorldBind | null => {
    if (bindTs === undefined) return null
    const entry = zoneEntryFor(bindZone)
    return { zone: entry?.short ?? null, name: entry?.name ?? bindZone ?? null, ts: bindTs }
  }, [bindZone, bindTs])
  const placed = here !== null && net.byId.has(here)
  const { rows } = useWorldPorts(placed, net, owned)
  const mine = useMyPorts(placed, { rows, net, owned, level, bind })
  const hops = mine?.hops
  return useMemo(() => {
    const zoneName = (zone: string): string => net.byId.get(zone)?.name ?? zone
    if (!placed || here === null) return { travel: null, zoneName }
    const open = (zone: string): boolean => net.byId.has(zone)
    const travel: SellerTravel = { start: here, adj: net.adj, open, ...(hops !== undefined && hops.length > 0 ? { ports: hops } : {}) }
    return { travel, zoneName }
  }, [placed, here, net, hops])
}

/** Works the route inputs out once for every material line under it. Must sit inside a `FactsProvider`. */
export function SellerTravelProvider({ children }: { children: ReactNode }): JSX.Element {
  return <TravelContext.Provider value={useSellerTravelState()}>{children}</TravelContext.Provider>
}

/** The route inputs, or null outside a provider. */
export function useSellerTravel(): SellerTravelState | null {
  return useContext(TravelContext)
}
