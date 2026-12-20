// unreleasedBazaar — the Auction House tab (the Bazaar tab until 2026-12-16), lazily loaded. The view check lives here, not in App.tsx,
// for the SpellDrill precedent that file states. (The file name is from the retired review gate;
// every build draws the tab.)

import { type JSX, Suspense, lazy } from 'react'
import { lazyView } from './lazyTab'
import { CircularProgress } from '@mui/material'
import type { View } from './appViews'

const LazyAuctionView = lazyView(() => import('./features/bazaar/AuctionView'))
const LazyBazaarWatcher = lazy(() => import('./features/bazaar/BazaarWatcher'))

/** The Auction House tab: nothing at all on any other view. */
export default function UnreleasedBazaarView({
  view,
  viewKey,
  onOpenLoot
}: {
  view: View
  viewKey: string
  /** An item name's click: its page on the Loot tab, as on the Gear tab. */
  onOpenLoot: (item: string) => void
}): JSX.Element | null {
  if (view !== 'bazaar') return null
  return (
    <Suspense fallback={<CircularProgress size={20} />}>
      <LazyAuctionView key={viewKey} onOpenLoot={onOpenLoot} />
    </Suspense>
  )
}

/** The watchlist's alerts, mounted for the life of the window. */
export function UnreleasedBazaarWatcher(): JSX.Element {
  return (
    <Suspense fallback={null}>
      <LazyBazaarWatcher />
    </Suspense>
  )
}
