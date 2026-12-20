// planner/bisLoadout.ts: CHOOSING THE LOADOUT from the scored lists `bisSheet.ts` builds, as indices into
// each cell's full list: the exact search (`bisSearch.ts`) over the top of every list, the bow's arrow,
// then the caps pass (`bisCaps.ts`). The tier board's choice is `chooseLoadout`; a player aiming for
// their own numbers (`bisAims.ts`) runs the same exact search and the same caps pass at other prices.
//
// PURE, relative value imports (the shared/planner house rule) so the node test runner loads it.

import type { GearRow } from './gear'
import { capsBind, cappedValue, improveUnderCaps, pastCapPoints, sumLoadout, type CapCell, type CapRules, type WornPart } from './bisCaps'
import { searchLoadout, type HasteRate, type SearchCandidate, type SearchCell } from './bisSearch'
import { PLAN_SLOTS, isAnyCell, type PlanSlotId } from './types'
import type { TierTerm } from './tierWeights'

/** How many candidates per cell the exact search tries. Runners-up read the full list. */
export const SEARCH_WIDTH = 12
/** How many per cell the caps pass may move between (plus the best by uncapped stats). */
const CAP_WIDTH = 30

/** One scored candidate, with what the readout and the caps pass need beside the search's numbers. */
export interface Scored extends SearchCandidate {
  row: GearRow
  terms: TierTerm[]
  /** its stats + its own positive haste, as if alone: the order the cell lists it in after `prio` */
  display: number
  /** the damage-first ratio (`damageFirst`); `base` carries it times `DAMAGE_FIRST` for the search */
  prio: number
  /** its stated stats, for the attribute caps the caps pass reads */
  attrs: GearRow['stats']
  /** its worn effect's share, so the caps pass counts one effect once (`bisCaps.WornPart`) */
  worn?: WornPart
}

/** PRIMARY before SECONDARY, so the two-hander rule sees the hand first; ANY cells last. */
export function searchOrder(): PlanSlotId[] {
  const hands: PlanSlotId[] = ['PRIMARY', 'SECONDARY']
  return [...hands, ...PLAN_SLOTS.filter((c) => !hands.includes(c) && !isAnyCell(c)), ...PLAN_SLOTS.filter(isAnyCell)]
}

/**
 * The indices into a cell's list the exact search tries: its top `SEARCH_WIDTH`, and in PRIMARY the top
 * `SEARCH_WIDTH` of EACH kind (one-handed or not, two-handed), in RANGE of bows and of the rest. The
 * search's variants filter PRIMARY to one kind and RANGE to the other, so a cut taken before that
 * filter could leave a variant nothing: on a board with both ratios in S, twelve two-handers above the
 * best one-hander's ratio left the one-hander variant no main hand, and a two-hander won PRIMARY
 * against a pair that out-scored it (found 2026-12-12 replaying the owner's board).
 */
function searchIndices(cell: PlanSlotId, list: readonly Scored[], floor = 0): number[] {
  const top = topKinds(cell, list)
  return floor <= 0 ? top : [...new Set([...top, ...hasteHolders(list, floor).map((s) => list.indexOf(s))])]
}

/** How many of a cell's items that reach the haste floor the searches always offer: the best of them first. */
const HASTE_WIDTH = 3

/** The first items in a list with at least `floor` haste: the ones the haste rule may keep. */
export function hasteHolders<T extends { haste: number }>(list: readonly T[], floor: number): T[] {
  if (floor <= 0) return []
  const out: T[] = []
  for (const s of list) {
    if (s.haste >= floor && s.haste > 0) out.push(s)
    if (out.length === HASTE_WIDTH) break
  }
  return out
}

function topKinds(cell: PlanSlotId, list: readonly Scored[]): number[] {
  const split = cell === 'PRIMARY' ? (s: Scored) => s.twoHand : cell === 'RANGE' ? (s: Scored) => s.bow === true : undefined
  if (split === undefined) return list.slice(0, SEARCH_WIDTH).map((_, i) => i)
  const kinds = [0, 0]
  const out: number[] = []
  list.forEach((s, i) => {
    const k = split(s) ? 1 : 0
    if (kinds[k] < SEARCH_WIDTH) {
      kinds[k]++
      out.push(i)
    }
  })
  return out
}

/**
 * The exact search (haste worth `rate.perPercent` a point, one item holding `rate.floor`) over the top `SEARCH_WIDTH` per cell (AMMO offered `arrow` for a bow), as indices into
 * each cell's full list, the arrow's index read back onto AMMO's list when the bow variant won. No caps.
 */
export function exactLoadout(order: readonly PlanSlotId[], lists: readonly Scored[][], arrow: Scored | undefined, rate: HasteRate): { choice: number[]; total: number } {
  const pools = order.map((cell, i) => searchIndices(cell, lists[i], rate.floor))
  const cells: SearchCell[] = order.map((cell, i) => ({
    candidates: pools[i].map((j) => lists[i][j]),
    isPrimary: cell === 'PRIMARY',
    isSecondary: cell === 'SECONDARY',
    isRange: cell === 'RANGE',
    ...(cell === 'AMMO' && arrow !== undefined ? { arrow } : {})
  }))
  const exact = searchLoadout(cells, rate)
  const ammo = order.indexOf('AMMO')
  const start = exact.choice.map((idx, i) => (exact.bow && i === ammo && idx >= 0 && arrow !== undefined ? lists[i].indexOf(arrow) : idx >= 0 ? pools[i][idx] : idx))
  const total = exact.total + withArrow(start, lists, arrow, [order.indexOf('RANGE'), ammo])
  return { choice: start, total }
}

/** Each list at the past-the-cap prices (`bisCaps.pastCapPoints`), best first; `twin` gives the entry it came from. */
function atSurplusPrices(lists: readonly Scored[][], choice: readonly number[], rules: CapRules): { lists: Scored[][]; twin: Map<Scored, Scored> } | undefined {
  const cells: CapCell[] = lists.map((list) => ({ list, isPrimary: false, isSecondary: false }))
  if (!capsBind(cells, choice, rules)) return undefined
  const sums = sumLoadout(cells, choice, rules)
  const twin = new Map<Scored, Scored>()
  const priced = lists.map((list) =>
    list
      .map((s) => {
        const base = pastCapPoints(s, s.base, sums, rules)
        const copy = { ...s, base, display: s.display + base - s.base }
        twin.set(copy, s)
        return copy
      })
      .sort((a, b) => b.prio - a.prio || b.display - a.display || a.row.name.localeCompare(b.row.name))
  )
  return { lists: priced, twin }
}

/** What the board pays: its caps and their rates (undefined: nothing counts), and one haste percent. */
export interface BoardPrices extends HasteRate {
  rules: CapRules | undefined
}

/**
 * The loadout, as indices into each cell's full list: the exact search, then the caps pass. When a cap
 * binds, the exact search runs a second time at the past-the-cap prices and the better of the two
 * ends wins; `surplus` is that order, for the runners-up.
 */
export function chooseLoadout(order: readonly PlanSlotId[], lists: readonly Scored[][], arrow: Scored | undefined, { rules, ...rate }: BoardPrices): { choice: number[]; total: number; surplus?: Scored[][] } {
  const exact = exactLoadout(order, lists, arrow, rate)
  if (rules === undefined) return exact
  const priced = atSurplusPrices(lists, exact.choice, rules)
  if (priced === undefined) return solveWithCaps(lists, exact.choice, { rules, arrow })
  const { twin } = priced
  const back = (s: Scored): Scored => twin.get(s) ?? s
  const surplus = priced.lists.map((list) => list.map(back))
  const arrowTwin = arrow === undefined ? undefined : priced.lists[order.indexOf('AMMO')].find((s) => back(s) === arrow)
  const again = exactLoadout(order, priced.lists, arrowTwin, rate).choice.map((idx, i) => (idx < 0 ? -1 : lists[i].indexOf(surplus[i][idx])))
  const ends = [exact.choice, again].map((start) => solveWithCaps(lists, start, { rules, arrow, surplus }))
  return { ...(ends[1].total > ends[0].total + 1e-6 ? ends[1] : ends[0]), surplus }
}

/** A bow whose AMMO came back empty (an arrow scores nothing on most boards) still gets its arrow when a copy is free; returns its points. */
function withArrow(choice: number[], lists: readonly Scored[][], arrow: Scored | undefined, [range, ammo]: readonly [number, number]): number {
  if (arrow === undefined || choice[ammo] >= 0 || choice[range] < 0 || lists[range][choice[range]].bow !== true) return 0
  if (choice.filter((idx, i) => idx >= 0 && lists[i][idx].key === arrow.key).length >= arrow.copies) return 0
  choice[ammo] = lists[ammo].indexOf(arrow)
  return arrow.base
}

/** Each cell's pool for the caps pass: the best by full score, plus the best by uncapped stats. */
function capPool(list: readonly Scored[], rules: CapRules): Scored[] {
  const uncapped = (s: Scored): number => s.terms.filter((t) => !rules.caps.has(t.chip)).reduce((sum, t) => sum + t.points, 0)
  const extra = [...list].sort((a, b) => uncapped(b) - uncapped(a)).slice(0, SEARCH_WIDTH)
  return [...new Set([...list.slice(0, CAP_WIDTH), ...extra, ...hasteHolders(list, rules.hasteFloor ?? 0)])]
}

/** What the caps pass reads: the caps, the bow's arrow, and each list at the past-the-cap prices when a cap binds. */
interface CapsPass {
  rules: CapRules
  arrow: Scored | undefined
  /** a loadout the pass may not leave: the player's targets stay as reached (`bisAims.ts`) */
  keeps?: (picks: readonly (Scored | undefined)[]) => boolean
  surplus?: readonly (readonly Scored[])[]
}

/** The choice under caps, as indices into each cell's full list; the loadout's capped value. A placed arrow stays in its pool. */
export function solveWithCaps(lists: readonly Scored[][], start: readonly number[], { rules, arrow, surplus, keeps }: CapsPass): { choice: number[]; total: number } {
  const pools = lists.map((list, i) => {
    const placed = start[i] >= 0 ? [list[start[i]]] : []
    return [...new Set([...capPool(list, rules), ...(surplus?.[i].slice(0, SEARCH_WIDTH) ?? []), ...placed])]
  })
  const cells: CapCell[] = searchOrder().map((cell, i) => ({
    list: pools[i],
    isPrimary: cell === 'PRIMARY',
    isSecondary: cell === 'SECONDARY',
    isRange: cell === 'RANGE',
    ...(cell === 'AMMO' && arrow !== undefined ? { arrowKey: arrow.key } : {})
  }))
  const choice = start.map((idx, i) => (idx < 0 ? -1 : pools[i].indexOf(lists[i][idx])))
  const total = improveUnderCaps(cells, choice, rules, keeps === undefined ? undefined : (c) => keeps(c.map((j, i) => (j < 0 ? undefined : pools[i][j]))))
  const out = choice.map((j, i) => (j < 0 ? -1 : lists[i].indexOf(pools[i][j])))
  // A bow the pass moved in keeps the bow rule too: its arrow goes in AMMO, priced under the caps.
  const ammo = searchOrder().indexOf('AMMO')
  const before = out[ammo]
  withArrow(out, lists, arrow, [searchOrder().indexOf('RANGE'), ammo])
  if (arrow === undefined || out[ammo] === before) return { choice: out, total }
  const priced = cells.map((c, i) => (i === ammo && !c.list.includes(arrow) ? { ...c, list: [...c.list, arrow] } : c))
  return { choice: out, total: cappedValue(priced, out.map((idx, i) => (idx < 0 ? -1 : priced[i].list.indexOf(lists[i][idx]))), rules) }
}

/** Cells `namedBeforeAny` never moves an item into or out of: the hands and Range carry the two-hander and bow rules, Ammo gives no stats. */
const KEPT_CELLS: ReadonlySet<PlanSlotId> = new Set(['PRIMARY', 'SECONDARY', 'RANGE', 'AMMO'])

/**
 * AN ITEM IN ITS OWN SLOT BEFORE AN ANY SLOT, THE BETTER OF A PAIR FIRST. An item not held is placed once
 * (`bisSheet.copiesOf`; owner, 2026-12-17: "sure" to a target in one slot only), and the search lays that one copy among
 * cells that score it the same: the best ring could come out in Any 1, or Ring 2, with the next best on Ring 1. Each
 * item is traded into an earlier cell of `order` (Any cells come last; Any 1 before Any 2), never from a slot of its own
 * kind into an Any slot, where that cell lists it
 * before the item there (best-first: damage first, then stats with its own haste), both lists hold the other's item and the trade costs nothing (`base`, damage first
 * included; haste and attributes are the item's wherever it sits). Hands, Range and Ammo stay as chosen; a locked
 * cell's search list holds only its item, so it never trades. `order` and `lists` are the search's; returns the new choice
 * and, per cell, the cell its pick was chosen in (what the other cells give moves with the item: `AimAnswer.rests`).
 */
export function namedBeforeAny(order: readonly PlanSlotId[], lists: readonly Scored[][], choice: readonly number[]): { choice: number[]; from: number[] } {
  const out = [...choice]
  const from = order.map((_, i) => i)
  order.forEach((cell, i) => {
    if (KEPT_CELLS.has(cell) || out[i] < 0) return
    for (let j = 0; j < i; j++) {
      if (KEPT_CELLS.has(order[j]) || (isAnyCell(order[j]) && !isAnyCell(cell))) continue
      const trade = tradeOf(lists, out, i, j)
      if (trade === undefined) continue
      ;[out[j], out[i]] = trade
      ;[from[i], from[j]] = [from[j], from[i]]
      return
    }
  })
  return { choice: out, from }
}

/** The indices that put cell i's item in cell j and j's (if any) in i, when j lists it first and the trade costs nothing. */
function tradeOf(lists: readonly Scored[][], out: readonly number[], i: number, j: number): [number, number] | undefined {
  const x = lists[i][out[i]]
  const xAt = lists[j].findIndex((s) => s.key === x.key)
  const y = out[j] >= 0 ? lists[j][out[j]] : undefined
  if (xAt < 0 || (y !== undefined && xAt >= out[j])) return undefined
  const yAt = y === undefined ? -1 : lists[i].findIndex((s) => s.key === y.key)
  if (y !== undefined && yAt < 0) return undefined
  const before = x.base + (y?.base ?? 0)
  return lists[j][xAt].base + (yAt >= 0 ? lists[i][yAt].base : 0) < before - 1e-6 ? undefined : [xAt, yAt]
}
