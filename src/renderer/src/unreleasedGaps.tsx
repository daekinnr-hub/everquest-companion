// unreleasedGaps — the Gaps tab, lazily loaded. The view check lives here, not in App.tsx, for the
// SpellDrill precedent that file states. (The file name is from the retired review gate; every
// build draws the tab.)

import { type ComponentType, type JSX, Suspense, lazy, memo } from 'react'
import { lazyView } from './lazyTab'
import { CircularProgress } from '@mui/material'
import { MapZoneContext, type MapZoneOpener } from './lib/mapZoneLink'
import type { View } from './appViews'
import { useOverlayOpen } from './lib/useOverlayOpen'
import { useGapsTabMounted } from './lib/gapsTabMounted'

const LazyGapsView = lazyView(() => import('./features/gaps/GapsView'))
const LazyGapsOverlayPublisher = lazy(() => import('./features/gaps/GapsOverlayPublisher'))
const LazyGlobalPaste = lazy(() => import('./features/gaps/GlobalPaste'))

/** A picture pasted anywhere in the main window, read and sent where it belongs (features/gaps/GlobalPaste.tsx). */
export const UnreleasedGlobalPaste = memo(function UnreleasedGlobalPaste(): JSX.Element {
  return (
    <Suspense fallback={null}>
      <LazyGlobalPaste />
    </Suspense>
  )
})

/** The Gaps tab: nothing at all on any other view. */
export default function UnreleasedGapsView({ view, viewKey, onOpenMapZone }: { view: View; viewKey: string; onOpenMapZone?: MapZoneOpener }): JSX.Element | null {
  if (view !== 'gaps') return null
  // The Maps tab's opener (review C7), for the rows' and zone headings' map links.
  return (
    <MapZoneContext.Provider value={onOpenMapZone}>
      <Suspense fallback={<CircularProgress size={20} />}>
        <LazyGapsView key={viewKey} />
      </Suspense>
    </MapZoneContext.Provider>
  )
}

/** The publisher while the Wiki Gaps overlay is open and the tab, which feeds it itself, is not. */
function GapsOverlayFeedGate({ Publisher }: { Publisher: ComponentType }): JSX.Element | null {
  const open = useOverlayOpen('gaps')
  const tabMounted = useGapsTabMounted()
  if (!open || tabMounted) return null
  return (
    <Suspense fallback={null}>
      <Publisher />
    </Suspense>
  )
}

/**
 * The Wiki Gaps overlay's feed with the Gaps tab closed (owner, 2026-10-20). Mounted once, in
 * AppCelebrations, so it runs on every tab; memo'd, so that component's own re-renders (every kill,
 * loot and level push) stop here.
 */
export const UnreleasedGapsOverlayFeed = memo(function UnreleasedGapsOverlayFeed(): JSX.Element {
  return <GapsOverlayFeedGate Publisher={LazyGapsOverlayPublisher} />
})
