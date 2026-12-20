// loot/lootSection.ts — which of the Loot tab's sections is open, and the door into Motes from elsewhere in the app
// (lib/motesLink.tsx: an item's page). The session's last section lives here rather than in LootTabs, so a door can
// name one before the tab is loaded; a tab already on screen hears the ask through the count.

import { useSyncExternalStore } from 'react'

export type LootSection = 'ledger' | 'currencies' | 'motes'

let last: LootSection = 'ledger'
let asks = 0
const listeners = new Set<() => void>()

export const lastLootSection = (): LootSection => last
export function setLastLootSection(section: LootSection): void {
  last = section
}

/** Open the Loot tab on Motes: the next mount, or the tab on screen now. */
export function askMotesSection(): void {
  last = 'motes'
  asks++
  listeners.forEach((l) => l())
}

/** How many times Motes was asked for; a change while mounted is an ask to answer. */
export function useMotesAsks(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => asks
  )
}
