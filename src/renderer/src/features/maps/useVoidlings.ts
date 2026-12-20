// maps/useVoidlings.ts — the voidling spots every Maps view reads (shared/voidlings.ts): the engine's `voidlings`
// module, merged across the archives by main like every module with a merge rule, joined with the wiki's notes.
// One derivation, so the World map's mark, the zone map's badge and the Voidlings list always agree.

import { VOIDLINGS_MODULE, voidlingSpots, voidlingsByStem, type VoidlingSpot, type VoidlingsSnap } from '@shared/voidlings'
import type { ZoneShort } from '@shared/maps'
import { kept, type Kept } from '../../lib/kept'
import { useModule } from '../../lib/useModule'

/** One derivation per module move for the window: Raid Targets asks once a boss (lib/kept.ts). */
const SPOTS: Kept<VoidlingSpot[]> = { last: null }
const BY_STEM: Kept<ReadonlyMap<ZoneShort, VoidlingSpot>> = { last: null }

export function useVoidlingSpots(): VoidlingSpot[] {
  const snap = useModule<VoidlingsSnap>(VOIDLINGS_MODULE)
  return kept(SPOTS, [snap], () => voidlingSpots(snap))
}

/** The spots by map stem, for the World map and the zone map. */
export function useVoidlingsByStem(): ReadonlyMap<ZoneShort, VoidlingSpot> {
  const spots = useVoidlingSpots()
  return kept(BY_STEM, [spots], () => voidlingsByStem(spots))
}
