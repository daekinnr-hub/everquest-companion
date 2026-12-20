// gear/excludedItems.ts — THE ITEMS A CHARACTER HAS TAKEN OFF ITS BEST IN SLOT SHEET (Malkil, relayed by
// the owner, 2026-12-12: "a new button next to the Add to Wishlist buttons to Exclude Item ... a way to
// see excluded items so that they can be un-excluded"). Per character + server, as item keys
// (`GearRow.key`), in the shared per-character store (lib/characterMarks.ts). An excluded item is
// dropped before the sheet scores (`bisSheet.bisAdmits`), worn and owned copies included; the Gear
// table, the wish list and item lookup do not read this.
// The Pet Den's sheet has a list of its own (`usePetExcludedItems`): an item bad for you may be right
// for a pet.

import { useMemo, useSyncExternalStore } from 'react'
import { createMarksStore, marksBlockedText } from '../../lib/characterMarks'

export const EXCLUDED_KEY = 'eq.gear.bisExcluded.byCharacter'

export const PET_EXCLUDED_KEY = 'eq.pets.bisExcluded.byCharacter'

export interface ExcludedItems {
  /** the excluded item keys; stable identity until a toggle or a character switch, so a sound memo dependency */
  keys: ReadonlySet<string>
  /** exclude an item, or put it back */
  toggle: (key: string) => void
  /** why the buttons are greyed (no character yet, or still reading it); null when they work */
  blocked: string | null
  /** the Exclude button's hover while it works */
  tip: string
}

/** One sheet's list: its storage key, and whom it keeps the item from. */
function excludedHook(key: string, whom: string): () => ExcludedItems {
  const store = createMarksStore({ key, storage: () => localStorage, bridge: () => window.eq })
  const tip = `Exclude item: never recommend it to ${whom}. The Excluded chip above puts it back.`
  return function useExcluded(): ExcludedItems {
    const snap = useSyncExternalStore(store.subscribe, store.snapshot)
    return useMemo(() => ({ keys: snap.keys, toggle: store.toggle, blocked: marksBlockedText(snap.status, 'Excluded items'), tip }), [snap])
  }
}

export const useExcludedItems = excludedHook(EXCLUDED_KEY, 'this character')
export const usePetExcludedItems = excludedHook(PET_EXCLUDED_KEY, 'your pets')
