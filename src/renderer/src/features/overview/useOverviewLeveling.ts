// useOverviewLeveling — the Overview tab's read of the `progression` module.
//
// The SAME module the Leveling tab reads, served whole by the engine, so the two tabs cannot show
// two different pasts. There is never a second concurrent subscriber either: `ViewContent` in
// App.tsx mounts exactly one feature view at a time.
//
// ALL the arithmetic lives in `overviewLevelingData.ts` (pure, node-tested). This file is only
// the transport plus ONE memo — keyed on the snapshot's identity, which is exactly right for
// `useModule`: every delta produces a brand-new snapshot object and nothing else ever mutates
// one, so the two `rangeStats` sweeps run once per delta rather than once per render.

import { useMemo } from 'react'
import type { CharacterSnap, ProgressionSnap } from '@shared/types'
import { useModule } from '../../lib/useModule'
import { EMPTY_PROGRESSION } from '../leveling/progressionDelta'
import { overviewLeveling, type OverviewLevelingState } from './overviewLevelingData'


/**
 * The leveling card's whole state. Pre-hydration the module hook returns null and
 * `EMPTY_PROGRESSION` stands in — which derives to `empty: true`, the card's quiet state, and
 * never to a zero rate.
 *
 * The SECOND module (JOS-192) is `character`, for one field: the level the log last STATED. The
 * ding series alone is silent across a loadout swap — it re-reports the new class's level only
 * when that loadout next dings — and `character` carries your own `/who` row's number, which is
 * the one thing a player can do to correct it. Cheap: that module pushes a delta only when the
 * character, the zone or the level actually moves.
 */
export function useOverviewLeveling(): OverviewLevelingState {
  const prog = useModule<ProgressionSnap>('progression') ?? EMPTY_PROGRESSION
  const level = useModule<CharacterSnap>('character')?.level
  return useMemo(() => overviewLeveling(prog, level), [prog, level])
}
