// gear/manaSide.ts: WHICH OF INT AND WIS GIVES THE MANA, for the places with no loadout of their own (owner, 2026-12-16;
// the rule is `planner/manaStat.ts`): the Gear tab's BEST column, the Plan, the void mote list and the Zone & loot overlay.
// They all read the Best in slot sheet's answer, kept here in `localStorage` (shared with the overlay windows) each time a
// sheet is worked out, with the classes it was worked out for. Another class pick, or no sheet yet: undefined, and the
// reader falls back to its own "not known".

import { useMemo } from 'react'
import type { ClassAbbr } from '@shared/classCombo'
import type { ManaStat } from '@shared/planner/roleWeights'

export const MANA_SIDE_KEY = 'eq.gear.manaSide'

const classKey = (classes: readonly ClassAbbr[]): string => [...classes].sort().join(' ')

/** The sheet's answer for these classes; undefined when none is kept for them. */
export function readManaSide(classes: readonly ClassAbbr[]): ManaStat | undefined {
  try {
    const held = JSON.parse(localStorage.getItem(MANA_SIDE_KEY) ?? 'null') as { classes?: unknown; stat?: unknown } | null
    if (held?.classes !== classKey(classes)) return undefined
    return held.stat === 'INT' || held.stat === 'WIS' ? held.stat : undefined
  } catch {
    return undefined
  }
}

/** Keeps a sheet's answer; written only when it moved, so the overlay is not told of nothing. */
export function keepManaSide(classes: readonly ClassAbbr[], stat: ManaStat): void {
  if (readManaSide(classes) === stat) return
  try {
    localStorage.setItem(MANA_SIDE_KEY, JSON.stringify({ classes: classKey(classes), stat }))
  } catch {
    // no storage: the readers say "not known"
  }
}

/** Read once per mount and class pick: each tab switch remounts the view, and the sheet is on another tab. */
export function useManaSide(classes: readonly ClassAbbr[]): ManaStat | undefined {
  return useMemo(() => readManaSide(classes), [classes])
}
