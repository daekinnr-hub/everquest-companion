// travelCanUse.ts — the Closest port row's "Can use" switch (owner, 2026-12-16; MapTravelCard.tsx): only the routes the
// character takes now. Off by default so nothing is hidden until asked, remembered in `eq.maps.travel.canUse` (only the
// on state stored). A store of its own, as the sidebar's switches are (zonePlace.tsx), so the Maps "Clear filters"
// (MapsClearFilters.tsx) can put it back from outside the card.

import { useSyncExternalStore } from 'react'

export const CAN_USE_KEY = 'eq.maps.travel.canUse'

/** This session's choice, which outlives a refused storage write; null until the first save. */
let chosen: boolean | null = null
const listeners = new Set<() => void>()

export function loadCanUse(): boolean {
  if (chosen !== null) return chosen
  try {
    return localStorage.getItem(CAN_USE_KEY) === '1'
  } catch {
    return false
  }
}

export function saveCanUse(on: boolean): void {
  chosen = on
  try {
    if (on) localStorage.setItem(CAN_USE_KEY, '1')
    else localStorage.removeItem(CAN_USE_KEY)
  } catch {
    // Storage refused: the chip still works for this session.
  }
  for (const l of listeners) l()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** "Can use", live. */
export function useCanUse(): boolean {
  return useSyncExternalStore(subscribe, loadCanUse)
}
