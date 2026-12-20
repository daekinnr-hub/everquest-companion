// unreleasedFactions — the Factions tab, lazily loaded. (The file name is from the retired review
// gate; every build draws the tab.)
//
// THE VIEW CHECK LIVES HERE, NOT IN App.tsx — the SpellDrill precedent (JOS-508): App's
// `PlainView` is one branch per view and sits at a measured complexity ceiling, so this component
// is rendered UNCONDITIONALLY there and answers `null` for every view but its own.

import { type JSX, Suspense } from 'react'
import { lazyView } from './lazyTab'
import { CircularProgress } from '@mui/material'
import type { View } from './appViews'
import type { AppRouting } from './appRouting'

const LazyFactionsView = lazyView(() => import('./features/factions/FactionsView'))

/** The Factions tab — nothing at all on any other view. It takes
 *  the app's router whole (the SpellDrill contract) and hands the tab the three doors its
 *  names link out to: an item's Loot page, a giver's Mobs page and a zone's map (the Maps tab's
 *  Zone view, through the one zone opener, `openMapZone`). A link IN (`openFactions`, from
 *  the Tradeskills route's Faction goal) rides beside them: the faction to find, the way to retire
 *  the ask, and the Back contract. */
export default function UnreleasedFactionsView({
  view,
  viewKey,
  routing
}: {
  view: View
  viewKey: string
  routing: AppRouting
}): JSX.Element | null {
  if (view !== 'factions') return null
  return (
    <Suspense fallback={<CircularProgress size={20} />}>
      <LazyFactionsView
        key={viewKey}
        onOpenLoot={routing.openLoot}
        onOpenMob={routing.openMob}
        onOpenMapZone={routing.openMapZone}
        onOpenMapAt={routing.openMapAt}
        onOpenTradeskills={routing.openTradeskills}
        focus={routing.factionFocus}
        focusNonce={routing.factionNonce}
        onFocusConsumed={routing.clearFactionFocus}
        nav={routing.nav}
      />
    </Suspense>
  )
}
