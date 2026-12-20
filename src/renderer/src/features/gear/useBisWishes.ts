// gear/useBisWishes.ts — THE WISH LIST'S DOOR for a Best in slot sheet, the Gear tab's and the Pet
// Den's alike: which items are on the app's Wish list, and the "+" that puts one on or takes it off.

import { useCallback, useMemo } from 'react'
import type { GearRow } from '@shared/planner/gear'
import { useWishlist } from '../wishlist/useWishlist'
import { wishFromGear } from '../wishlist/wishSearch'

/** The wish list's door, as the Gear table uses it: undefined until the list has loaded. */
export interface BisWishes {
  wished: ReadonlySet<string>
  onToggle?: (row: GearRow, wasWished: boolean) => void
}

/** The wish list's door, the Gear table's way (`useGearWishes` in GearView.tsx). */
export function useBisWishes(): BisWishes {
  const wishlist = useWishlist()
  const entries = wishlist.list.entries
  const wished = useMemo(() => new Set(entries.map((e) => e.itemKey)), [entries])
  const { add, remove } = wishlist
  const onToggle = useCallback((row: GearRow, wasWished: boolean) => (wasWished ? remove(row.key) : add(wishFromGear(row, Date.now()))), [add, remove])
  const { ready } = wishlist
  return useMemo(() => ({ wished, onToggle: ready ? onToggle : undefined }), [wished, ready, onToggle])
}
