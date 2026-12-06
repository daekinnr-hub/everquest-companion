// quests/QuestsTab.tsx — the Quests tab, lazily loaded: nothing on any other view. The view check
// lives here for App.tsx's SpellDrill reason (one branch per view sits at a complexity ceiling).

import { type JSX, Suspense } from 'react'
import { lazyView } from '../../lazyTab'
import { CircularProgress } from '@mui/material'
import type { View } from '../../appViews'
import type { AppRouting } from '../../appRouting'

const LazyQuestsView = lazyView(() => import('./QuestsView'))

/** Takes the router whole: its doors out (Mobs, Maps, Loot, Tradeskills) and its link in (`openQuestPage`). */
export function QuestsTab({ view, viewKey, routing }: { view: View; viewKey: string; routing: AppRouting }): JSX.Element | null {
  if (view !== 'quests') return null
  return (
    <Suspense fallback={<CircularProgress size={20} />}>
      <LazyQuestsView
        key={viewKey}
        nav={routing.nav}
        focusPage={routing.questPage}
        focusNonce={routing.questPageNonce}
        onFocusConsumed={routing.clearQuestPageFocus}
        onOpenMob={routing.openMob}
        onOpenMapZone={routing.openMapZone}
        onOpenMapAt={routing.openMapAt}
        onOpenLoot={routing.openLoot}
        onOpenTradeskills={routing.openTradeskills}
        onOpenWorldMap={routing.openWorldMap}
      />
    </Suspense>
  )
}
