// bazaarKeep — which items an Auction House search keeps beyond its text, direction and price floor: the
// Show picker (all, the wish list, the watchlist) and the facts filters (Hide No Drop, Tradeskill,
// Quest, Class, Item type). Shared by the tab's ledger and list and the Overview's saved-search
// widget, so all keep the same items.
//
// AN ITEM HE TRADED IS NEVER HIDDEN BY HIDE NO DROP: he really bought or sold it, whatever its page says.

import { itemTierKey } from '@shared/itemStats'
import { findWatch, type BazaarWatchlist } from '@shared/bazaarWatch'
import { factsAsked, factsPass, type FactsFilter } from '@shared/bazaarFacts'
import type { BazaarShow } from '@shared/bazaarSavedSearch'
import type { AuctionHouseSnap } from '@shared/auctionHouse'
import { ownItems, tradedItems } from '@shared/auctionItems'
import type { BazaarSnap } from '@shared/bazaar'
import { kept, type Kept } from '../../lib/kept'
import type { ItemFacts } from './useItemFacts'

export type BazaarKeep = ((item: string, tier: number) => boolean) | undefined

/** Which items the Show picker keeps; undefined keeps all. */
export function keeperOf(show: BazaarShow, wished: ReadonlySet<string>, watch: BazaarWatchlist): BazaarKeep {
  if (show === 'all') return undefined
  if (show === 'wish') return (item) => wished.has(itemTierKey(item))
  return (item, tier) => findWatch(watch, item, tier) !== null
}

/** The Show picker's keep, and the facts filters', as one. */
export function keepOf(show: BazaarKeep, f: FactsFilter, factsOf: (name: string) => ItemFacts | undefined, traded: ReadonlySet<string>): BazaarKeep {
  if (!factsAsked(f)) return show
  return (item, tier) => factsPass(factsOf(item), f, traded.has(item)) && (show === undefined || show(item, tier))
}

/** The items he traded, kept across visits like the names. */
const ownSlot: Kept<ReadonlySet<string>> = { last: null }

export function keptOwnItems(ah: AuctionHouseSnap | null): ReadonlySet<string> {
  return kept(ownSlot, [ah], () => ownItems(ah))
}

/** The distinct item names in both snapshots, kept across visits (one walk per snapshot). */
const namesSlot: Kept<string[]> = { last: null }

export function tradedNames(chat: BazaarSnap | null, ah: AuctionHouseSnap | null): string[] {
  return kept(namesSlot, [chat, ah], () => tradedItems(chat, ah))
}
