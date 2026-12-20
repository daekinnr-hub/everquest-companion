// useAuctionItems — the By item list in two steps, so typing stays smooth (owner ask, 2026-10-11:
// the tab froze for a moment on each character while it rebuilt every entry). Every entry's
// numbers are computed once per shape (the snapshots, Both / Auction House / Trade chat, All tiers as
// one, Price at, Days, Ignore outliers) and kept; a keystroke only picks and orders them
// (shared/bazaar.ts). The search text is deferred (React's useDeferredValue), so the box shows the
// character at once and the list follows when React has a moment.
//
// THE SUMMARY OUTLIVES THE TAB (lib/kept.ts, the 2026-11-06 renderer pass). The tab unmounts on
// every tab switch and `useMemo` forgets with it, so each revisit rebuilt every entry's numbers for
// the same snapshot and the same switches. The slot is keyed on the snapshots' identities (held
// across visits by useModule), the shape switches as primitives, and the character epoch.

import { useMemo } from 'react'
import type { AuctionHouseSnap } from '@shared/auctionHouse'
import { summarizeAuctionItems } from '@shared/auctionItems'
import { BAZAAR_MODULE_ID, countBazaarItems, selectBazaarItems, type BazaarItems, type BazaarQuery, type BazaarSnap, type BazaarSummary } from '@shared/bazaar'
import type { FactsFilter } from '@shared/bazaarFacts'
import type { BazaarSearchFields } from '@shared/bazaarSavedSearch'
import { useModule } from '../../lib/useModule'
import { kept, type Kept } from '../../lib/kept'
import { characterEpoch } from '../../lib/characterEpoch'
import { keepOf, type BazaarKeep } from './bazaarKeep'
import { useAuctionHouseSnap } from './useParcelReads'
import type { ItemFacts } from './useItemFacts'

/** What the log has of both: trade chat and the player's own trades. Null until each module answers. */
export interface TradeSnaps {
  chat: BazaarSnap | null
  ah: AuctionHouseSnap | null
}

export function useTradeSnaps(): TradeSnaps {
  const chat = useModule<BazaarSnap>(BAZAAR_MODULE_ID)
  // With the Parcels window's reads put to it (useParcelReads.ts).
  const ah = useAuctionHouseSnap()
  return useMemo(() => ({ chat, ah }), [chat, ah])
}

/** The fields that change an entry's numbers; the tab and an Overview saved search both hand them in. */
export type AuctionShapeFields = Pick<BazaarSearchFields, 'src' | 'combineTiers' | 'priceTier' | 'sinceDays' | 'ignoreOutliers'>

const itemsSlot: Kept<BazaarItems> = { last: null }

/** Every entry's numbers for the snapshots under the shape switches, kept across visits. */
export function keptAuctionItems({ chat, ah }: TradeSnaps, f: AuctionShapeFields, today: string): BazaarItems {
  const { src, combineTiers, priceTier, sinceDays, ignoreOutliers } = f
  return kept(itemsSlot, [chat, ah, src, combineTiers, priceTier, sinceDays, ignoreOutliers, today, characterEpoch()], () =>
    summarizeAuctionItems(chat, ah, { src, combineTiers, priceTier, sinceDays, ignoreOutliers, today })
  )
}

export function useAuctionItems(all: BazaarItems, q: BazaarQuery): BazaarSummary {
  const { text, dir, sort, keep, minPrice } = q
  return useMemo(() => selectBazaarItems(all, { text, dir, sort, keep, minPrice }), [all, text, dir, sort, keep, minPrice])
}

/**
 * How many entries Hide No Drop alone keeps off: what every other filter lists whose item the wiki marks
 * No Drop (owner, 2026-12-15: nothing is hidden without a way back). 0 with the switch off.
 */
export function useNoDropHidden(all: BazaarItems, q: Omit<BazaarQuery, 'sort' | 'keep'>, by: { show: BazaarKeep; facts: FactsFilter; factsOf: (name: string) => ItemFacts | undefined; traded: ReadonlySet<string> }): number {
  const { show, facts, factsOf, traded } = by
  const { text, dir, minPrice } = q
  return useMemo(() => {
    if (!facts.hideNoTrade) return 0
    const keep = keepOf(show, { ...facts, hideNoTrade: false }, factsOf, traded)
    return countBazaarItems(all, { text, dir, keep, minPrice }, (x) => !traded.has(x.item) && factsOf(x.item)?.noTrade === true)
  }, [all, text, dir, minPrice, show, facts, factsOf, traded])
}
