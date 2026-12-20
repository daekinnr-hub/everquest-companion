// gear/useBisAims.ts: "HIT MY TARGETS" AS THE BEST IN SLOT SHEET READS IT (owner, 2026-12-12): the
// player's numbers and what stands beside the gear, and the most any gear gives of a stat that stays
// short. The targets follow a click deferred, like the slider: the switch and the boxes answer at once,
// the sheet after.

import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { aimBeside, aimShort, type AimReading, type AimTargets } from '@shared/planner/aimStats'
import { mostPossible, type BisOptions } from '@shared/planner/bisSheet'
import type { OutsideStats } from '@shared/planner/statOutside'
import type { AimStat } from '@shared/planner/tierChips'
import type { TierModel } from '@shared/planner/tierWeights'
import type { MostPossible } from './bisAimText'
import { aimsFor, type BisPrefs } from './bisPrefs'

export interface AimInputs {
  targets: AimTargets
  beside: AimTargets
}

/** The targets in force, or null while the sheet is best by tier. */
export function useAims(prefs: BisPrefs, outside: OutsideStats, model: TierModel): AimInputs | null {
  const mode = useDeferredValue(prefs.mode)
  const aims = useDeferredValue(prefs.aims)
  const beside = useMemo(() => aimBeside(outside, model), [outside, model])
  return useMemo(() => (mode === 'aims' ? { targets: aimsFor(aims, prefs.split), beside } : null), [mode, aims, prefs.split, beside])
}

const NONE: MostPossible = {}
/** Quiet this long before "most possible" is worked out: never while the player types or drags. */
const QUIET_MS = 300

interface Worked {
  base: BisOptions
  beside: AimTargets
  most: MostPossible
}

/**
 * The most any gear gives of each stat that is short, worked out once things are quiet and kept until the
 * items, the board or the buffs change; a new target alone asks for nothing already known. `base` is the
 * sheet's options without the targets.
 */
export function useMostPossible(base: BisOptions, aims: AimInputs | null, readings: readonly AimReading[] | undefined): MostPossible {
  const [worked, setWorked] = useState<Worked | null>(null)
  const beside = aims?.beside
  const known = worked !== null && worked.base === base && worked.beside === beside ? worked.most : NONE
  const asked = aimShort(readings ?? []).map((r) => r.stat).filter((s) => known[s] === undefined).join(' ')
  useEffect(() => {
    if (asked === '' || beside === undefined) return
    const timer = setTimeout(() => {
      const most = { ...known, ...mostPossible({ ...base, aims: { targets: {}, beside } }, asked.split(' ') as AimStat[]) }
      setWorked({ base, beside, most })
    }, QUIET_MS)
    return () => clearTimeout(timer)
  }, [asked, base, beside, known])
  return known
}
