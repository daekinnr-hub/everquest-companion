// shared/auctionGraphs.ts — what the Auction House tab's four graphs draw, off the ledger's lines as filtered
// (owner, 2026-12-16): money by day with the running total, what sells, purchases against a merchant's price, and how
// busy trade chat is. The drawing is the renderer's (AuctionGraphs.tsx). Pure, relative imports.

import type { MerchantPrice } from './auctionHouse'
import type { LedgerLine } from './auctionLedger'

const DAY_MS = 86_400_000
const utc = (day: string): number => Date.parse(`${day}T00:00:00Z`)
const isoDay = (t: number): string => new Date(t).toISOString().slice(0, 10)
/** The item as the log spells it, ` +N` and all. */
const nameOf = (r: LedgerLine): string => `${r.item ?? ''}${r.tier > 0 ? ` +${String(r.tier)}` : ''}`

export interface MoneyDay {
  day: string
  /** Platinum from sales made while playing, and from those made while away, on the day it was picked up. */
  sold: number
  away: number
  out: number
  /** So far, this day included. */
  total: number
}

/** Every day from the first trade to today, the ones with nothing included; [] with no trade. */
export function moneyDays(rows: readonly LedgerLine[], today: string): MoneyDay[] {
  const by = new Map<string, Omit<MoneyDay, 'day' | 'total'>>()
  for (const r of rows) {
    if (r.net === null) continue
    const d = by.get(r.day) ?? { sold: 0, away: 0, out: 0 }
    by.set(r.day, d)
    if (r.net < 0) d.out -= r.net
    else if (r.away) d.away += r.net
    else d.sold += r.net
  }
  if (by.size === 0) return []
  const days = [...by.keys()].sort()
  const last = Math.max(utc(today), utc(days[days.length - 1]))
  const out: MoneyDay[] = []
  let total = 0
  for (let t = utc(days[0]); t <= last; t += DAY_MS) {
    const d = by.get(isoDay(t)) ?? { sold: 0, away: 0, out: 0 }
    total += d.sold + d.away - d.out
    out.push({ day: isoDay(t), ...d, total })
  }
  return out
}

export interface Seller {
  name: string
  /** Platinum he got for them, after the commission. */
  net: number
  count: number
}

/** What sold, the most platinum or the most copies first. A sale made while away has no item, so none is here. */
export function bestSellers(rows: readonly LedgerLine[], by: 'net' | 'count'): Seller[] {
  const g = new Map<string, Seller>()
  for (const r of rows) {
    if (r.dir !== 'sold' || r.item === null) continue
    const name = nameOf(r)
    const s = g.get(name) ?? { name, net: 0, count: 0 }
    g.set(name, s)
    s.net += r.net ?? 0
    s.count += r.count ?? 1
  }
  return [...g.values()].sort((a, b) => (by === 'net' ? b.net - a.net : b.count - a.count || b.net - a.net) || a.name.localeCompare(b.name))
}

export interface Bargain {
  name: string
  /** Platinum a merchant pays for one, and what he paid for one on average. */
  merchant: number
  paid: number
  count: number
  /** What a merchant would give for all of them, less what he paid. */
  gain: number
}

export interface Bargains {
  /** The best first. */
  items: Bargain[]
  /** Purchases of a known merchant price, how many of them were under it, and purchases of no known one. */
  known: number
  under: number
  unknown: number
  /** Every item of a known merchant price, and what they all came to. */
  count: number
  gain: number
}

/** What he bought against what a merchant last said it pays for one. */
export function bargainsOf(rows: readonly LedgerLine[], merchants: readonly MerchantPrice[]): Bargains {
  const price = new Map(merchants.map((m) => [m.item.toLowerCase(), m.copper / 1000]))
  const g = new Map<string, Bargain & { spent: number }>()
  const out: Bargains = { items: [], known: 0, under: 0, unknown: 0, count: 0, gain: 0 }
  for (const r of rows) {
    if (r.dir !== 'bought' || r.gross === null || r.price === null) continue
    const name = nameOf(r)
    const merchant = price.get(name.toLowerCase())
    if (merchant === undefined) {
      out.unknown++
      continue
    }
    out.known++
    if (r.price < merchant) out.under++
    out.count += r.count ?? 1
    out.gain += merchant * (r.count ?? 1) - r.gross
    const b = g.get(name) ?? { name, merchant, paid: 0, count: 0, gain: 0, spent: 0 }
    g.set(name, b)
    b.count += r.count ?? 1
    b.spent += r.gross
    b.paid = b.spent / b.count
    b.gain = merchant * b.count - b.spent
  }
  out.items = [...g.values()].map(({ spent: _spent, ...b }) => b).sort((a, b) => b.gain - a.gain || a.name.localeCompare(b.name))
  return out
}

export interface ChatWeek {
  /** The Monday it starts. */
  day: string
  sell: number
  buy: number
  trade: number
}

const monday = (day: string): number => utc(day) - ((new Date(utc(day)).getUTCDay() + 6) % 7) * DAY_MS

/** Trade chat offers by week, from the first heard to this one, the silent weeks included; [] with none. */
export function chatWeeks(rows: readonly LedgerLine[], today: string): ChatWeek[] {
  const offers = rows.filter((r) => r.src === 'chat')
  if (offers.length === 0) return []
  const days = offers.map((r) => r.day).sort()
  const first = monday(days[0])
  const last = Math.max(monday(today), monday(days[days.length - 1]))
  const weeks = Array.from({ length: Math.round((last - first) / (7 * DAY_MS)) + 1 }, (_w, i): ChatWeek => ({ day: isoDay(first + i * 7 * DAY_MS), sell: 0, buy: 0, trade: 0 }))
  for (const r of offers) {
    if (r.dir === 'sell' || r.dir === 'buy' || r.dir === 'trade') weeks[Math.round((monday(r.day) - first) / (7 * DAY_MS))][r.dir]++
  }
  return weeks
}

/** How many of these offers were heard in the seven days up to and with today. */
export function offersThisWeek(rows: readonly LedgerLine[], today: string): number {
  return rows.filter((r) => r.src === 'chat' && (utc(today) - utc(r.day)) / DAY_MS < 7).length
}
