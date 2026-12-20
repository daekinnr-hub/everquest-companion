// MapPaneHidden.tsx — the Maps mob list's "Hide unnamed" chip and its "N hidden: <reason> · Show" lines (owner,
// 2026-12-15: nothing is hidden without a way back). The rules and the counts are paneHidden.ts; the counts reach
// here through `ZonePlaceContext` (useMapPane.ts), the pane's other verdicts' road.

import { useCallback, useContext, type JSX } from 'react'
import { Stack } from '@mui/material'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import { useEraShowAll } from '../../lib/useEraFilter'
import { NO_PANE_HIDDEN, saveHideUnnamed, useHideUnnamed } from './paneHidden'
import { saveTravelEra } from './useMapData'
import { ZonePlaceContext } from './zonePlace'
import { FilterChip } from '../../components/FilterChip'

/** The pane's "Hide unnamed" chip (on by default). */
export function HideUnnamedChip(): JSX.Element {
  const on = useHideUnnamed()
  return (
    <FilterChip
      label="Hide unnamed"
      on={on}
      onChange={saveHideUnnamed}
      title={`${on ? 'On' : 'Off'}: leave "a ..." and "an ..." mobs off the list and the map; one that drops a wish-list item stays`}
      testId="maps-hide-unnamed"
    />
  )
}

/** One Show for everything the Maps Era chip leaves out: every release ticked, and what is not out yet listed. */
export function useMapsEraShowAll(): () => void {
  const showAllEras = useEraShowAll('maps')
  return useCallback(() => {
    saveTravelEra(false)
    showAllEras()
  }, [showAllEras])
}

/** Under the mob list's heading: how many each rule keeps off, and the Show that lists them. */
export function PaneHiddenNotes(): JSX.Element | null {
  const counts = useContext(ZonePlaceContext).paneHidden ?? NO_PANE_HIDDEN
  const showAllEras = useEraShowAll('maps')
  if (counts.unnamed + counts.notOut + counts.releases === 0) return null
  return (
    <Stack direction="row" spacing={1} useFlexGap sx={{ px: 1, flexWrap: 'wrap' }} data-testid="maps-pane-hidden">
      <HiddenByFiltersNote count={counts.unnamed} reason="unnamed" onShow={() => saveHideUnnamed(false)} testId="maps-pane-unnamed-hidden" title="Show turns off Hide unnamed" />
      <HiddenByFiltersNote count={counts.notOut} reason="not out yet" onShow={() => saveTravelEra(false)} testId="maps-pane-not-out-hidden" title="Show lists them (the Era chip's not out yet row)" />
      <HiddenByFiltersNote count={counts.releases} reason="unticked releases" onShow={showAllEras} testId="maps-pane-era-hidden" title="Show ticks every release in the Era chip" />
    </Stack>
  )
}
