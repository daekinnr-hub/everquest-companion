// shared/auctionLedger.ts — the Auction House tab's ONE ledger (owner, 2026-12-16): every sale, purchase and take-down
// of the player's own (shared/auctionHouse.ts) and every trade chat offer as said (shared/bazaar.ts), in one list with
// a Type and a Direction, plus and minus money and a running total.
//
// CHAT PRICES ARE NEVER MONEY. An offer carries what was asked or offered for one (`price`) and no `net`, so it can
// reach no total. A sale made while away has its money and no item name, so a filter that asks what the item is cannot
// keep it; the ledger says how many it left out and what they came to.
//
// Two steps, as the Bazaar list does it (shared/bazaar.ts): `ledgerLines` builds and orders every line once per
// snapshot, `ledgerOf` only picks, so a keystroke in the search does not rebuild thousands of lines. Here rather than
// in the renderer because the renderer never filters served rows (owner ruling 4). Pure, relative imports.

import type { AhRow, AuctionHouseSnap } from './auctionHouse'
import { listedPriceOf } from './auctionHouse'
import type { BazaarSnap, TradeDir } from './bazaar'
import { quoteSpeakers } from './bazaarQuotes'
import { compareSortValues, type ColumnSort, type SortValue } from './tableSort'

/** Where a line comes from: the player's own trades, or trade chat. */
export type LedgerSource = 'ah' | 'chat'

export interface LedgerDirDef {
  dir: TradeDir
  src: LedgerSource
  label: string
}

/** The Direction choices, in the order the filter lists them. */
export const LEDGER_DIRS: readonly LedgerDirDef[] = [
  { dir: 'sold', src: 'ah', label: 'Sale' },
  { dir: 'bought', src: 'ah', label: 'Purchase' },
  { dir: 'down', src: 'ah', label: 'Taken down' },
  { dir: 'sell', src: 'chat', label: 'Selling' },
  { dir: 'buy', src: 'chat', label: 'Buying' },
  { dir: 'trade', src: 'chat', label: 'Trading' }
]

/** The directions a side has; every one while both are read. */
export function ledgerDirsOf(src: LedgerSource | 'both'): LedgerDirDef[] {
  return LEDGER_DIRS.filter((d) => src === 'both' || d.src === src)
}

/** The direction to keep when the side read changes: one the new side lacks would list nothing. */
export function dirUnder(dir: TradeDir | 'all', src: LedgerSource | 'both'): TradeDir | 'all' {
  return ledgerDirsOf(src).some((d) => d.dir === dir) ? dir : 'all'
}

export const LEDGER_DIR_LABEL = Object.fromEntries(LEDGER_DIRS.map((d) => [d.dir, d.label])) as Record<TradeDir, string>
export const LEDGER_SRC_LABEL: Record<LedgerSource, string> = { ah: 'Auction House', chat: 'Trade chat' }
/** What an away sale's Item cell says. */
export const AWAY_SALE = 'Sold while you were away'

export interface LedgerLine {
  id: string
  src: LedgerSource
  dir: TradeDir
  /** The log's own date and time: `2026-12-12`, `16:04:43`. */
  day: string
  at: string
  /** The base name; null for a sale made while away. */
  item: string | null
  tier: number
  count: number | null
  /** Platinum for one: what it sold for, what was paid, or what chat asked or offered. Null when nobody said. */
  price: number | null
  /** Platinum in (+) or out (-). Null for anything that is not money: every chat line, a take-down. */
  net: number | null
  /** A sale's or purchase's whole price, before the commission. */
  gross: number | null
  who: string | null
  /** The chat line as said. */
  msg: string | null
  /** A sale made while away: its price is worked out from its money, for the whole listing, however many it held. */
  away: boolean
  /** A trade a read of the Parcels window named (a sale made while away) or added (shared/auctionParcels.ts). */
  parcels?: 'named' | 'added'
}

/** What the line under a name says of a trade the Parcels window named or added. */
export const PARCELS_NOTE: Record<'named' | 'added', string> = {
  named: 'Sold while you were away: named from the Parcels window',
  added: 'From the Parcels window'
}

/** How to name the sales made while away (owner, 2026-12-18): a read of the Parcels window before the money is taken. */
export const NAME_AWAY_SALES = 'Open Merchant > Parcels in game and press the camera on the Event Log overlay (or paste a screenshot) before you retrieve the money: a retrieved parcel leaves the window.'

/** A trade's money. A sale made while away has only what it paid, so its price is worked out from that. */
function moneyOf(r: AhRow): Pick<LedgerLine, 'dir' | 'price' | 'net' | 'gross' | 'away'> {
  if (r.kind === 'down') return { dir: 'down', price: null, net: null, gross: null, away: false }
  if (r.item === undefined && r.net !== undefined) {
    const listed = listedPriceOf(r.net)
    return { dir: 'sold', price: listed, gross: listed, net: r.net, away: true }
  }
  const gross = r.gross ?? null
  const price = gross === null ? null : gross / Math.max(1, r.count ?? 1)
  if (r.kind === 'buy') return { dir: 'bought', price, gross, net: gross === null ? null : -gross, away: false }
  return { dir: 'sold', price, gross, net: r.net ?? null, away: false }
}

function ownLine(r: AhRow, i: number): LedgerLine {
  const line: LedgerLine = { id: `a${String(i)}`, src: 'ah', day: r.day, at: r.at, item: r.item ?? null, tier: r.tier ?? 0, count: r.count ?? null, who: r.who ?? null, msg: null, ...moneyOf(r) }
  return r.parcels === undefined ? line : { ...line, parcels: r.parcels }
}

/** Oldest first; his own trade before a chat line of the same second. */
const byTime = (a: LedgerLine, b: LedgerLine): number => {
  const [x, y] = [`${a.day} ${a.at}`, `${b.day} ${b.at}`]
  return x < y ? -1 : x > y ? 1 : a.src === b.src ? 0 : a.src === 'ah' ? -1 : 1
}

/** Every line of both sources, oldest first. */
export function ledgerLines(ah: AuctionHouseSnap | null, chat: BazaarSnap | null): LedgerLine[] {
  const offers = (chat?.rows ?? []).flatMap((r) =>
    (r.quotes ?? []).map((q, j): LedgerLine => ({
      id: `c${r.day}${r.dir}${r.item}${String(r.tier)}.${String(j)}`,
      src: 'chat',
      dir: r.dir,
      day: r.day,
      at: q.at,
      item: r.item,
      tier: r.tier,
      count: null,
      price: q.price ?? null,
      net: null,
      gross: null,
      who: q.who,
      msg: q.msg,
      away: false
    }))
  )
  return [...(ah?.rows ?? []).map(ownLine), ...offers].sort(byTime)
}

const DAY_MS = 86_400_000

/** Whether `day` is one of the last `days` up to and with `today`; 0 is every day. */
export function inLastDays(day: string, days: number, today: string): boolean {
  return days <= 0 || (Date.parse(today) - Date.parse(day)) / DAY_MS < days
}

/** What the ledger keeps. `itemKept` answers for an item name. */
export interface LedgerQuery {
  src: LedgerSource | 'both'
  dir: TradeDir | 'all'
  /** Only the last this-many days up to `today`; 0 is every day. */
  days: number
  today: string
  /** Keep lines at this much for one, or more. */
  minPrice: number
  text: string
  /** A filter beside the text asks what the item is, so a line with no item name cannot pass. */
  asksItem: boolean
  itemKept?: (item: string, tier: number) => boolean
}

export interface LedgerRow extends LedgerLine {
  /** Platinum so far, over the lines kept, in time order. Null on a line that is not money. */
  balance: number | null
}

export interface Ledger {
  /** Oldest first. */
  rows: LedgerRow[]
  /** Sales made while away that an item filter left out, and their money. */
  leftOut: number
  leftOutNet: number
}

function passes(r: LedgerLine, q: LedgerQuery): boolean {
  if (q.src !== 'both' && r.src !== q.src) return false
  if (q.dir !== 'all' && r.dir !== q.dir) return false
  if (q.minPrice > 0 && !(r.price !== null && r.price >= q.minPrice)) return false
  return inLastDays(r.day, q.days, q.today)
}

/** Whether the line's item passes what is asked of it; null when it names none and something is. */
function itemPasses(r: LedgerLine, q: LedgerQuery, text: string): boolean | null {
  if (r.item === null) return text !== '' || q.asksItem ? null : true
  if (text !== '' && !r.item.toLowerCase().includes(text)) return false
  return q.itemKept?.(r.item, r.tier) !== false
}

/** The lines the query keeps, oldest first, each with the running total over them. */
export function ledgerOf(lines: readonly LedgerLine[], q: LedgerQuery): Ledger {
  const text = q.text.trim().toLowerCase()
  const out: Ledger = { rows: [], leftOut: 0, leftOutNet: 0 }
  let balance = 0
  for (const r of lines) {
    if (!passes(r, q)) continue
    const kept = itemPasses(r, q, text)
    if (kept === null) {
      out.leftOut++
      out.leftOutNet += r.net ?? 0
    }
    if (kept !== true) continue
    if (r.net !== null) balance += r.net
    out.rows.push({ ...r, balance: r.net === null ? null : balance })
  }
  return out
}

/** One item's own lines, at one tier or at every one (`tier` null), under the side and days shown. */
export function itemLines(lines: readonly LedgerLine[], item: string, tier: number | null, q: Pick<LedgerQuery, 'src' | 'days' | 'today'>): LedgerLine[] {
  return ledgerOf(lines, { ...q, dir: 'all', minPrice: 0, text: '', asksItem: true, itemKept: (i, t) => i === item && (tier === null || t === tier) }).rows
}

/** Everyone named in these lines, busiest first, then A to Z. */
export function ledgerPeople(rows: readonly LedgerLine[]): string[] {
  return quoteSpeakers(rows.flatMap((r) => (r.who === null ? [] : [{ who: r.who }])))
}

/** One person's lines; everyone's for null. */
export function ledgerBy<T extends LedgerLine>(rows: readonly T[], who: string | null): readonly T[] {
  return who === null ? rows : rows.filter((r) => r.who === who)
}

/** Sales made while away in the days and prices shown, whether or not a filter left them out: none can be told by item. */
export function awaySales(l: Ledger): number {
  return l.leftOut + l.rows.filter((r) => r.away).length
}

export interface LedgerTotals {
  in: number
  out: number
  /** What the Auction House kept of the sales. */
  commission: number
  sales: number
  purchases: number
  /** Items bought, every copy counted. */
  bought: number
  offers: number
}

/** The tiles: money in, money out, and how many chat offers, which are no money. */
export function ledgerTotals(rows: readonly LedgerRow[]): LedgerTotals {
  const t: LedgerTotals = { in: 0, out: 0, commission: 0, sales: 0, purchases: 0, bought: 0, offers: 0 }
  for (const r of rows) {
    if (r.src === 'chat') t.offers++
    else if (r.dir === 'sold') {
      t.sales++
      t.in += r.net ?? 0
      t.commission += (r.gross ?? r.net ?? 0) - (r.net ?? 0)
    } else if (r.dir === 'bought') {
      t.purchases++
      t.out -= r.net ?? 0
      t.bought += r.count ?? 1
    }
  }
  return t
}

// ---- order -------------------------------------------------------------------------------------

export type LedgerSortKey = 'when' | 'item' | 'count' | 'src' | 'dir' | 'price' | 'net' | 'who' | 'msg'
export type LedgerSort = ColumnSort<LedgerSortKey>
/** Newest first. */
export const DEFAULT_LEDGER_SORT: LedgerSort = { key: 'when', dir: 'desc' }
/** A column's first click: words A to Z, times and numbers newest or biggest first. */
export function firstLedgerSortDir(key: LedgerSortKey): LedgerSort['dir'] {
  return key === 'when' || key === 'count' || key === 'price' || key === 'net' ? 'desc' : 'asc'
}

const VALUE: Record<LedgerSortKey, (r: LedgerLine) => SortValue> = {
  when: (r) => `${r.day} ${r.at}`,
  item: (r) => (r.item === null ? null : `${r.item} ${String(r.tier)}`),
  count: (r) => r.count,
  src: (r) => LEDGER_SRC_LABEL[r.src],
  dir: (r) => LEDGER_DIR_LABEL[r.dir],
  price: (r) => r.price,
  net: (r) => r.net,
  who: (r) => r.who,
  msg: (r) => r.msg
}

const none = (v: SortValue): boolean => v === null || v === undefined

/** `rows` (oldest first) in the chosen order: a line with no value last either way, ties newest first. */
export function sortLedger<T extends LedgerLine>(rows: readonly T[], sort: LedgerSort): T[] {
  // The order they are in, or its reverse: no need to compare thousands of them.
  if (sort.key === 'when') return sort.dir === 'asc' ? [...rows] : [...rows].reverse()
  const sign = sort.dir === 'asc' ? 1 : -1
  return rows
    .map((r, i) => ({ r, i, v: VALUE[sort.key](r) }))
    .sort((a, b) => {
      if (none(a.v) || none(b.v)) return Number(none(a.v)) - Number(none(b.v)) || b.i - a.i
      return sign * compareSortValues(a.v, b.v) || b.i - a.i
    })
    .map((x) => x.r)
}

// ---- what Export CSV writes --------------------------------------------------------------------

const BOM = String.fromCharCode(0xfeff)
const HEADER = ['Date', 'Time', 'Type', 'Direction', 'Item', 'Tier', 'Count', 'Price each (plat)', 'Total (plat)', 'Who', 'Message']

/** One field, quoted when it holds a comma, a quote or a line break; text that starts as a formula would is defused. */
function field(v: string | number | null): string {
  const s = v === null ? '' : String(v)
  const safe = typeof v === 'string' && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** The CSV text, with a byte-order mark so Excel reads it as UTF-8. An away sale's price is worked out, and not for one, so its column is empty. */
export function ledgerCsv(rows: readonly LedgerLine[]): string {
  const lines = rows.map((r) => [r.day, r.at, LEDGER_SRC_LABEL[r.src], LEDGER_DIR_LABEL[r.dir], r.item ?? AWAY_SALE, r.tier, r.count, r.away ? null : r.price, r.net, r.who, r.msg].map(field).join(','))
  return `${BOM}${[HEADER.join(','), ...lines].join('\r\n')}\r\n`
}

// ---- money in full -----------------------------------------------------------------------------

/** `12,825p`, `53.6p`, `3c`: the player's own money in full, never `13k`; what is under a silver in copper. */
export function coinText(pp: number): string {
  if (pp > 0 && pp < 0.1) return `${String(Math.round(pp * 1000))}c`
  return `${pp.toLocaleString('en-US', { maximumFractionDigits: 1 })}p`
}

/** `+950p`, `-80p`; nothing in front of zero. */
export function signedCoin(pp: number): string {
  return `${pp > 0 ? '+' : pp < 0 ? '-' : ''}${coinText(Math.abs(pp))}`
}
