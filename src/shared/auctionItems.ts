// shared/auctionItems.ts — the Auction House tab's "By item": the Bazaar's own entries (shared/bazaar.ts: asking,
// offered, average, predicted, tiers) with the player's own sales and purchases and the merchant's price beside them
// (owner, 2026-12-16). Every chat number comes from shared/bazaar.ts untouched, so a price here and the same search
// on an Overview widget cannot disagree. His own trades are only ever put beside them: never in a median, an average
// or a prediction. Pure, relative imports.

import type { AhRow, AuctionHouseSnap } from './auctionHouse'
import { coinText, inLastDays, type LedgerLine } from './auctionLedger'
import { TREND_DAYS, formatPlat, summarizeBazaarItems, type BazaarItem, type BazaarItems, type BazaarShape, type BazaarSnap, type CombinedTiers, type OwnTrade, type OwnTrades, type TierLine } from './bazaar'
import { DEFAULT_TIER_RATE } from './bazaarTiers'

export interface AuctionShape extends Omit<BazaarShape, 'today' | 'upgraded'> {
  /** Which side to read: the player's own trades, trade chat, or both. */
  src: 'both' | 'ah' | 'chat'
  today: string
}

/** An own trade with its item, before it is read at an entry's tier. */
type Trade = Omit<OwnTrade, 'price'> & { kind: AhRow['kind']; item: string; tier: number }

function tradesOf(ah: AuctionHouseSnap | null, s: AuctionShape): Trade[] {
  const out: Trade[] = []
  for (const r of ah?.rows ?? []) {
    if (r.item === undefined || !inLastDays(r.day, s.sinceDays ?? 0, s.today)) continue
    const count = Math.max(1, r.count ?? 1)
    const gross = r.gross ?? 0
    out.push({ kind: r.kind, item: r.item, tier: r.tier ?? 0, day: r.day, at: r.at, count, each: gross / count, gross, net: r.net ?? 0 })
  }
  return out
}

/** Every item name either side has, once. */
export function tradedItems(chat: BazaarSnap | null, ah: AuctionHouseSnap | null): string[] {
  return [...new Set([...(chat?.rows ?? []).map((r) => r.item), ...(ah?.rows ?? []).flatMap((r) => r.item ?? [])])]
}

/** The items the player traded himself: Hide No Drop never hides one, whatever its page says (bazaarFacts.ts). */
export function ownItems(ah: AuctionHouseSnap | null): ReadonlySet<string> {
  return new Set((ah?.rows ?? []).flatMap((r) => r.item ?? []))
}

/** `item +N` as the log spells it, lower case: how a merchant's offer is kept. */
const merchantKey = (item: string, tier: number): string => `${item}${tier > 0 ? ` +${String(tier)}` : ''}`.toLowerCase()

/** An entry for an item nobody offered in trade chat. */
function bare(key: string, item: string, tier: number, lastDay: string): BazaarItem {
  return {
    key,
    item,
    tier,
    lastDay,
    asking: null,
    offered: null,
    askingMove: null,
    askingAvg: null,
    offeredAvg: null,
    askingPredicted: null,
    offeredPredicted: null,
    sellOffers: 0,
    buyOffers: 0,
    trades: 0,
    outliers: 0,
    activeDays: 0,
    volume: null,
    points: [],
    quotes: []
  }
}

/** The combined reading of an item only the player traded: no chat price to measure a tier's worth by, so the usual rate. */
function bareCombined(trades: readonly Trade[], asked: number): CombinedTiers {
  return { rate: DEFAULT_TIER_RATE, tiers: [], at: trades.some((t) => t.tier > 0) ? asked : 0, atSeen: trades.length > 0 }
}

const newest = (a: OwnTrade, b: OwnTrade): number => `${b.day} ${b.at}`.localeCompare(`${a.day} ${a.at}`)

/** The combined entry's tier lines with the player's last sale and purchase at each, tiers only he traded included. */
function withOwnTiers(c: CombinedTiers, asking: number | null, trades: readonly Trade[]): CombinedTiers {
  const last = (tier: number, kind: AhRow['kind']): number | null =>
    trades.filter((t) => t.tier === tier && t.kind === kind && t.gross > 0).reduce<Trade | null>((n, t) => (n === null || `${t.day} ${t.at}` >= `${n.day} ${n.at}` ? t : n), null)?.each ?? null
  const had = new Map(c.tiers.map((t) => [t.tier, t]))
  const tiers = [...new Set([...had.keys(), ...trades.map((t) => t.tier)])].sort((a, b) => a - b)
  return {
    ...c,
    tiers: tiers.map((tier): TierLine => {
      const line = had.get(tier) ?? { tier, asking: null, offered: null, offers: 0, estimate: asking === null ? null : asking * c.rate ** (tier - c.at) }
      return { ...line, sold: last(tier, 'sale'), paid: last(tier, 'buy') }
    })
  }
}

/** One entry with the player's trades of it beside the chat's numbers. */
function withOwn(x: BazaarItem, trades: readonly Trade[], merchant: (item: string, tier: number) => number | null, today: string): BazaarItem {
  const c = x.combined
  const at = (t: Trade): OwnTrade => ({ day: t.day, at: t.at, count: t.count, each: t.each, gross: t.gross, net: t.net, price: c === undefined ? t.each : t.each * c.rate ** (c.at - t.tier) })
  const own: OwnTrades = {
    sold: trades.filter((t) => t.kind === 'sale').map(at).sort(newest),
    // A purchase whose payment line is missing has no price to show; the ledger lists it.
    paid: trades.filter((t) => t.kind === 'buy' && t.gross > 0).map(at).sort(newest),
    down: trades.filter((t) => t.kind === 'down').length,
    merchant: merchant(x.item, c === undefined ? x.tier : c.at)
  }
  const recent = trades.filter((t) => t.kind !== 'down' && inLastDays(t.day, TREND_DAYS, today))
  const days = new Set([...x.points.map((p) => p.day).filter((d) => inLastDays(d, TREND_DAYS, today)), ...recent.map((t) => t.day)])
  return {
    ...x,
    own,
    lastDay: trades.reduce((d, t) => (t.day > d ? t.day : d), x.lastDay),
    activeDays: days.size,
    volume: (x.volume ?? 0) + recent.reduce((s, t) => s + t.gross, 0) || null,
    ...(c === undefined ? {} : { combined: withOwnTiers(c, x.asking, trades) })
  }
}

/**
 * Every entry the shape gives, in no order: the expensive half, like `summarizeBazaarItems`, which it starts from.
 * `selectBazaarItems` (shared/bazaar.ts) picks and orders them.
 */
export function summarizeAuctionItems(chat: BazaarSnap | null, ah: AuctionHouseSnap | null, s: AuctionShape): BazaarItems {
  const { src, today, combineTiers } = s
  const trades = src === 'chat' ? [] : tradesOf(ah, s)
  const upgraded = new Set(trades.filter((t) => t.tier > 0).map((t) => t.item))
  const base = summarizeBazaarItems(src === 'ah' ? null : chat, { ...s, upgraded })
  if (src === 'chat') return base
  const prices = new Map((ah?.merchant ?? []).map((m) => [m.item.toLowerCase(), m.copper / 1000]))
  const merchant = (item: string, tier: number): number | null => prices.get(merchantKey(item, tier)) ?? null
  const keyOf = (item: string, tier: number): string => (combineTiers === true ? item : `${item}|${String(tier)}`)
  const mine = new Map<string, Trade[]>()
  for (const t of trades) {
    const key = keyOf(t.item, t.tier)
    const had = mine.get(key)
    if (had === undefined) mine.set(key, [t])
    else had.push(t)
  }
  const seen = new Set(base.items.map((x) => x.key))
  const extra = [...mine].filter(([key]) => !seen.has(key)).map(([key, ts]) => {
    const combined = combineTiers === true ? bareCombined(ts, s.priceTier ?? 0) : undefined
    return { ...bare(key, ts[0].item, combined === undefined ? ts[0].tier : combined.at, ts[0].day), ...(combined === undefined ? {} : { combined }) }
  })
  return { ...base, items: [...base.items, ...extra].map((x) => withOwn(x, mine.get(x.key) ?? [], merchant, today)) }
}

/** The entry a pick names (`item|tier`): its own, else the same item at another tier (All tiers as one was switched). */
export function pickedItem(items: readonly BazaarItem[], pick: string | null): BazaarItem | null {
  if (pick === null) return null
  const name = pick.split('|')[0]
  return items.find((i) => i.key === pick) ?? items.find((i) => i.item === name) ?? null
}

/**
 * The entry a name pressed in the ledger opens: any item with a line listed, out of every entry. The By item list's own
 * filters ask other questions (a price floor reads an item's newest median, the ledger each line's price), so an item
 * can have a line here and no row there.
 */
export function ledgerItem(every: readonly BazaarItem[], rows: readonly LedgerLine[], pick: string | null): BazaarItem | null {
  const x = pickedItem(every, pick)
  return x !== null && rows.some((r) => r.item === x.item) ? x : null
}

// ---- one item in words -------------------------------------------------------------------------

/** What one went for: exact, or with ≈ when All tiers as one moved it to another tier. */
export function ownPriceText(t: Pick<OwnTrade, 'each' | 'price'>): string {
  return `${t.price === t.each ? '' : '≈'}${coinText(t.price)}`
}

/** What one went for on average over the last seven days, every copy counted; null with none. */
export function weekAverage(trades: readonly OwnTrade[], today: string): number | null {
  const week = trades.filter((t) => inLastDays(t.day, 7, today))
  const copies = week.reduce((s, t) => s + t.count, 0)
  return copies === 0 ? null : week.reduce((s, t) => s + t.price * t.count, 0) / copies
}

/** What the player's trades of one item come to. */
export function ownTotals(own: OwnTrades | undefined): { sold: number; soldNet: number; bought: number; boughtFor: number } {
  const sum = (trades: readonly OwnTrade[] | undefined, of: (t: OwnTrade) => number): number => (trades ?? []).reduce((s, t) => s + of(t), 0)
  return { sold: sum(own?.sold, (t) => t.count), soldNet: sum(own?.sold, (t) => t.net), bought: sum(own?.paid, (t) => t.count), boughtFor: sum(own?.paid, (t) => t.gross) }
}

/** The lowest and highest anyone in trade chat asked, or null when nobody named a price. */
export function askingRange(x: BazaarItem): [number, number] | null {
  const lows = x.points.flatMap((p) => p.sell.low ?? [])
  return lows.length === 0 ? null : [Math.min(...lows), Math.max(...x.points.flatMap((p) => p.sell.high ?? []))]
}

/** `12% under`, `40% over`, `the same as`. */
function against(a: number, b: number): string {
  const pct = Math.round(Math.abs(a / b - 1) * 100)
  return pct === 0 ? 'the same as' : `${String(pct)}% ${a < b ? 'under' : 'over'}`
}

/** The player's own last prices set against what chat asks and a merchant pays, a sentence each; '' with nothing to set. */
export function itemVerdict(x: BazaarItem): string {
  const sold = x.own?.sold[0]
  const paid = x.own?.paid[0]
  const merchant = x.own?.merchant ?? null
  const says: string[] = []
  if (sold !== undefined && x.asking !== null) says.push(`Your last sale, ${ownPriceText(sold)}, was ${against(sold.price, x.asking)} what trade chat asks (${formatPlat(x.asking)}).`)
  if (sold !== undefined && merchant !== null) {
    const got = sold.net / sold.count
    says.push(`After the 5% you got ${ownPriceText({ each: got, price: got * (sold.price / sold.each) })} each; a merchant pays ${coinText(merchant)}.`)
  }
  const others = [...(x.asking === null ? [] : [`trade chat asks ${formatPlat(x.asking)}`]), ...(merchant === null ? [] : [`a merchant pays ${coinText(merchant)}`])]
  if (paid !== undefined && others.length > 0) says.push(`You last paid ${ownPriceText(paid)}; ${others.join(' and ')}.`)
  return says.join(' ')
}
