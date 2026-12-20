// motesLink — the door into the Loot tab's Motes section from an item's page ("Mote cost", beside Simulate upgrade),
// published by context like petsLink.tsx: the item page is drawn by the Loot tab and by a dialog over the Mobs tab.
// Null where no app publishes it (an overlay, a unit harness), and nothing is drawn there.

import { createContext, useContext } from 'react'

export const MotesLinkContext = createContext<(() => void) | null>(null)

export function useMotesLink(): (() => void) | null {
  return useContext(MotesLinkContext)
}
