// character/useWantedWish.ts — THE WISH LIST DOOR for a wanted focus family you own none of
// (owner, 2026-12-17: "sure" to an "Add to Wish list" button on that line). The pick is
// `socketWanted.wishPick` (the family's best rank this character can use); the store is the app's
// one Wish list, through the same door Best in slot uses (`gear/useBisWishes.ts`).

import { useMemo } from 'react'
import type { GearRow } from '@shared/planner/gear'
import { eraFromTag, eraRank } from '@shared/planner/era'
import { currentEra } from '@shared/eraScope'
import { useBisWishes } from '../gear/useBisWishes'
import type { Loadout } from './exaltationAudit'
import { focusDonorsByFamily, wishPick } from './socketWanted'

/** What a "you own none" line offers: the item to wish for, or the one already on the list. */
export interface WantedWishPick {
  row: GearRow
  /** true when this donor of the family is on the Wish list already */
  wished: boolean
}

export interface WantedWish {
  /** null when no donor of the family is one this character can use */
  pick: (family: string) => WantedWishPick | null
  add: (row: GearRow) => void
}

/** Out in the game today: an item whose page names no era counts as out (law 1). */
function released(row: GearRow): boolean {
  const era = eraFromTag(row.eraTag ?? '')
  return era === null || eraRank(era) <= eraRank(currentEra())
}

/** Undefined until the Wish list has loaded (an add before then would be lost). */
export function useWantedWish(rows: readonly GearRow[], loadout: Loadout): WantedWish | undefined {
  const { wished, onToggle } = useBisWishes()
  const byFamily = useMemo(() => focusDonorsByFamily(rows), [rows])
  return useMemo(() => {
    if (onToggle === undefined) return undefined
    return {
      pick: (family: string): WantedWishPick | null => {
        const donors = byFamily.get(family) ?? []
        // Any donor of it on the list already counts: the line says so rather than adding a second.
        const held = donors.find((r) => wished.has(r.key))
        if (held !== undefined) return { row: held, wished: true }
        const row = wishPick(donors, loadout, wished, released)
        return row === null ? null : { row, wished: false }
      },
      add: (row: GearRow) => onToggle(row, false)
    }
  }, [byFamily, wished, onToggle, loadout])
}
