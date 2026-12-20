// aaRecommend.ts — what to spend AA points on next, for the Alt. Advancement tab's Recommendations and
// its "Spend your points" card (owner, 2026-11-25: "The recommendations"). Pure.
//
// Only rows the combo can use and buy with points (shared/aaBoard.ts `buyable`). The PLAN buys the
// cheapest next rank first, a rank at a time, until the points run out; each item then says how far
// the plan reaches it ("fits your 20 points", "fits to rank 2"). A rank whose price is not stated is
// listed but never planned. Points never buy Banestrike (Slayer achievements) or the reincarnation lines.

import { AA_POINT_CAP } from './aaPointsWarn'
import { aaOnePerKey, type AaBoardRow } from './aaBoard'
import { aaEffectValue } from './aaEffects'
import { aaRankCosts } from './aaRanks'

/** No more AA points are earned at this many unspent points (the mockup's "points bank up to 50"). */
export const AA_BANK_CAP = AA_POINT_CAP

export interface AaRecItem {
  b: AaBoardRow
  /** The next rank's price; null when the table does not state it. */
  next: number | null
  /** Points from the held rank to the top. */
  toMax: number
  /** What the next rank gives; null when it has no number. */
  gives: string | null
  /** The rank the plan reaches with the points given. */
  reach: number
}

export interface AaRecs {
  /** Cheapest next rank first, then the least to max, then by name. */
  items: AaRecItem[]
  /** Points the plan spends. */
  used: number
  /** Points to max every item. */
  total: number
}

/** One rank's price from the corrected cost cell; null when unstated. */
const priceAt = (b: AaBoardRow, rank: number): number | null => aaRankCosts(b.r.row)[rank - 1] ?? null

const orderOf = (n: number | null): number => n ?? Number.POSITIVE_INFINITY

/** Points from the held rank to the top (the list's second sort key, and the plan's tie-break so the two agree). */
const toMaxOf = (b: AaBoardRow): number => (b.cost === null ? 0 : b.cost.total - b.cost.spent)

/** The cheapest next rank among the rows at their planned ranks; null when none has a stated price. */
function cheapestStep(rows: readonly AaBoardRow[], reach: ReadonlyMap<AaBoardRow, number>): { b: AaBoardRow; c: number } | null {
  let best: { b: AaBoardRow; c: number } | null = null
  for (const b of rows) {
    const k = reach.get(b) ?? 0
    const c = k < b.max ? priceAt(b, k + 1) : null
    if (c === null) continue
    if (best === null || c < best.c || (c === best.c && (toMaxOf(b) < toMaxOf(best.b) || (toMaxOf(b) === toMaxOf(best.b) && b.r.key < best.b.r.key)))) best = { b, c }
  }
  return best
}

/** The next ranks to buy and how far `budget` points go, cheapest first. */
export function aaRecommend(board: readonly AaBoardRow[], budget: number): AaRecs {
  const rows = aaOnePerKey(board.filter((b) => b.buyable))
  const reach = new Map(rows.map((b) => [b, b.r.rank]))
  let left = Math.max(0, budget)
  for (let step = cheapestStep(rows, reach); step !== null && step.c <= left; step = cheapestStep(rows, reach)) {
    reach.set(step.b, (reach.get(step.b) ?? 0) + 1)
    left -= step.c
  }
  const items = rows.map((b) => ({
    b,
    next: b.cost?.next ?? null,
    toMax: toMaxOf(b),
    gives: aaEffectValue(b.effect, b.r.rank + 1),
    reach: reach.get(b) ?? b.r.rank
  }))
  items.sort((x, y) => orderOf(x.next) - orderOf(y.next) || x.toMax - y.toMax || x.b.r.key.localeCompare(y.b.r.key))
  return { items, used: Math.max(0, budget) - left, total: items.reduce((s, i) => s + i.toMax, 0) }
}

/** "fits your 20 points" / "fits to rank 2" / null, for one item of the plan. */
export function aaRecFit(item: AaRecItem, budget: number): string | null {
  if (item.reach >= item.b.max) return `fits your ${String(budget)} points`
  if (item.reach > item.b.r.rank) return `fits to rank ${String(item.reach)}`
  return null
}

export interface AaNotForPoints {
  /** Banestrike's rank and top; null when the table lacks it. */
  banestrike: { rank: number; max: number } | null
}

/** What points cannot buy: Banestrike (Slayer achievements) and the reincarnation lines. */
export function aaNotForPoints(board: readonly AaBoardRow[]): AaNotForPoints {
  const bane = board.find((b) => b.r.row.name === 'Banestrike')
  return { banestrike: bane === undefined ? null : { rank: bane.r.rank, max: bane.max } }
}

/**
 * The rows the Spend card lists: the ones the points actually buy (reach above their rank), first `max`, and
 * how many more the points also buy. The card said "6 of 6 points" over four rows because it listed the first
 * four of every buyable row, not the six the plan bought (UI review, 2026-12-11). With nothing bought (no
 * points), the first `max` of the plan.
 */
export function aaSpendRows(recs: AaRecs, max: number): { shown: AaRecItem[]; more: number; morePts: number } {
  const bought = recs.items.filter((i) => i.reach > i.b.r.rank)
  if (bought.length === 0) return { shown: recs.items.slice(0, max), more: 0, morePts: 0 }
  const rest = bought.slice(max)
  return { shown: bought.slice(0, max), more: rest.length, morePts: rest.reduce((s, i) => s + (aaItemSpend(i) ?? 0), 0) }
}

/** The points the plan spends on one row: the prices of the ranks from the held one to `reach`; null when one is unstated. */
export function aaItemSpend(i: AaRecItem): number | null {
  let sum = 0
  for (let k = i.b.r.rank + 1; k <= i.reach; k++) {
    const c = priceAt(i.b, k)
    if (c === null) return null
    sum += c
  }
  return sum
}
