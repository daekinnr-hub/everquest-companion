// factions/useTurnInBuy.ts — `WayRank.buyOf` for the Factions tab: whether each turn-in item of the quests that
// raise a faction can be bought (factionBuy.ts `itemBuy`). One item-marks ask for every such item (the faction work
// index's raising quests, all factions, answered off the committed item data in one round trip), the crafting
// module's purchases, the era setting, and the mob catalog once it is in (an out-of-era merchant's own page).

import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { CRAFTING_MODULE, type CraftingSnap } from '@shared/crafting'
import type { WayItemBuy } from '@shared/factionWays'
import { merchantEntry, merchantIndex } from '@shared/tradeskillMerchant'
import { fetchItemMarks, useItemMarksReader } from '../../lib/itemMarks'
import { useModule } from '../../lib/useModule'
import { useMetVersion } from '../../lib/useMetInLog'
import { loadedMobCatalog, mobCatalogLoaded, subscribeMobCatalog } from '../mobs/mobCatalog'
import { useEraOnly } from '../planner/plannerData'
import { boughtOf } from '@shared/quests/questBought'
import { itemBuy } from './factionBuy'
import { factionWorkIndex } from './factionQuests'

/** Every turn-in item of every raising quest, once each. */
function turnInItems(): string[] {
  const out = new Set<string>()
  for (const work of factionWorkIndex().values()) for (const q of work.raise) for (const i of q.items) out.add(i)
  return [...out]
}

/** Whether an item can be bought, and from whom; null when nothing says a merchant sells it. */
export function useTurnInBuy(): (item: string) => WayItemBuy | null {
  const items = useMemo(turnInItems, [])
  useEffect(() => {
    void fetchItemMarks(items)
  }, [items])
  const marksOf = useItemMarksReader()
  const bought = useModule<CraftingSnap>(CRAFTING_MODULE)?.bought
  const [eraOnly] = useEraOnly()
  const met = useMetVersion()
  const ready = useSyncExternalStore(subscribeMobCatalog, mobCatalogLoaded)
  const merchants = useMemo(() => {
    const mobs = ready ? loadedMobCatalog() : null
    return mobs === null ? null : merchantIndex(mobs)
  }, [ready])
  return useMemo(() => {
    void met
    const cache = new Map<string, WayItemBuy | null>()
    return (item) => {
      const hit = cache.get(item)
      if (hit !== undefined) return hit
      const b = itemBuy({
        marks: marksOf(item),
        paid: boughtOf(item, bought),
        eraOnly,
        mobOf: (row) => (merchants === null ? null : merchantEntry(merchants, row.vendor, row.zone))
      })
      cache.set(item, b)
      return b
    }
  }, [marksOf, bought, eraOnly, merchants, met])
}
