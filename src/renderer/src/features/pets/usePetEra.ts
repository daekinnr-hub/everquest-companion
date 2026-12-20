// pets/usePetEra.ts — THE PET DEN'S ONE ERA CHOICE for its go-get lists (the Pet wishlist, Proc Exaltations to go get).
//
// Those lists used to leave out what is not out yet with no switch, their chip reading "Era: all" (owner, 2026-12-15:
// "we need to make sure nothing is ever hidden if we don't have a filter to bring it back"). They now read Best in
// slot's own "Current era" switch (`eq.pets.bisEra`, the chip's "Also show what is not out yet" row), so the Pet Den
// has one era choice, and each list says how many it hides.

import { useMemo } from 'react'
import type { GearRow } from '@shared/planner/gear'
import { useEraView } from '../../lib/useEraFilter'
import { useResettable } from '../../lib/useViewHistory'
import { useBoolPref } from '../combat/useCombatPrefs'
import { useEraHidden, useLeftOut } from '../gear/gearData'

/** The Pet Den's Current era switch: Best in slot's own stored setting, on by default. */
export const PET_ERA_KEY = 'eq.pets.bisEra'

export interface PetEra {
  /** true: what is not out yet is left out */
  eraOnly: boolean
  setEraOnly: (on: boolean) => void
  /** the list's gate: the unticked releases, and what is not out yet while `eraOnly` */
  hidden: (row: GearRow) => boolean
  /** the unticked releases alone: the gate with Current era off, for the "N hidden: not out yet" count */
  releasesOnly: (row: GearRow) => boolean
}

const NONE = (): boolean => false

/**
 * The switch itself, on by default, put back by the Pet Den's Clear filters like its other filters (review, 2026-12-16:
 * the go-get lists' era switch was not reset by it). Every reader of `eq.pets.bisEra` goes through here.
 */
export function usePetEraSwitch(): [boolean, (on: boolean) => void] {
  const [eraOnly, setEraOnly] = useBoolPref(PET_ERA_KEY, true)
  useResettable('pets', 'bisEra', { value: eraOnly, defaults: true, reset: () => setEraOnly(true) })
  return [eraOnly, setEraOnly]
}

export function usePetEra(): PetEra {
  const [eraOnly, setEraOnly] = usePetEraSwitch()
  const { eraHidden: currentEra } = useEraHidden()
  // The Pet Den's Era menu leaves out the unticked releases here too (owner, 2026-12-14).
  const leftOut = useLeftOut(useEraView('pets', !eraOnly))
  return useMemo(() => {
    const releasesOnly = leftOut ?? NONE
    const hidden = eraOnly ? (row: GearRow): boolean => currentEra(row) || releasesOnly(row) : releasesOnly
    return { eraOnly, setEraOnly, hidden, releasesOnly }
  }, [eraOnly, setEraOnly, currentEra, leftOut])
}
