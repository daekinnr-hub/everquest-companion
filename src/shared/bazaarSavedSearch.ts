// bazaarSavedSearch.ts — an Auction House tab search with its settings, as a value that can be stored: the
// tab's own filter fields plus the list order, a name and how many rows to list. Pure. (The tab was the
// Bazaar tab until 2026-12-16; the stored type and its fields keep that name.)
//
// Owner ask, 2026-11-27 (plans/2026-11-27-overview-widgets.md, Phase 2): an Overview widget can
// carry "a specific item or search with specific settings" from the Bazaar. The tab's controls
// (AuctionToolbar.tsx) are this file's `BazaarSearchFields`, so pinning the tab's search is a copy
// of its fields, and opening a saved search on the tab puts the same fields back.
//
// THE NORMALIZER IS THE ONLY DOOR from a stored value: every field is read on its own, and a field
// that is missing or not what it should be takes the tab's own starting value. The one exception is
// `src`: a search stored before it existed read trade chat only, and still does. VALUE imports are
// relative, so the node test runner reads this file as it is.

import { LEDGER_DIRS, LEDGER_DIR_LABEL, type LedgerSource } from './auctionLedger'
import { ITEM_KINDS, ITEM_KIND_LABEL, type ItemKind } from './bazaarFacts'
import { CLASS_ABBRS, type ClassAbbr } from './classCombo'
import { classDisplayName } from './spellLevels'
import { TRADESKILLS } from './tradeskills'
import type { BazaarSort, BazaarSortKey, TradeDir } from './bazaar'

export type BazaarShow = 'all' | 'wish' | 'watched'

export const BAZAAR_SHOW_LABEL: Record<BazaarShow, string> = {
  all: 'All items',
  wish: 'On my wish list',
  watched: 'My watchlist'
}

/** Price floors, in platinum, labelled the way trade chat says them: anything under 1P is not worth the trip. */
export const MIN_PRICES: { pp: number; label: string }[] = [
  { pp: 0, label: 'All' },
  { pp: 1, label: '1P and up' },
  { pp: 100, label: '100P and up' },
  { pp: 1000, label: '1K and up' },
  { pp: 10_000, label: '10K and up' },
  { pp: 100_000, label: '100K and up' }
]

/** How far back to look, in days up to and with today; 0 is every day. `short` is the toolbar's button. */
export const SINCE_DAYS: { days: number; label: string; short: string }[] = [
  { days: 0, label: 'All days', short: 'All' },
  { days: 60, label: 'Last 60 days', short: '60' },
  { days: 30, label: 'Last 30 days', short: '30' },
  { days: 15, label: 'Last 15 days', short: '15' },
  { days: 10, label: 'Last 10 days', short: '10' },
  { days: 3, label: 'Last 3 days', short: '3' },
  { days: 1, label: 'Today', short: 'Today' }
]

/** Which side the tab reads: the player's own Auction House trades, trade chat, or both. */
export type TradeSource = LedgerSource | 'both'
export const TRADE_SOURCE_LABEL: Record<TradeSource, string> = { both: 'Both', ah: 'Auction House', chat: 'Trade chat' }

/** Most upgraded offers in the owner's log are +4 (the instances people run), so the slider starts there. */
export const DEFAULT_PRICE_TIER = 4
/** The Price at slider's top. */
export const BAZAAR_MAX_PRICE_TIER = 10

/** The tab's filter fields: which items, and how their prices are read. */
export interface BazaarSearchFields {
  text: string
  src: TradeSource
  dir: TradeDir | 'all'
  show: BazaarShow
  minPrice: number
  /** Leave out items the wiki marks No Drop or No Trade: chat sometimes offers what cannot trade. */
  hideNoTrade: boolean
  /** One row per item, every tier read as one tier (shared/bazaarTiers.ts). */
  combineTiers: boolean
  /** With combineTiers, the tier every price is read at. */
  priceTier: number
  /** Only the last this-many days; 0 is every day. */
  sinceDays: number
  /** Only items an ingredient of, or made by, this tradeskill (shared/tradeskills.ts); '' is any. */
  tradeskill: string
  /** Only items a quest whose name contains this uses; '' is any. */
  quest: string
  /** Only items this class can use (a class code); '' is any. */
  cls: string
  /** Only this sort of item; '' is any. */
  kind: ItemKind | ''
  /** Leave out a price more than four times above or below the item's usual price (shared/bazaar.ts). */
  ignoreOutliers: boolean
}

/** The tab as it opens. */
export const DEFAULT_BAZAAR_SEARCH: BazaarSearchFields = {
  text: '',
  src: 'both',
  dir: 'all',
  show: 'all',
  minPrice: 0,
  hideNoTrade: true,
  combineTiers: false,
  priceTier: DEFAULT_PRICE_TIER,
  sinceDays: 0,
  tradeskill: '',
  quest: '',
  cls: '',
  kind: '',
  ignoreOutliers: true
}

/** The tab's list order as it opens: newest first. */
export const DEFAULT_BAZAAR_SORT: BazaarSort = { key: 'lastDay', desc: true }

/** A saved search: the fields, the order, the name the player gave it ('' = named from the search). */
export interface BazaarSavedSearch extends BazaarSearchFields {
  title: string
  sort: BazaarSort
  /** How many items the widget lists. */
  rows: number
}

export const BAZAAR_SEARCH_ROW_CHOICES = [3, 5, 8, 12] as const
const DEFAULT_ROWS = 5
const MAX_TEXT = 80
const MAX_TITLE = 40

const DIRS: readonly (TradeDir | 'all')[] = ['all', ...LEDGER_DIRS.map((d) => d.dir)]
const SOURCES: readonly TradeSource[] = ['both', 'ah', 'chat']
const SHOWS: readonly BazaarShow[] = ['all', 'wish', 'watched']
const SORT_KEYS: readonly BazaarSortKey[] = ['item', 'trend', 'asking', 'askingAvg', 'askingPredicted', 'move', 'offered', 'offers', 'volume', 'lastDay', 'src', 'sold', 'paid', 'merchant']

export function defaultBazaarSavedSearch(): BazaarSavedSearch {
  return { ...DEFAULT_BAZAAR_SEARCH, title: '', sort: { ...DEFAULT_BAZAAR_SORT }, rows: DEFAULT_ROWS }
}

function textOf(v: unknown, max: number, fallback: string): string {
  return typeof v === 'string' ? v.slice(0, max) : fallback
}

function boolOf(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback
}

function oneOf<T>(v: unknown, list: readonly T[], fallback: T): T {
  return list.includes(v as T) ? (v as T) : fallback
}

/** A whole number in [lo, hi], else the fallback. */
function intIn(v: unknown, lo: number, hi: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback
  return Math.min(hi, Math.max(lo, Math.round(v)))
}

function sortOf(v: unknown): BazaarSort {
  const s = typeof v === 'object' && v !== null ? (v as { key?: unknown; desc?: unknown }) : {}
  return { key: oneOf(s.key, SORT_KEYS, DEFAULT_BAZAAR_SORT.key), desc: boolOf(s.desc, DEFAULT_BAZAAR_SORT.desc) }
}

/** A search stored before the tab read the Auction House read trade chat, and goes on listing what it listed. */
function sourceOf(r: Record<string, unknown>, fallback: TradeSource): TradeSource {
  if (r.src === undefined && Object.keys(r).length > 0) return 'chat'
  return oneOf(r.src, SOURCES, fallback)
}

/** Any stored value to a saved search. Never throws. */
export function normalizeBazaarSavedSearch(raw: unknown): BazaarSavedSearch {
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const d = DEFAULT_BAZAAR_SEARCH
  const minPrice = typeof r.minPrice === 'number' && Number.isFinite(r.minPrice) && r.minPrice > 0 ? r.minPrice : 0
  return {
    title: textOf(r.title, MAX_TITLE, ''),
    text: textOf(r.text, MAX_TEXT, d.text),
    src: sourceOf(r, d.src),
    dir: oneOf(r.dir, DIRS, d.dir),
    show: oneOf(r.show, SHOWS, d.show),
    minPrice,
    hideNoTrade: boolOf(r.hideNoTrade, d.hideNoTrade),
    combineTiers: boolOf(r.combineTiers, d.combineTiers),
    priceTier: intIn(r.priceTier, 0, BAZAAR_MAX_PRICE_TIER, d.priceTier),
    sinceDays: intIn(r.sinceDays, 0, 3650, d.sinceDays),
    tradeskill: oneOf(r.tradeskill, ['', ...TRADESKILLS] as readonly string[], d.tradeskill),
    quest: textOf(r.quest, MAX_TEXT, d.quest),
    cls: oneOf(r.cls, ['', ...CLASS_ABBRS] as readonly string[], d.cls),
    kind: oneOf(r.kind, ['', ...ITEM_KINDS] as readonly (ItemKind | '')[], d.kind),
    ignoreOutliers: boolOf(r.ignoreOutliers, d.ignoreOutliers),
    sort: sortOf(r.sort),
    rows: intIn(r.rows, 1, BAZAAR_SEARCH_ROW_CHOICES[BAZAAR_SEARCH_ROW_CHOICES.length - 1], DEFAULT_ROWS)
  }
}

/** The tab's current search, frozen: what "Pin to Overview" stores. Extra fields on `fields` are not kept. */
export function bazaarSavedSearchOf(fields: BazaarSearchFields, sort: BazaarSort): BazaarSavedSearch {
  return normalizeBazaarSavedSearch({ ...fields, sort, title: '', rows: DEFAULT_ROWS })
}

/** The fields alone, to put a saved search back on the tab. */
export function bazaarSearchFieldsOf(s: BazaarSavedSearch): BazaarSearchFields {
  return {
    text: s.text,
    src: s.src,
    dir: s.dir,
    show: s.show,
    minPrice: s.minPrice,
    hideNoTrade: s.hideNoTrade,
    combineTiers: s.combineTiers,
    priceTier: s.priceTier,
    sinceDays: s.sinceDays,
    tradeskill: s.tradeskill,
    quest: s.quest,
    cls: s.cls,
    kind: s.kind,
    ignoreOutliers: s.ignoreOutliers
  }
}

function priceWord(pp: number): string | null {
  if (pp <= 0) return null
  return MIN_PRICES.find((m) => m.pp === pp)?.label ?? `${pp.toLocaleString('en-US')}P and up`
}

/**
 * The widget's name: the player's own, else a few words from the search ("Auction House: rapier,
 * selling, 1K and up"; "Trade chat: ..." for one that reads only that). Only what narrows the list is named.
 */
export function bazaarSearchLabel(s: BazaarSavedSearch): string {
  if (s.title.trim() !== '') return s.title.trim()
  const parts: string[] = []
  const text = s.text.trim()
  if (text !== '') parts.push(text)
  if (s.show === 'wish') parts.push('wish list')
  if (s.show === 'watched') parts.push('watchlist')
  if (s.tradeskill !== '') parts.push(s.tradeskill)
  if (s.quest.trim() !== '') parts.push(`quest ${s.quest.trim()}`)
  if (s.cls !== '') parts.push(classDisplayName(s.cls as ClassAbbr))
  if (s.kind !== '') parts.push(ITEM_KIND_LABEL[s.kind].toLowerCase())
  if (s.dir !== 'all') parts.push(LEDGER_DIR_LABEL[s.dir].toLowerCase())
  const price = priceWord(s.minPrice)
  if (price !== null) parts.push(price)
  const name = TRADE_SOURCE_LABEL[s.src === 'chat' ? 'chat' : 'ah']
  return parts.length === 0 ? name : `${name}: ${parts.join(', ')}`
}
