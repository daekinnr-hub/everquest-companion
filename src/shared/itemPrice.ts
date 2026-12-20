// shared/itemPrice.ts — WHAT ONE OF AN ITEM IS WORTH, to help put it up at the Auction House: the Inventory tab's four
// price columns (owner, 2026-12-17: "if a user sells an item, the wiki contains the price, or the user types the price
// in, we should show the price for items in the inventory tab to help them put items up for auction"; "or a vendor
// OFFERS a price"; "sold should be the highest VENDOR SOLD or VENDOR OFFEREED price"; then "so 4 columns (hideable):
// VENDOR | WIKI | BAZAAR | Manual"). Pure, relative imports.
//
// EACH COLUMN SAYS ITS OWN SOURCE, empty when it knows nothing, all in platinum for one:
//   vendor  the HIGHEST a merchant paid him (a sale, priced for one off the offer before it) or offered him for one,
//           over the whole log (engine `auction_house_vendor.rs`); a price of nothing is no price;
//   wiki    the item page's `|merchant_value` (items.json `merchantValue`, copper; `absolutely nothing` is none);
//   bazaar  his newest own Auction House sale, for one (the hover lists them);
//   manual  the price he typed, kept in the Auction House watchlist (shared/bazaarWatch.ts `price`), so the price
//           typed on either tab is the other's too.
// No column picks among the others: nothing needs one combined price since the owner split them.
// Trade chat's offers are not a price here: they are someone's asking, not what the item fetched.

import type { AhRow, AuctionHouseSnap, MerchantPrice, VendorBest, VendorPaid } from './auctionHouse'
import { coinText } from './auctionLedger'
import { findWatch, setWatch, type BazaarWatch, type BazaarWatchlist } from './bazaarWatch'
import { merchantValueText } from './itemPageShot'

/** The four price columns, in the owner's order. */
export const PRICE_COLUMNS = ['vendor', 'wiki', 'bazaar', 'manual'] as const
export type PriceColumn = (typeof PRICE_COLUMNS)[number]

/** One of the player's own Auction House sales of the item. */
export interface OwnSale {
  /** the log's date and time of day */
  day: string
  at: string
  /** platinum for one */
  each: number
  count: number
}

/** The most a merchant paid and offered for one, in copper. */
export interface VendorFacts {
  offered?: VendorPaid
  sold?: VendorPaid
}

/** Everything known about an item's price; `sales` newest first. */
export interface PriceFacts {
  /** platinum for one, as he typed it */
  typed: number | null
  sales: readonly OwnSale[]
  vendor: VendorFacts | null
  /** the wiki page's `merchant_value`, in copper */
  wiki: number | null
}

export const NO_PRICE_FACTS: PriceFacts = { typed: null, sales: [], vendor: null, wiki: null }

/** The higher of a merchant's best sale and best offer for one, in copper; null when neither paid anything. */
export function vendorCopper(v: VendorFacts | null): number | null {
  const best = Math.max(v?.sold?.copper ?? 0, v?.offered?.copper ?? 0)
  return best > 0 ? best : null
}

const plat = (copper: number | null): number | null => (copper !== null && copper > 0 ? copper / 1000 : null)

/** The column's price for one, in platinum; null when it knows none. */
export function priceEach(f: PriceFacts, col: PriceColumn): number | null {
  switch (col) {
    case 'vendor':
      return plat(vendorCopper(f.vendor))
    case 'wiki':
      return plat(f.wiki)
    case 'bazaar':
      return f.sales[0]?.each ?? null
    case 'manual':
      return f.typed !== null && f.typed > 0 ? f.typed : null
  }
}

// ---- the log's side: his sales and the merchants' prices, by item ----------------------------------------

/** How a price is looked up: the name as the item pages and the log spell it, ` +N` and all (no ` +0`), lower case. */
export function priceKey(name: string): string {
  return name.trim().replace(/\s+\+0$/, '').toLowerCase()
}

const keyOf = (item: string, tier: number | undefined): string => priceKey(tier !== undefined && tier > 0 ? `${item} +${String(tier)}` : item)

export interface LogPrices {
  sales: ReadonlyMap<string, readonly OwnSale[]>
  vendor: ReadonlyMap<string, VendorFacts>
}

/** A sale's item and price for one; null for a sale made while away (no item), a purchase or a take-down. */
function saleOf(r: AhRow): { key: string; sale: OwnSale } | null {
  const gross = r.gross ?? 0
  if (r.kind !== 'sale' || r.item === undefined || !(gross > 0)) return null
  const count = Math.max(1, r.count ?? 1)
  return { key: keyOf(r.item, r.tier), sale: { day: r.day, at: r.at, each: gross / count, count } }
}

/** The higher of two prices for one; a tie keeps the first. */
const higher = (a: VendorPaid | undefined, b: VendorPaid | undefined): VendorPaid | undefined => (a === undefined || (b !== undefined && b.copper > a.copper) ? b : a)

/** His own Auction House sales by item, newest first. */
function ownSales(rows: readonly AhRow[]): Map<string, OwnSale[]> {
  const sales = new Map<string, OwnSale[]>()
  for (const r of rows) {
    const s = saleOf(r)
    if (s !== null) sales.set(s.key, [s.sale, ...(sales.get(s.key) ?? [])])
  }
  return sales
}

/**
 * The merchants' best sale and offer by item. A merchant's latest offer (`merchant`) stands in as the offer for an
 * item `vendor` lacks: state folded before the engine kept `vendor`.
 */
function vendorPrices(best: readonly VendorBest[], latest: readonly MerchantPrice[]): Map<string, VendorFacts> {
  const vendor = new Map<string, VendorFacts>()
  for (const v of best) {
    const k = priceKey(v.item)
    const had = vendor.get(k)
    vendor.set(k, { offered: higher(had?.offered, v.offered), sold: higher(had?.sold, v.sold) })
  }
  for (const m of latest) {
    const k = priceKey(m.item)
    const had = vendor.get(k)
    if (had?.offered === undefined && m.copper > 0) vendor.set(k, { ...had, offered: { copper: m.copper, ts: m.ts } })
  }
  return vendor
}

/** Every item's own sales (newest first) and merchant prices, keyed by `priceKey`. */
export function logPrices(ah: AuctionHouseSnap | null): LogPrices {
  return { sales: ownSales(ah?.rows ?? []), vendor: vendorPrices(ah?.vendor ?? [], ah?.merchant ?? []) }
}

// ---- the typed price, in the watchlist ---------------------------------------------------------------------

/** The item's base name and tier (` +N`), how a watch is keyed. */
export function baseAndTier(name: string): { item: string; tier: number } {
  const m = /^(.*?)\s+\+(\d+)$/.exec(name.trim())
  return m === null ? { item: name.trim(), tier: 0 } : { item: m[1], tier: Number(m[2]) }
}

/** The price he typed for one, from the watch that covers this item and tier (the one the watch panel shows). */
export function typedPrice(list: BazaarWatchlist, name: string): number | null {
  const { item, tier } = baseAndTier(name)
  return findWatch(list, item, tier)?.price ?? null
}

/**
 * The list with his price for one set (null takes it off). It goes on the watch the panel shows for the item and
 * tier; with none, a new watch of that tier that alerts on nothing. Taking the price off keeps the watch.
 */
export function withTypedPrice(list: BazaarWatchlist, name: string, price: number | null): BazaarWatchlist {
  const { item, tier } = baseAndTier(name)
  const had = findWatch(list, item, tier)
  const base: BazaarWatch = had ?? { item, tier, wts: false, wtb: false, wtsMax: null, wtsShare: null, wtbMin: null }
  if (had === null && price === null) return list
  const next: BazaarWatch = { ...base }
  if (price !== null && price > 0) next.price = price
  else delete next.price
  return setWatch(list, next)
}

// ---- what the cells say ---------------------------------------------------------------------------------

/** A cell's number: platinum in full, under a silver in copper (`coinText`, the Auction House tab's own). */
export const priceText = (each: number): string => coinText(each)

/** The column's cell text: its price for one, or nothing. */
export function priceCell(f: PriceFacts, col: PriceColumn): string {
  const each = priceEach(f, col)
  return each === null ? '' : priceText(each)
}

const pad2 = (n: number): string => String(n).padStart(2, '0')
/** The player's own date of a log time. */
const dayOf = (ts: number): string => {
  const d = new Date(ts)
  return `${String(d.getFullYear())}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/** Auction House sales listed in the hover before "and N more". */
const SALES_SHOWN = 6

function vendorLines(v: VendorFacts | null): string[] {
  const lines: string[] = []
  const sold = v?.sold
  if (sold !== undefined) {
    const many = (sold.count ?? 1) > 1 ? `, ${String(sold.count)} sold` : ''
    lines.push(`Most a merchant paid you for one: ${priceText(sold.copper / 1000)} (${dayOf(sold.ts)}${many})`)
  }
  if (v?.offered !== undefined) lines.push(`Most a merchant offered for one: ${priceText(v.offered.copper / 1000)} (${dayOf(v.offered.ts)})`)
  return lines.length > 0 ? lines : ['No merchant has paid or offered anything for it in your log']
}

function bazaarLines(sales: readonly OwnSale[]): string[] {
  if (sales.length === 0) return ['You have not sold it at the Auction House']
  const each = sales.map((s) => s.each)
  const range = sales.length > 1 ? `, ${priceText(Math.min(...each))} to ${priceText(Math.max(...each))}` : ''
  const head = `Your Auction House sales, for one (${String(sales.length)} sale${sales.length > 1 ? 's' : ''}${range}):`
  const rows = sales.slice(0, SALES_SHOWN).map((s) => `${s.day}: ${String(s.count)} at ${priceText(s.each)} each`)
  const more = sales.length > SALES_SHOWN ? [`and ${String(sales.length - SALES_SHOWN)} more`] : []
  return [head, ...rows, ...more]
}

function columnLines(f: PriceFacts, col: PriceColumn): string[] {
  switch (col) {
    case 'vendor':
      return vendorLines(f.vendor)
    case 'wiki':
      return [f.wiki === null ? 'The wiki gives no merchant value' : `Wiki merchant value: ${merchantValueText(f.wiki)}`]
    case 'bazaar':
      return bazaarLines(f.sales)
    case 'manual':
      return [f.typed === null ? 'No price of your own. Click to type one' : `Your price for one: ${priceText(f.typed)}. Click to change it`]
  }
}

/** The column's hover: where its price came from, and the stack's worth at it. */
export function priceTitle(f: PriceFacts, col: PriceColumn, count: number): string {
  const each = priceEach(f, col)
  const stack = each !== null && count > 1 ? [`${String(count)} of them: ${priceText(each * count)}`] : []
  return [...columnLines(f, col), ...stack].join('\n')
}
