// planner/DonorHiddenNotes.tsx — THE EXALTATIONS LIST SAYS WHAT EACH OF ITS RULES HIDES (owner, 2026-12-15: "we need
// to make sure nothing is ever hidden if we don't have a filter to bring it back"). One "N hidden: <reason> · Show"
// line per rule (`components/HiddenByFiltersNote.tsx`), always when it hides any, not only on an empty list; Show
// switches that rule's own chip off (the unticked releases': every release ticked, review 2026-12-16). The counts are
// `donorHidden.ts`'s.
//
// And the three stored view chips (Current era, Non-equippable, Usable by me) join the tab's Clear filters here
// (`usePlannerViewResets`, called by the notes, which are always mounted), as the law's third part asks.

import type { JSX } from 'react'
import { Box } from '@mui/material'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import { useResettable } from '../../lib/useViewHistory'
import { useEraShowAll } from '../../lib/useEraFilter'
import type { DonorHidden } from './donorHidden'

type Switch = [boolean, (v: boolean) => void]

export interface DonorHiddenNotesProps {
  hidden: DonorHidden
  /** the Current era switch (true: what is not out yet is left out) */
  era: Switch
  /** the Non-equippable chip (true: slotless donors are listed) */
  nonEquip: Switch
  /** the Usable by me chip (true: what you cannot use is left out) */
  usable: Switch
  /** switches Helps these classes off */
  onShowClasses: () => void
  /** an item narrows the list: the class rule is then about the socketed item */
  focused: boolean
}

export function DonorHiddenNotes({ hidden, era, nonEquip, usable, onShowClasses, focused }: DonorHiddenNotesProps): JSX.Element | null {
  usePlannerViewResets(era, nonEquip, usable)
  const onShowReleases = useEraShowAll('planner')
  if (Object.values(hidden).every((n) => n === 0)) return null
  return (
    <Box data-testid="planner-hidden-notes" sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 1.5, px: 1, pb: 0.5 }}>
      <HiddenByFiltersNote count={hidden.classes} reason={focused ? "your class can't use the item once this is socketed" : 'helps none of these classes'} onShow={onShowClasses} testId="planner-class-hidden" />
      <HiddenByFiltersNote count={hidden.notOut} reason="not out yet" onShow={() => era[1](false)} testId="planner-era-not-out-hidden" />
      <HiddenByFiltersNote count={hidden.releases} reason="releases unticked on the Era chip" onShow={onShowReleases} title="Show ticks every release in the Era chip" testId="planner-era-releases-hidden" />
      <HiddenByFiltersNote count={hidden.nonEquip} reason="no equipment slot" onShow={() => nonEquip[1](true)} testId="planner-nonequip-hidden" />
      <HiddenByFiltersNote count={hidden.unusable} reason="not usable by you" onShow={() => usable[1](false)} testId="planner-unusable-hidden" />
    </Box>
  )
}

/** The three stored view chips, put back to their defaults by the tab's Clear filters. */
export function usePlannerViewResets(era: Switch, nonEquip: Switch, usable: Switch): void {
  useResettable('planner', 'currentEra', { value: era[0], defaults: true, reset: () => era[1](true) })
  useResettable('planner', 'nonEquip', { value: nonEquip[0], defaults: false, reset: () => nonEquip[1](false) })
  useResettable('planner', 'usableOnly', { value: usable[0], defaults: false, reset: () => usable[1](false) })
}
