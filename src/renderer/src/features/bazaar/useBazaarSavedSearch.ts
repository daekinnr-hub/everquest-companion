// useBazaarSavedSearch — a saved search's items, for an Overview widget: the Auction House tab's own By item
// pipeline (the kept entry numbers, then the pick and order, with the same Show and facts keep),
// over the settings the widget stores instead of the tab's live controls. So a price on the widget
// and the same search on the tab cannot disagree.

import { useMemo } from 'react'
import { selectBazaarItems, type BazaarItem } from '@shared/bazaar'
import type { BazaarSavedSearch } from '@shared/bazaarSavedSearch'
import { localDayKey } from '../../lib/formatDate'
import { useWishlist } from '../wishlist/useWishlist'
import { keepOf, keeperOf, keptOwnItems, tradedNames } from './bazaarKeep'
import { keptAuctionItems, useTradeSnaps } from './useAuctionItems'
import { useBazaarWatch } from './useBazaarWatch'
import { useItemFacts } from './useItemFacts'

export interface BazaarSavedRows {
  /** False until the modules the search reads have answered once. */
  ready: boolean
  /** The first `rows` matches, in the saved order. */
  items: BazaarItem[]
  /** Every match, for "and N more". */
  total: number
  /** Anything in the log at all, so an empty widget says "match" or "yet" rightly. */
  anyOffers: boolean
}

export function useBazaarSavedSearch(s: BazaarSavedSearch): BazaarSavedRows {
  const snaps = useTradeSnaps()
  const wishes = useWishlist()
  const { list: watch } = useBazaarWatch()
  const wished = useMemo(() => new Set(wishes.ready ? wishes.list.entries.map((e) => e.itemKey) : []), [wishes])
  const factsOf = useItemFacts(tradedNames(snaps.chat, snaps.ah))
  const traded = keptOwnItems(snaps.ah)
  const { src, combineTiers, priceTier, sinceDays, ignoreOutliers } = s
  const today = localDayKey(Date.now())
  // Held per widget as well as in the tab's slot, so two widgets of different shapes do not
  // rebuild each other's entries on every render of the page.
  const all = useMemo(
    () => keptAuctionItems(snaps, { src, combineTiers, priceTier, sinceDays, ignoreOutliers }, today),
    [snaps, src, combineTiers, priceTier, sinceDays, ignoreOutliers, today]
  )
  const keep = useMemo(
    () => keepOf(keeperOf(s.show, wished, watch), { hideNoTrade: s.hideNoTrade, tradeskill: s.tradeskill, quest: s.quest, cls: s.cls, kind: s.kind }, factsOf, traded),
    [s.show, s.hideNoTrade, s.tradeskill, s.quest, s.cls, s.kind, wished, watch, factsOf, traded]
  )
  const ready = (src === 'ah' || snaps.chat !== null) && (src === 'chat' || snaps.ah !== null)
  return useMemo(() => {
    const sum = selectBazaarItems(all, { text: s.text, dir: s.dir, sort: s.sort, keep, minPrice: s.minPrice })
    return { ready, items: sum.items.slice(0, s.rows), total: sum.items.length, anyOffers: all.items.length > 0 }
  }, [all, keep, ready, s.text, s.dir, s.sort, s.minPrice, s.rows])
}
