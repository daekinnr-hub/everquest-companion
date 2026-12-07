// ClassComboData — the renderer's one subscription to the class-combo module, and the delta
// merge that keeps it honest.
//
// THE MERGE IS BY ID AND THE `removed` LIST IS LOAD-BEARING. A correction recomputes every
// interval from the retained observation ring, so ids are NOT stable across a recompute
// (docs/plans/class-combo-inference.md §5.4): an interval that split into two vanishes and two
// new ones arrive. A merge that only upserted `changed` would leave the ghost on screen forever.
// Nothing here ever persists an id — the write path keys on TIME for exactly this reason.

import type { ComboInterval, ComboSnap } from '@shared/classCombo'
import { useModule } from '../../lib/useModule'

/** Pre-hydration state. `ready:false` is a data-availability flag, not an error. */
export const EMPTY_COMBO: ComboSnap = { intervals: [], current: null, ready: false }

/** The live combo snapshot. Never null — an un-hydrated view shows the same empty state. */
export function useComboSnap(): ComboSnap {
  return useModule<ComboSnap>('combo') ?? EMPTY_COMBO
}

/** Just the intervals, for the consumers that only ever do a time join. */
export function useComboIntervals(): ComboInterval[] {
  return useComboSnap().intervals
}
