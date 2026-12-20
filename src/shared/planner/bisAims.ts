// planner/bisAims.ts: THE LOADOUT THAT COMES CLOSEST TO THE PLAYER'S OWN NUMBERS (owner, 2026-12-12:
// *"I'd love to be able to get MAX stats in everything"*). `aimStats.ts` says what a target is and how
// close is measured; `bisSheet.ts` builds the scored lists and reads the answer back as the same sheet;
// this file only chooses.
//
// WHY NOT ONE EXACT SEARCH: a stat is worth its points only up to its target, so an item's worth hangs on
// every other cell. At FIXED prices (what one more point of each stat is worth at a given loadout) the
// exact search of `bisSearch.ts` does solve it. So:
//   1. start from the tier board's own answer, and from the exact answers at the prices of where the
//      search stands, the standing moved a step towards each answer (conditional gradient: the prices
//      settle on the trade that fits the most in);
//   2. improve each start by single swaps over every item a cell can hold, then by swaps of two cells
//      at once (a two-hander for a pair, a bow with its arrow, two Lore items trading places);
//   3. keep the best; then, holding it, let the caps pass (`improveUnderCaps`) spend what the targets
//      leave open on the tier board's points.
// The tier answer is always a start, so the result is never further from the targets than it is. No
// random restarts: the same board gives the same sheet.
//
// DAMAGE FIRST HOLDS HERE TOO: an S weapon ratio outranks every target, by the weight the search gives it.
//
// PURE, relative value imports (the shared/planner house rule) so the node test runner loads it.

import { addGear, aimPoints, aimPrice, aimTotal, aimValue, type Aim, type AimRest } from './aimStats'
import { holdsHaste, keepsHaste, legal, type CapCell, type CapRules } from './bisCaps'
import { SEARCH_WIDTH, exactLoadout, hasteHolders, solveWithCaps, type Scored } from './bisLoadout'
import type { TierModel } from './tierWeights'
import type { PlanSlotId } from './types'

/** How many exact answers at moving prices join the tier answer as starts. */
const PRICE_STEPS = 8
/** How many per cell the two-cell swaps try: the best at today's prices and the best at even prices. */
const PAIR_WIDTH = 7
/** Sweeps before a climb stops; it settles in far fewer. */
const MAX_ROUNDS = 12
const EPS = 1e-7

export interface AimProblem {
  order: readonly PlanSlotId[]
  /** each cell's scored list, as the tier search reads it */
  lists: readonly Scored[][]
  arrow: Scored | undefined
  aims: readonly Aim[]
  model: Pick<TierModel, 'valuesOf'>
  /** the tier board's caps, for what the targets leave open; its `prioWeight` is the damage-first weight */
  rules: CapRules
}

/** The problem with every item's points per aim worked out, beside the lists. */
interface Prepared extends AimProblem {
  vecs: readonly (readonly Float64Array[])[]
  cells: readonly CapCell[]
  /** per cell, the indices the single swaps try: what is good for one stat or at some price met so far */
  pools: readonly Set<number>[]
  /** where HASTE is among the aims, -1 when it is no target */
  haste: number
}

/** A loadout: indices into each cell's list, and its value. */
interface Loadout {
  choice: number[]
  value: number
}

function prepare(p: AimProblem): Prepared {
  const cache = new Map<string, Float64Array>()
  const vecOf = (s: Scored, cell: PlanSlotId): Float64Array => {
    // An item in Ammo gives no stats (owner, 2026-12-13); the cache is per cell for it.
    const id = `${cell}|${s.key}`
    let v = cache.get(id)
    if (cell === 'AMMO') v = Float64Array.from(p.aims, () => 0)
    else if (v === undefined) {
      // `Scored.haste` is already held to the haste cap.
      v = Float64Array.from(p.aims, (a) => (a.stat === 'HASTE' ? s.haste : aimValue(s.row, a.stat, p.model)))
      cache.set(id, v)
    }
    return v
  }
  const cells = p.order.map((cell, i): CapCell => ({
    list: p.lists[i],
    isPrimary: cell === 'PRIMARY',
    isSecondary: cell === 'SECONDARY',
    isRange: cell === 'RANGE',
    ...(cell === 'AMMO' && p.arrow !== undefined ? { arrowKey: p.arrow.key } : {})
  }))
  return { ...p, vecs: p.lists.map((list, i) => list.map((s) => vecOf(s, p.order[i]))), cells, pools: p.lists.map(() => new Set([-1])), haste: p.aims.findIndex((a) => a.stat === 'HASTE') }
}

/** What the cells outside `skip` give: the gear per aim (haste the best one) and the damage-first points. */
function gearBeside(p: Prepared, choice: readonly number[], skip: readonly number[] = []): { gear: number[]; prio: number } {
  const gear = p.aims.map(() => 0)
  let prio = 0
  choice.forEach((j, i) => {
    if (j < 0 || skip.includes(i)) return
    prio += p.lists[i][j].prio
    p.vecs[i][j].forEach((v, d) => {
      gear[d] = addGear(p.aims[d].stat, gear[d], v)
    })
  })
  return { gear, prio: prio * (p.rules.prioWeight ?? 0) }
}

const NOTHING = new Float64Array(0)

/** The value of `gear` with up to two items on top. The hot loop: no allocation. */
function valueWith(p: Prepared, gear: readonly number[], a: Float64Array, b: Float64Array): number {
  let sum = 0
  for (let d = 0; d < gear.length; d++) {
    const x = a.length === 0 ? 0 : a[d]
    const y = b.length === 0 ? 0 : b[d]
    const total = d === p.haste ? Math.max(gear[d], x, y) : gear[d] + x + y
    sum += aimPoints(p.aims[d], total)
  }
  return sum
}

/** How much damage first is worth on one candidate. */
const prioOf = (p: Prepared, i: number, j: number): number => (j < 0 ? 0 : p.lists[i][j].prio * (p.rules.prioWeight ?? 0))
const vecAt = (p: Prepared, i: number, j: number): Float64Array => (j < 0 ? NOTHING : p.vecs[i][j])

function valueOf(p: Prepared, choice: readonly number[]): number {
  const { gear, prio } = gearBeside(p, choice)
  return valueWith(p, gear, NOTHING, NOTHING) + prio
}

/** The best single swap in cell `i`, over `from` of its list; true when it helped. */
function swapOne(p: Prepared, at: Loadout, i: number, from: Iterable<number>): boolean {
  const { gear, prio } = gearBeside(p, at.choice, [i])
  const before = at.choice[i]
  let best = before
  for (const j of from) {
    const v = valueWith(p, gear, vecAt(p, i, j), NOTHING) + prio + prioOf(p, i, j)
    if (v <= at.value + EPS || !legal(p.cells, at.choice, i, j) || !keepsHaste(p.cells, at.choice, [i, j], p.rules.hasteFloor)) continue
    at.value = v
    best = j
  }
  at.choice[i] = best
  return best !== before
}

/** An item's worth at fixed prices. */
function priced(vec: Float64Array, prices: readonly number[]): number {
  let sum = 0
  for (let d = 0; d < prices.length; d++) sum += vec[d] * prices[d]
  return sum
}

/** The two kinds a list is cut by, so neither a one-hander nor a two-hander, a bow nor a plain ranged item is lost. */
const kindOf = (cell: CapCell, s: { twoHand: boolean; bow?: boolean }): number => ((cell.isPrimary && s.twoHand) || (cell.isRange === true && s.bow === true) ? 1 : 0)

/** The top `width` of each kind in a cell at fixed prices, damage first, best first. */
function topAt(p: Prepared, i: number, prices: readonly number[], width: number): number[] {
  const top: { j: number; w: number }[][] = [[], []]
  p.lists[i].forEach((s, j) => {
    const list = top[kindOf(p.cells[i], s)]
    const w = priced(p.vecs[i][j], prices) + prioOf(p, i, j)
    if (list.length === width && w <= list[width - 1].w) return
    let at = list.length
    while (at > 0 && list[at - 1].w < w) at--
    list.splice(at, 0, { j, w })
    if (list.length > width) list.pop()
  })
  return [...top[0], ...top[1]].sort((a, b) => b.w - a.w).map((x) => x.j)
}

const evenPrices = (p: Prepared): number[] => p.aims.map((a) => aimPrice(a, -a.beside))
const pricesAt = (p: Prepared, gear: readonly number[]): number[] => p.aims.map((a, d) => aimPrice(a, gear[d]))

/** What each cell offers the two-cell swaps: its best at today's prices and at even ones, its pick, the bow's arrow, nothing. */
function pairPools(p: Prepared, choice: readonly number[]): number[][] {
  const { gear } = gearBeside(p, choice)
  const both = [pricesAt(p, gear), evenPrices(p)]
  return p.lists.map((list, i) => {
    const arrow = p.cells[i].arrowKey === undefined || p.arrow === undefined ? [] : [list.indexOf(p.arrow)]
    return [...new Set([-1, choice[i], ...arrow, ...both.flatMap((prices) => topAt(p, i, prices, PAIR_WIDTH))])]
  })
}

/** Would `a` in cell `i` and `b` in cell `k` stand together? */
function pairLegal(p: Prepared, choice: readonly number[], [i, a]: readonly [number, number], [k, b]: readonly [number, number]): boolean {
  const trial = [...choice]
  trial[i] = -1
  trial[k] = -1
  if (!legal(p.cells, trial, i, a)) return false
  trial[i] = a
  if (!legal(p.cells, trial, k, b)) return false
  // The haste the loadout holds stays held (`bisSheet.hasteFloor`).
  const floor = p.rules.hasteFloor ?? 0
  trial[k] = b
  return floor <= 0 || holdsHaste(p.cells, trial, floor) || !holdsHaste(p.cells, choice, floor)
}

/** The best swap of cells `i` and `k` together, from their pools; true when it helped. */
function swapTwo(p: Prepared, at: Loadout, pools: readonly number[][], [i, k]: readonly [number, number]): boolean {
  const { gear, prio } = gearBeside(p, at.choice, [i, k])
  let best: readonly [number, number] | undefined
  for (const a of pools[i]) {
    const va = vecAt(p, i, a)
    const pa = prio + prioOf(p, i, a)
    for (const b of pools[k]) {
      const v = valueWith(p, gear, va, vecAt(p, k, b)) + pa + prioOf(p, k, b)
      if (v <= at.value + EPS || !pairLegal(p, at.choice, [i, a], [k, b])) continue
      at.value = v
      best = [a, b]
    }
  }
  if (best !== undefined) [at.choice[i], at.choice[k]] = best
  return best !== undefined
}

/** Single swaps until none helps, over the pools, or over everything a cell can hold (`whole`). */
function climb(p: Prepared, start: readonly number[], whole = false): Loadout {
  const at: Loadout = { choice: [...start], value: valueOf(p, start) }
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const moved = p.lists.map((list, i) => swapOne(p, at, i, whole ? [-1, ...list.keys()] : p.pools[i]))
    if (!moved.includes(true)) break
  }
  return at
}

/** Two-cell swaps and the single swaps they open, until neither helps. */
function climbPairs(p: Prepared, from: Loadout): Loadout {
  const pairs = p.lists.flatMap((_, i) => p.lists.slice(i + 1).map((_l, n) => [i, i + 1 + n] as const))
  let at = from
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const pools = pairPools(p, at.choice)
    let moved = false
    for (const pair of pairs) if (swapTwo(p, at, pools, pair)) moved = true
    if (!moved) break
    at = climb(p, at.choice)
  }
  return at
}

/** The exact search's answer at fixed prices, as indices into the full lists. */
function exactAt(p: Prepared, prices: readonly number[]): number[] {
  const ammo = p.order.indexOf('AMMO')
  const arrowAt = p.arrow === undefined ? -1 : p.lists[ammo].indexOf(p.arrow)
  const index = p.lists.map((_, i) => {
    const held = hasteHolders(p.lists[i], p.rules.hasteFloor ?? 0).map((s) => p.lists[i].indexOf(s))
    const top = [...new Set([...topAt(p, i, prices, SEARCH_WIDTH), ...held])]
    for (const j of top) p.pools[i].add(j)
    return i === ammo && arrowAt >= 0 && !top.includes(arrowAt) ? [...top, arrowAt] : top
  })
  // Haste is paid once, by the search itself.
  const points = prices.map((x, d) => (d === p.haste ? 0 : x))
  const lists = index.map((list, i) => list.map((j) => ({ ...p.lists[i][j], base: priced(p.vecs[i][j], points) + prioOf(p, i, j) })))
  const arrow = arrowAt < 0 ? undefined : lists[ammo][index[ammo].indexOf(arrowAt)]
  return exactLoadout(p.order, lists, arrow, { perPercent: p.haste < 0 ? 0 : prices[p.haste], floor: p.rules.hasteFloor }).choice.map((j, i) => (j < 0 ? -1 : index[i][j]))
}

/** How much heavier a short stat weighs while the search leans on it: a little, then a lot. */
const LEANS = [16, 64]

/**
 * Lean on each stat that is short in turn: climb as if it weighed far more, then climb back by the true
 * weights. It gets a low-lane stat its last few points where the loadout had them to spare, which no
 * single swap sees. Kept only when the true measure is better.
 */
function leanOnShort(p: Prepared, from: Loadout): Loadout {
  let at = from
  const ways = p.aims.flatMap((_, d) => LEANS.map((lean) => ({ d, lean })))
  for (let w = 0, tried = 0; tried < ways.length; w = (w + 1) % ways.length, tried++) {
    const { d, lean } = ways[w]
    if (aimPrice(p.aims[d], gearBeside(p, at.choice).gear[d]) === 0) continue
    const leaning = { ...p, aims: p.aims.map((a, k) => (k === d ? { ...a, weight: a.weight * lean } : a)) }
    const end = climb(p, climb(leaning, at.choice).choice)
    if (end.value <= at.value + EPS) continue
    at = end
    tried = -1
  }
  return at
}

/** What is good at even prices, for each stat alone, and at the tier answer's prices. */
function fillPools(p: Prepared, tier: readonly number[]): void {
  const alone = p.aims.map((_, d) => p.aims.map((_a, k) => (k === d ? 1 : 0)))
  for (const prices of [evenPrices(p), pricesAt(p, gearBeside(p, tier).gear), ...alone]) {
    p.lists.forEach((_, i) => topAt(p, i, prices, SEARCH_WIDTH).forEach((j) => p.pools[i].add(j)))
  }
}

/** The starts: the tier answer, then the exact answers at the prices where the search stands (header, 1). */
function climbAll(p: Prepared, tier: readonly number[]): Loadout {
  fillPools(p, tier)
  let best = climb(p, tier)
  let stand = gearBeside(p, best.choice).gear
  for (let step = 0; step < PRICE_STEPS; step++) {
    const answer = exactAt(p, pricesAt(p, stand))
    const { gear } = gearBeside(p, answer)
    const share = 2 / (step + 3)
    stand = stand.map((had, d) => had + share * (gear[d] - had))
    const end = climb(p, answer)
    if (end.value > best.value + EPS) best = end
  }
  return climbPairs(p, leanOnShort(p, best))
}

/** With the targets held where they are, the tier board's points for what they leave open. */
function spendTheRest(p: Prepared, from: Loadout): Loadout {
  const floor = from.value - EPS
  const vec = new Map(p.lists.flatMap((list, i) => list.map((s, j) => [s, p.vecs[i][j]] as const)))
  const keeps = (picks: readonly (Scored | undefined)[]): boolean => {
    const gear = p.aims.map(() => 0)
    let prio = 0
    for (const s of picks) {
      if (s === undefined) continue
      prio += s.prio * (p.rules.prioWeight ?? 0)
      const v = vec.get(s) ?? NOTHING
      for (let d = 0; d < v.length; d++) gear[d] = addGear(p.aims[d].stat, gear[d], v[d])
    }
    return valueWith(p, gear, NOTHING, NOTHING) + prio >= floor
  }
  const { choice } = solveWithCaps(p.lists, from.choice, { rules: p.rules, arrow: p.arrow, keeps })
  return { choice, value: valueOf(p, choice) }
}

export interface AimAnswer {
  choice: number[]
  /** the loadout's points on the targets (100 = one top-lane stat brought from nothing to its target) */
  total: number
  /** the gear per aim */
  gear: number[]
  /** per cell, what the other cells give, for scoring any item there */
  rests: AimRest[]
  /** each cell's list, the best for the targets beside the other cells first: where the runners-up come from */
  ranked: Scored[][]
}

/** How many of each cell's list `ranked` carries. */
const RANKED = 40

/** The loadout closest to the targets. `tier` is the tier board's own choice. */
export function aimLoadout(problem: AimProblem, tier: readonly number[]): AimAnswer {
  const p = prepare(problem)
  const spent = spendTheRest(p, climbAll(p, tier))
  // What the board's points changed may have opened a swap towards a target; take it, and nothing less.
  const { choice } = climb(p, spent.choice, true)
  const { gear } = gearBeside(p, choice)
  const rests = choice.map((_, i): AimRest => ({ aims: p.aims, gear: gearBeside(p, choice, [i]).gear }))
  const ranked = p.lists.map((list, i) => {
    const worth = (j: number): number => valueWith(p, rests[i].gear, p.vecs[i][j], NOTHING) + prioOf(p, i, j)
    return list.map((s, j) => ({ s, w: worth(j) })).sort((a, b) => b.w - a.w).slice(0, RANKED).map((x) => x.s)
  })
  return { choice, total: valueWith(p, gear, NOTHING, NOTHING), gear, rests, ranked }
}

/**
 * The most of each stat this sheet can hold when it is the only one aimed for, the rules the same (Lore
 * once, a two-hander closes the off hand, damage first): the exact search at that stat's price alone.
 */
export function mostOfEach(problem: AimProblem): number[] {
  const p = prepare(problem)
  return p.aims.map((aim, d) => {
    const choice = exactAt(p, p.aims.map((_, k) => (k === d ? 1 : 0)))
    return aimTotal(aim.stat, gearBeside(p, choice).gear[d], aim.beside)
  })
}
