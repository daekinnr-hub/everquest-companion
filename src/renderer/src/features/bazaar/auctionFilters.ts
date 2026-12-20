// auctionFilters — the Auction House tab's filter values in words: which are on, what each chip says, and
// what taking it off puts back. Pure; the toolbar and its panel draw it.

import { LEDGER_DIR_LABEL } from '@shared/auctionLedger'
import { ITEM_KIND_LABEL } from '@shared/bazaarFacts'
import { BAZAAR_SHOW_LABEL, DEFAULT_BAZAAR_SEARCH, MIN_PRICES, type BazaarSearchFields } from '@shared/bazaarSavedSearch'
import { classDisplayName } from '@shared/spellLevels'
import type { ClassAbbr } from '@shared/classCombo'

export interface AuctionControlState extends BazaarSearchFields {
  /** By item only: ranked by platinum changing hands. */
  popular: boolean
}

export const AUCTION_START: AuctionControlState = { ...DEFAULT_BAZAAR_SEARCH, popular: false }

/** The fields behind the Filters button. Search, source and days have controls of their own in the row. */
export type FilterField = 'dir' | 'cls' | 'kind' | 'show' | 'minPrice' | 'tradeskill' | 'quest' | 'hideNoTrade' | 'ignoreOutliers'

const SAYS: Record<FilterField, (s: AuctionControlState) => string> = {
  dir: (s) => (s.dir === 'all' ? 'All' : LEDGER_DIR_LABEL[s.dir]),
  cls: (s) => classDisplayName(s.cls as ClassAbbr),
  kind: (s) => (s.kind === '' ? 'Any type' : ITEM_KIND_LABEL[s.kind]),
  show: (s) => BAZAAR_SHOW_LABEL[s.show],
  minPrice: (s) => MIN_PRICES.find((m) => m.pp === s.minPrice)?.label ?? `${s.minPrice.toLocaleString('en-US')}P and up`,
  tradeskill: (s) => s.tradeskill,
  quest: (s) => `Quest: ${s.quest.trim()}`,
  hideNoTrade: () => 'No Drop shown',
  ignoreOutliers: () => 'Outliers counted'
}

export interface ActiveFilter {
  field: FilterField
  label: string
}

/** The filters set away from how the tab opens, in the panel's order. */
export function activeFilters(s: AuctionControlState): ActiveFilter[] {
  return (Object.keys(SAYS) as FilterField[])
    .filter((f) => (f === 'quest' ? s.quest.trim() !== '' : s[f] !== AUCTION_START[f]))
    .map((field) => ({ field, label: SAYS[field](s) }))
}

/** One filter back to how the tab opens. */
export function withoutFilter(field: FilterField): Partial<AuctionControlState> {
  return { [field]: AUCTION_START[field] }
}

/** Everything that narrows the tab back to how it opens, but the side being read: that is a place, not a filter. */
export function cleared(s: AuctionControlState): AuctionControlState {
  return { ...AUCTION_START, src: s.src, popular: s.popular, combineTiers: s.combineTiers, priceTier: s.priceTier }
}

/** Whether anything narrows the list, so an empty one says "matches" rather than "in your log yet". */
export function narrowed(s: AuctionControlState): boolean {
  return s.text.trim() !== '' || s.sinceDays > 0 || activeFilters(s).some((f) => f.field !== 'hideNoTrade' && f.field !== 'ignoreOutliers')
}
