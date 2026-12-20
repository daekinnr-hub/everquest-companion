// shared/auctionHouse.ts — THE `auctionHouse` MODULE'S SHAPE (owner, 2026-12-16): the player's own Auction House
// trades, off the log. The engine folds it (`auction_house.rs`, which shows every line it reads): each sale,
// purchase and take-down, and what merchants last offered per item. Pure, relative imports.
//
// What the log cannot say, so nothing here claims it: who bought from you, what you have listed and for how much,
// and anything another player lists. A sale made while you were away has its money and no item.

export const AUCTION_HOUSE_MODULE = 'auctionHouse'

/** What one of the player's own trades did. */
export type OwnDir = 'sold' | 'bought' | 'down'

export interface AhRow {
  ts: number
  /** The log's own date and time of day: `2026-12-12`, `16:04:43`. */
  day: string
  at: string
  kind: 'sale' | 'buy' | 'down'
  /** The base name; absent for a sale made while away. */
  item?: string
  tier?: number
  count?: number
  /** Platinum: what it sold for before the commission, or what was paid. */
  gross?: number
  /** Platinum: a sale's money after the commission. */
  net?: number
  /** Who a purchase was from. */
  who?: string
  /** When a sale's money was picked up; absent while it waits at the parcel merchant. */
  paid?: number
  /** The sale's money went to this other character's parcels. */
  sentTo?: string
  /** Not the log's alone: a sale made while away that a read of the Parcels window named, or a trade only that read
   *  shows (shared/auctionParcels.ts). */
  parcels?: 'named' | 'added'
}

/** What a merchant last said it would pay for one, in copper; `item` as the line spells it, ` +N` and all. */
export interface MerchantPrice {
  item: string
  copper: number
  ts: number
}

/** One price for one, in copper, and when; a sale also says how many it was. */
export interface VendorPaid {
  copper: number
  ts: number
  count?: number
}

/**
 * The most a merchant offered (`offered`) and paid (`sold`) for ONE of an item over the log (engine
 * `auction_house_vendor.rs`: a sale is priced for one off the offer the game printed just before it).
 */
export interface VendorBest {
  /** As the line spells it, ` +N` and all. */
  item: string
  offered?: VendorPaid
  sold?: VendorPaid
}

export interface AuctionHouseSnap {
  /** In log order. */
  rows: AhRow[]
  merchant: MerchantPrice[]
  /** Listings put up; the line names none of them. */
  listed: number
  /** Absent from an archive folded before 2026-12-17. */
  vendor?: VendorBest[]
}

/** The higher of two prices for one; a tie keeps the newer. */
function higher(a: VendorPaid | undefined, b: VendorPaid | undefined): VendorPaid | undefined {
  if (a === undefined) return b
  if (b === undefined) return a
  return b.copper > a.copper || (b.copper === a.copper && b.ts > a.ts) ? b : a
}

/** Two logs' vendor prices as one: each item's highest offer and highest sale across both. */
export function mergeVendor(older: readonly VendorBest[], newer: readonly VendorBest[]): VendorBest[] {
  const by = new Map<string, VendorBest>()
  for (const v of [...older, ...newer]) {
    const k = v.item.toLowerCase()
    const had = by.get(k)
    const offered = higher(had?.offered, v.offered)
    const sold = higher(had?.sold, v.sold)
    by.set(k, { item: had?.item ?? v.item, ...(offered === undefined ? {} : { offered }), ...(sold === undefined ? {} : { sold }) })
  }
  return [...by.values()]
}

/** What the Auction House keeps of a sale. Checked on 38 sale lines: 75 gives 71, 1,350 gives 1,282. */
const COMMISSION = 0.05

/** The price a sale made while away was listed at, worked out from its money: the lowest that pays this much. */
export function listedPriceOf(net: number): number {
  return Math.ceil(net / (1 - COMMISSION) - 1e-9)
}

function isSnap(x: unknown): x is AuctionHouseSnap {
  if (x === null || typeof x !== 'object') return false
  const s = x as Partial<Record<keyof AuctionHouseSnap, unknown>>
  return Array.isArray(s.rows) && Array.isArray(s.merchant) && typeof s.listed === 'number'
}

const waits = (r: AhRow): boolean => r.kind === 'sale' && r.paid === undefined && r.sentTo === undefined

/**
 * `older` then `newer` (an archived log, then a later one or the live log), or null when either is not this module's
 * state. A sale whose line is in the older log and whose money was picked up in the newer one reads there as a sale
 * made while away: the two are one sale, joined as the fold joins them, the oldest waiting one of that amount first.
 */
export function mergeAuctionHouse(older: unknown, newer: unknown): AuctionHouseSnap | null {
  if (!isSnap(older) || !isSnap(newer)) return null
  const rows = older.rows.map((r) => ({ ...r }))
  const waiting = rows.filter(waits)
  for (const r of newer.rows) {
    const at = r.kind === 'sale' && r.item === undefined ? waiting.findIndex((w) => w.net === r.net) : -1
    if (at < 0) rows.push(r)
    else waiting.splice(at, 1)[0].paid = r.paid
  }
  const merchant = new Map<string, MerchantPrice>()
  for (const m of [...older.merchant, ...newer.merchant]) {
    const had = merchant.get(m.item.toLowerCase())
    if (had === undefined || had.ts <= m.ts) merchant.set(m.item.toLowerCase(), m)
  }
  const vendor = mergeVendor(older.vendor ?? [], newer.vendor ?? [])
  return { rows, merchant: [...merchant.values()], listed: older.listed + newer.listed, vendor }
}
