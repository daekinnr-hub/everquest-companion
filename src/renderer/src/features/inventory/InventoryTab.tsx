// inventory/InventoryTab.tsx — the Inventory tab's view check, in its own file for App.tsx's reason (the
// Collections tab does the same). Keyed by character: what is held is one character's.

import type { JSX } from 'react'
import type { View } from '../../appViews'
import type { AppRouting } from '../../appRouting'
import InventoryView from './InventoryView'

export function InventoryTab({ view, viewKey, routing }: { view: View; viewKey: string; routing: AppRouting }): JSX.Element | null {
  return view === 'inventory' ? <InventoryView key={viewKey} nav={routing.nav} onOpenLoot={routing.openLoot} /> : null
}
