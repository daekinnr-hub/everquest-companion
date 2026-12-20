// mobs/useRosterEra.ts — THE MOBS TAB ROSTER'S "Current era" switch (owner, 2026-12-15: "we need to make sure nothing
// is ever hidden if we don't have a filter to bring it back"). The zone roster offers a zone's mobs, so it leaves out
// what is not out yet; its chip read "Era: all" with no way to list them. The switch is the Era chip's "Also show what
// is not out yet" row, stored in `eq.mobs.rosterEra` (on by default) and put back by the tab's Clear filters. A search
// is a lookup and lists what is not out yet either way (chipped).

import { useBoolPref } from '../combat/useCombatPrefs'
import { useResettable } from '../../lib/useViewHistory'

export const ROSTER_ERA_KEY = 'eq.mobs.rosterEra'

/** true: the roster leaves out what is not out yet (the default). */
export function useRosterEra(): [boolean, (on: boolean) => void] {
  const [eraOnly, setEraOnly] = useBoolPref(ROSTER_ERA_KEY, true)
  useResettable('mobs', 'rosterEra', { value: eraOnly, defaults: true, reset: () => setEraOnly(true) })
  return [eraOnly, setEraOnly]
}
