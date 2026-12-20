// useHeld — what the player holds right now, for the Items rows' "you're holding it" (review C6;
// owner, 2026-10-19). The inventory export comes from the Gear tab's own read (`useGearOwnership`,
// re-read on every export the app notices); the loot and destroys after its instant are the posky
// folds (heldCounts.ts), so "held" means here what it means on every other tab.

import { useMemo } from 'react'
import { groupNames } from '@shared/characterAliases'
import { heldIndex, heldSince, heldSinceLessSales, isOwnExport, type HeldIndex } from '@shared/gapHeld'
import type { CharacterRef, LootEvent } from '@shared/types'
import { useGearOwnership } from '../gear/gearData'
import { useQuestSales } from '../quests/useQuestSales'

const NONE: HeldIndex = new Map()

/** What `me` holds: only from `me`'s own export (the Gear read may hand back another character's), named `who` when given. */
export function useHeld(loot: readonly LootEvent[], me: CharacterRef | null, who?: string): HeldIndex {
  const { payload } = useGearOwnership()
  const sales = useQuestSales()
  return useMemo(() => {
    const at = payload.loadedAt === null ? Number.NaN : Date.parse(payload.loadedAt)
    if (Number.isNaN(at) || me === null || !isOwnExport(payload.path, groupNames(me), me.server)) return NONE
    // Sales to a merchant since the export are gone too (this launch's, the attached character's).
    const since = heldSinceLessSales(heldSince(loot, at), sales, at)
    return heldIndex(payload, since.loot, since.destroyed, who)
  }, [payload, loot, sales, me, who])
}
