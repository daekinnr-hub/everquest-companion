// MapsClearFilters.tsx — the Zone map's "Clear filters" (review 2026-12-16; AGENTS.md "nothing is hidden without a way
// back", point 3): the one shared button (lib/ClearFilters.tsx), shown while any of the zone view's switches differs
// from its default, putting every one back: Raid / Normal to All, Hide junk on, Named only off, Hide unnamed on, and the
// Closest port row's Can use off. It sits on the sidebar's chip row beside the switches it resets.

import type { JSX } from 'react'
import { ClearFilters } from '../../lib/ClearFilters'
import { useResettable } from '../../lib/useViewHistory'
import { saveHideUnnamed, useHideUnnamed } from './paneHidden'
import { saveCanUse, useCanUse } from './travelCanUse'
import { saveHideJunk, saveNamedOnly, savePlaceMode, useHideJunk, useNamedOnly, usePlaceMode } from './zonePlace'

export function MapsClearFilters(): JSX.Element | null {
  useResettable('maps', 'placeMode', { value: usePlaceMode(), defaults: 'all', reset: () => { savePlaceMode('all') } })
  useResettable('maps', 'hideJunk', { value: useHideJunk(), defaults: true, reset: () => { saveHideJunk(true) } })
  useResettable('maps', 'namedOnly', { value: useNamedOnly(), defaults: false, reset: () => { saveNamedOnly(false) } })
  useResettable('maps', 'hideUnnamed', { value: useHideUnnamed(), defaults: true, reset: () => { saveHideUnnamed(true) } })
  useResettable('maps', 'canUse', { value: useCanUse(), defaults: false, reset: () => { saveCanUse(false) } })
  return <ClearFilters view="maps" />
}
