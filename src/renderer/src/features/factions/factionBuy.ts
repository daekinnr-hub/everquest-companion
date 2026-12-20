// factions/factionBuy.ts — can a quest's turn-in item be BOUGHT, and from whom (owner, 2026-12-07, Merchants of
// Rivervale's Bandages for Honeybugger ranked under a 224-kill mob: "Anything that's 100% merchant purchasable is
// always going to be the easiest way"). PURE (no React, no IPC), node-testable.
//
// AN ITEM IS BUYABLE when any of these says so, strongest first (the Tradeskills tab's Buy at cell's order,
// MaterialBuy.tsx `bestBuy`, and shared/tradeskillMaterials.ts `buyEvidence`):
//   log     the player's own purchase line (the crafting module's `bought`): its merchant and price for one
//   wiki    the item page's `|soldby` merchants, the era rule applied (shared/tradeskillSellers.ts
//           `inEraSellers`: an out-of-era seller is no seller unless the log met it); the first kept, in the
//           page's order (the Factions tab has no route to the sellers, so "nearest" is the wiki's order)
//   recipe  some recipe in the item data sources it "Bought" (main's item marks, `bought`), no merchant named
// Anything else is not buyable: null.

import { unitCopper, type BoughtRow } from '../../../../shared/crafting'
import type { WayItemBuy } from '../../../../shared/factionWays'
import type { ItemMarks } from '../../../../shared/itemKnowledge'
import { inEraSellers, type SellerMob } from '../../../../shared/tradeskillSellers'
import type { ItemSoldBy } from '../../../../shared/types'

/** How one item can be bought, or null when nothing says a merchant sells it. */
export function itemBuy(x: {
  marks: Pick<ItemMarks, 'soldBy' | 'bought'> | undefined
  paid: BoughtRow | undefined
  eraOnly: boolean
  mobOf: (row: ItemSoldBy) => SellerMob | null
}): WayItemBuy | null {
  if (x.paid !== undefined) {
    const unit = unitCopper(x.paid)
    return { merchant: x.paid.merchant, ...(unit === null ? {} : { unit }) }
  }
  const rows = x.marks?.soldBy ?? []
  const first = rows.length === 0 ? undefined : inEraSellers(rows, x.eraOnly, x.mobOf).kept[0]
  if (first !== undefined) return { merchant: first.vendor }
  return x.marks?.bought === true ? {} : null
}
