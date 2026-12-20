// lib/ClearFilters.tsx — THE ONE "Clear filters" button (owner, 2026-12-05: tabs keep their searches
// and filters from the left menu too, "sure, as long as they have a clear or reset button so they
// don't have to manually do that"). Shown only while a filter of the tab differs from its default,
// and one click puts every one of them back (lib/viewHistory.ts `resetFilters`). The look is the
// Quests tab's own "Clear filters" (a small text button), which that tab and the World map keep.

import { type JSX, useSyncExternalStore } from 'react'
import { Button } from '@mui/material'
import type { View } from '../appViews'
import { isDirty, resetFilters, subscribeDirty } from './viewHistory'

export interface ClearFiltersProps {
  view: View
  /** Another wording, where the button ends a row of the filters themselves ("Clear all"). */
  label?: string
  /** What the press does instead of putting every filter back: a tab that keeps one (the side the Auction House tab reads). */
  onClear?: () => void
}

export function ClearFilters({ view, label = 'Clear filters', onClear }: ClearFiltersProps): JSX.Element | null {
  const dirty = useSyncExternalStore(subscribeDirty, () => isDirty(view))
  if (!dirty) return null
  return (
    <Button size="small" onClick={onClear ?? (() => resetFilters(view))} data-testid={`${view}-clear-filters`} sx={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
      {label}
    </Button>
  )
}
