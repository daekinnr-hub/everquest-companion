// currenciesLink — the door into the Inventory tab with its Currencies place pressed (owner, 2026-12-17: "maybe loot
// currencies should move to inventory and incorporated into that ?"), published by context like motesLink.tsx: an item
// page's "How many you have" for a currency (loot/itemPage/ItemHeld.tsx). Null where no app publishes it (an overlay, a
// unit harness), and the words are drawn without the link there.

import { createContext, useContext } from 'react'
import { CURRENCY_LANE } from '@shared/currencyPlace'
import { rememberFilter } from './viewHistory'

export const CurrenciesLinkContext = createContext<(() => void) | null>(null)

export function useCurrenciesLink(): (() => void) | null {
  return useContext(CurrenciesLinkContext)
}

/** The Inventory tab's next arrival opens on Currencies (its place filter, InventoryView.tsx). */
export function pressCurrenciesPlace(): void {
  rememberFilter('inventory', 'place', CURRENCY_LANE)
}
