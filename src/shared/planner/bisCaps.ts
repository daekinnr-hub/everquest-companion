// planner/bisCaps.ts — CAPS ON THE BEST IN SLOT SHEET (plans/2026-11-24-bis-sheet.md, "Crossing a stat
// off"): above a cap, more of a stat is worth nothing (owner, 2026-11-24: *"Perhaps i'm max STR so i
// want it not to matter as much anymore, or perhaps i'm max haste"*).
//
// WHY A SECOND PASS AND NOT THE EXACT SEARCH: a cap makes a stat's worth depend on the WHOLE loadout
// (the tenth DEX item is worth nothing once nine reach the cap), so the cells no longer add up
// independently and the assignment in `bisSearch.ts` cannot price it. The sheet therefore solves
// exactly without caps, then this file improves that answer one cell at a time under the capped value
// until no single change helps (coordinate ascent). It is exact when no cap binds and a local optimum
// when one does; the tests pin that a capped stat stops counting and that the pass never makes the
// loadout worse. Each cell's pool is the best rows by full score PLUS the best by the uncapped stats
// alone, so the item the cap makes attractive is in reach.
//
// PURE, relative value imports (the shared/planner house rule) so the node test runner loads it.

import { countedAmount, type Attribute, type StatCap } from './statCaps'
import { lowerMana, type ScoredChip, type TierBoard } from './tierChips'
import type { GearRow } from './gear'
import { tierTerms, type TierContext, type TierTerm } from './tierWeights'
import { wornRepeats, wornSource, type WornSource } from './wornEffect'

/** One candidate as the pass sees it. */
export interface CapCandidate {
  key: string
  copies: number
  twoHand: boolean
  /** the item's terms in this cell, haste left out */
  terms: readonly TierTerm[]
  /** stated haste percent, 0 when none */
  haste: number
  /** a bow: in RANGE it keeps AMMO on its arrow */
  bow?: boolean
  /** the item's stated attributes, for the caps on STA, INT and WIS (which count inside HP and mana) */
  attrs?: Readonly<Partial<Record<Attribute, number>>>
  /** a ranking weight outside the terms (damage first), counted `prioWeight` a point */
  prio?: number
  /** its worn effect's share of `terms` and `attrs`: a second copy of the effect in the loadout counts nothing (`wornEffect.ts` rule 3) */
  worn?: WornPart
}

/** A candidate's worn effect, as the loadout's sums read it. */
export interface WornPart extends WornSource {
  /** the effect's terms alone (haste left out, as in `terms`) */
  terms: readonly TierTerm[]
  /** the effect's attributes, for the caps on STA, INT and WIS */
  attrs?: Readonly<Partial<Record<Attribute, number>>>
}

/** Per cell, the best positive haste among the picks in every OTHER cell. */
export function othersHaste(picks: readonly (Pick<CapCandidate, 'haste'> | undefined)[]): number[] {
  return picks.map((_, i) => picks.reduce((best, p, j) => (j === i || p === undefined ? best : Math.max(best, p.haste)), 0))
}

/** A row's worn effect as the loadout's sums read it: its terms alone in this cell (they add up: `deriveChips` is linear). */
export function wornPart(row: Pick<GearRow, 'worn'>, ctx: TierContext): { worn?: WornPart } {
  const source = wornSource(row.worn)
  const stats = row.worn?.stats
  return source === undefined || stats === undefined ? {} : { worn: { ...source, terms: tierTerms({ stats }, ctx), attrs: stats } }
}

/** The cells whose pick's worn effect another pick already gives: theirs counts nothing. */
export function wornRepeatCells(picks: readonly (Pick<CapCandidate, 'worn'> | undefined)[]): Set<number> {
  return wornRepeats(picks.map((p) => p?.worn))
}

export interface CapCell {
  list: readonly CapCandidate[]
  isPrimary: boolean
  isSecondary: boolean
  isRange?: boolean
  /** AMMO: the arrow it must hold while RANGE holds a bow (bisSearch.ts rule 4) */
  arrowKey?: string
}

/** An attribute that counts inside a chip (STA in HP, INT and WIS in mana) and its cap. */
export interface FoldedCap {
  attr: Attribute
  chip: ScoredChip
  cap: StatCap
  /** the chip's value per attribute point */
  perPoint: number
}

export interface CapRules {
  /** chip -> cap on the loadout's total value */
  caps: ReadonlyMap<ScoredChip, StatCap>
  /**
   * The two Mana chips in lanes of their own under the one Mana cap: each is in `caps` with that cap, and the cap
   * holds the two together, the higher lane's Mana filling it first (`underOneCap`). Absent = no such pair.
   */
  pair?: ManaPair
  /** attribute caps inside HP and mana; their chips are in `perValue` */
  folded?: readonly FoldedCap[]
  /** points a candidate's `prio` is worth (the damage-first weight), so the pass keeps damage first */
  prioWeight?: number
  /** points one value unit of a capped chip is worth (lane weight / unit) */
  perValue: ReadonlyMap<ScoredChip, number>
  /** points one haste percent is worth; 0 when HASTE is Off */
  hastePerPercent: number
  /** the cap on haste, if any */
  hasteCap?: number
  /** the haste one item must keep (`bisSheet.hasteFloor`): a loadout that holds it never gives it up */
  hasteFloor?: number
}

export interface ManaPair {
  high: ScoredChip
  low: ScoredChip
}

/** The two Mana chips in lanes of their own with a Mana cap on them: one cap over the two (`CapRules.pair`). */
export function manaPair(board: TierBoard, caps: ReadonlyMap<ScoredChip, StatCap>): { pair?: ManaPair } {
  const low = lowerMana(board)
  if (low === undefined || !caps.has(low)) return {}
  return { pair: { high: low === 'MANA_INT' ? 'MANA_WIS' : 'MANA_INT', low } }
}

/** Two totals under one cap: what does not fit comes off the lower lane's first. */
function underOneCap(high: number, low: number, cap: StatCap | undefined): { high: number; low: number } {
  const past = high + low - countedAmount(high + low, cap)
  const offLow = Math.min(past, Math.max(0, low))
  return { high: high - (past - offLow), low: low - offLow }
}

/** The pair's points under its one cap. */
function pairPoints({ caps, perValue }: CapRules, pair: ManaPair, high: number, low: number): number {
  const counted = underOneCap(high, low, caps.get(pair.high))
  return counted.high * (perValue.get(pair.high) ?? 0) + counted.low * (perValue.get(pair.low) ?? 0)
}

const inPair = (chip: string, pair: ManaPair | undefined): pair is ManaPair => pair !== undefined && (chip === pair.high || chip === pair.low)

/** What the cap on a chip holds: its total, or the pair's together. */
const heldTotal = (totals: ReadonlyMap<string, number>, chip: string, pair: ManaPair | undefined): number =>
  inPair(chip, pair) ? (totals.get(pair.high) ?? 0) + (totals.get(pair.low) ?? 0) : (totals.get(chip) ?? 0)

/** A loadout added up: uncapped points, capped chips' and folded attributes' totals, the best haste and the penalties. */
export interface Sums {
  points: number
  totals: Map<string, number>
  attrs: Map<string, number>
  bestHaste: number
  penalty: number
}

function addTo(map: Map<string, number>, key: string, v: number): void {
  map.set(key, (map.get(key) ?? 0) + v)
}

export function sumLoadout(cells: readonly CapCell[], choice: readonly number[], rules: CapRules): Sums {
  const sums: Sums = { points: 0, totals: new Map(), attrs: new Map(), bestHaste: 0, penalty: 0 }
  const picks = cells.map((cell, i) => (choice[i] >= 0 ? cell.list[choice[i]] : undefined))
  const repeats = wornRepeatCells(picks)
  cells.forEach((_, i) => {
    const c = picks[i]
    if (c === undefined) return
    if (repeats.has(i) && c.worn !== undefined) takeOut(sums, c.worn, rules)
    if (c.haste > 0) sums.bestHaste = Math.max(sums.bestHaste, c.haste)
    else sums.penalty += c.haste
    sums.points += (c.prio ?? 0) * (rules.prioWeight ?? 0)
    for (const t of c.terms) {
      if (rules.caps.has(t.chip)) addTo(sums.totals, t.chip, t.value)
      else sums.points += t.points
    }
    for (const f of rules.folded ?? []) addTo(sums.attrs, f.attr, c.attrs?.[f.attr] ?? 0)
  })
  return sums
}

/** A repeated worn effect's share, taken back out of the sums: the effect counts once in the loadout. */
function takeOut(sums: Sums, worn: WornPart, rules: CapRules): void {
  for (const t of worn.terms) {
    if (rules.caps.has(t.chip)) addTo(sums.totals, t.chip, -t.value)
    else sums.points -= t.points
  }
  for (const f of rules.folded ?? []) addTo(sums.attrs, f.attr, -(worn.attrs?.[f.attr] ?? 0))
}

/** The chip value each folded attribute's points above its cap no longer give (STA's HP, INT's and WIS's mana). */
function foldedLoss(sums: Sums, rules: CapRules): Map<string, number> {
  const lost = new Map<string, number>()
  for (const f of rules.folded ?? []) {
    const total = sums.attrs.get(f.attr) ?? 0
    addTo(lost, f.chip, (total - countedAmount(total, f.cap)) * f.perPoint)
  }
  return lost
}

/** The loadout's points: uncapped terms added, capped chips summed then capped, folded attributes' excess taken out, haste once. */
export function cappedValue(cells: readonly CapCell[], choice: readonly number[], rules: CapRules): number {
  const sums = sumLoadout(cells, choice, rules)
  const lost = foldedLoss(sums, rules)
  const rate = (chip: string): number => rules.perValue.get(chip as ScoredChip) ?? 0
  const { pair } = rules
  let points = sums.points
  for (const [chip, v] of lost) if (!rules.caps.has(chip as ScoredChip)) points -= v * rate(chip)
  for (const [chip, total] of sums.totals) if (!inPair(chip, pair)) points += countedAmount(total - (lost.get(chip) ?? 0), rules.caps.get(chip as ScoredChip)) * rate(chip)
  if (pair !== undefined) {
    const net = (chip: string): number => (sums.totals.get(chip) ?? 0) - (lost.get(chip) ?? 0)
    points += pairPoints(rules, pair, net(pair.high), net(pair.low))
  }
  const haste = Math.min(sums.bestHaste, rules.hasteCap ?? sums.bestHaste) + sums.penalty
  return points + haste * rules.hastePerPercent
}

/**
 * Does any cap bind on this loadout? When none does, the exact answer is already the best: a capped
 * value is never above the uncapped one, and here they are equal.
 */
export function capsBind(cells: readonly CapCell[], choice: readonly number[], rules: CapRules): boolean {
  const sums = sumLoadout(cells, choice, rules)
  for (const chip of sums.totals.keys()) if (heldTotal(sums.totals, chip, rules.pair) > (rules.caps.get(chip as ScoredChip)?.value ?? Number.POSITIVE_INFINITY)) return true
  if ((rules.folded ?? []).some((f) => (sums.attrs.get(f.attr) ?? 0) > f.cap.value)) return true
  // Two picks giving one worn effect: the exact search counted it twice, so the pass must run.
  if (wornRepeatCells(cells.map((cell, i) => (choice[i] >= 0 ? cell.list[choice[i]] : undefined))).size > 0) return true
  return rules.hasteCap !== undefined && sums.bestHaste > rules.hasteCap
}

/**
 * What the OTHER cells' picks already give towards the caps. With it a card's score is what the item
 * ADDS to the loadout: past a cap its points are worth the cap's `over` (owner, 2026-12-12: *"i just
 * don't want it to recomomend a 50str item just becase it has strength when the VALUE of those str
 * points decreases after the cap"*).
 */
export interface LoadoutRest {
  rules: CapRules
  /** the capped chips' totals in the other cells */
  totals: ReadonlyMap<string, number>
  /** the folded attributes' totals in the other cells */
  attrs: ReadonlyMap<string, number>
}

/** Every cell's `LoadoutRest`, in order: the whole loadout's sums less its own pick. */
export function restOfEach(picks: readonly (CapCandidate | undefined)[], rules: CapRules): LoadoutRest[] {
  const cells = picks.map((p) => ({ list: p === undefined ? [] : [p], isPrimary: false, isSecondary: false }))
  const choice = picks.map((p) => (p === undefined ? -1 : 0))
  return picks.map((_, i) => {
    const { totals, attrs } = sumLoadout(cells, choice.map((c, j) => (j === i ? -1 : c)), rules)
    return { rules, totals, attrs }
  })
}

type CountedTerm = Pick<TierTerm, 'chip' | 'value'>

/** A chip's total in the other cells and with the term on top, each less what its attributes' caps take. */
function beforeAndAfter(term: CountedTerm, attrs: CapCandidate['attrs'], rest: LoadoutRest): { before: number; after: number } {
  const lost = { before: 0, after: 0 }
  for (const f of rest.rules.folded ?? []) {
    if (f.chip !== term.chip) continue
    const had = rest.attrs.get(f.attr) ?? 0
    const now = had + (attrs?.[f.attr] ?? 0)
    lost.before += (had - countedAmount(had, f.cap)) * f.perPoint
    lost.after += (now - countedAmount(now, f.cap)) * f.perPoint
  }
  const had = rest.totals.get(term.chip) ?? 0
  return { before: had - lost.before, after: had + term.value - lost.after }
}

/**
 * How much of one term counts on top of the other cells' picks; `item` is the item's terms. The Mana pair under its one
 * cap: the item's higher lane goes on first, then its lower, so the two add up to what the item adds; higher-lane Mana
 * that pushes lower-lane Mana out of the cap counts the difference.
 */
export function countedBeside(term: CountedTerm, attrs: CapCandidate['attrs'], rest: LoadoutRest, item: readonly CountedTerm[] = []): number {
  const { caps, pair, perValue } = rest.rules
  const { before, after } = beforeAndAfter(term, attrs, rest)
  if (inPair(term.chip, pair)) {
    const other = term.chip === pair.high ? pair.low : pair.high
    const beside = beforeAndAfter(item.find((t) => t.chip === other) ?? { chip: other, value: 0 }, attrs, rest)
    const points = (high: number, low: number): number => pairPoints(rest.rules, pair, high, low)
    const added = term.chip === pair.high ? points(after, beside.before) - points(before, beside.before) : points(beside.after, after) - points(beside.after, before)
    const rate = perValue.get(term.chip) ?? 0
    return rate === 0 ? 0 : added / rate
  }
  const cap = caps.get(term.chip)
  return countedAmount(after, cap) - countedAmount(before, cap)
}

/**
 * A candidate's points with every chip and attribute this loadout already carries PAST its cap priced
 * at the cap's `over` rate. The exact search run again on these prices starts the caps pass from a
 * loadout that never bought the surplus; one-cell moves alone could not always get out of it.
 *
 * A folded attribute's points are inside its chip's term (STA's HP is HP), so with the chip past its own cap
 * they were priced down once already: the attribute's cap takes its share off what the chip's cap left.
 */
export function pastCapPoints(c: CapCandidate, points: number, sums: Pick<LoadoutRest, 'totals' | 'attrs'>, rules: CapRules): number {
  let out = points
  /** What a chip's points still count: its `over` rate past its cap, else all of them. */
  const left = (chip: ScoredChip): number => {
    const cap = rules.caps.get(chip)
    // The higher of the Mana pair is past the cap only when it fills it alone: before that it pushes the lower out.
    const held = chip === rules.pair?.high ? (sums.totals.get(chip) ?? 0) : heldTotal(sums.totals, chip, rules.pair)
    return cap !== undefined && held > cap.value ? cap.over : 1
  }
  for (const t of c.terms) out -= t.points * (1 - left(t.chip))
  for (const f of rules.folded ?? []) {
    if ((sums.attrs.get(f.attr) ?? 0) > f.cap.value) out -= (c.attrs?.[f.attr] ?? 0) * f.perPoint * (1 - f.cap.over) * (rules.perValue.get(f.chip) ?? 0) * left(f.chip)
  }
  return out
}

function used(cells: readonly CapCell[], choice: readonly number[], skip: number): Map<string, number> {
  const out = new Map<string, number>()
  cells.forEach((cell, i) => {
    if (i === skip || choice[i] < 0) return
    const key = cell.list[choice[i]].key
    out.set(key, (out.get(key) ?? 0) + 1)
  })
  return out
}

/** A bow in RANGE keeps AMMO on its arrow: would `cand` in cell `i` keep that true? */
function bowRuleHolds(cells: readonly CapCell[], choice: readonly number[], i: number, cand: CapCandidate): boolean {
  const ammo = cells.findIndex((c) => c.arrowKey !== undefined)
  const range = cells.findIndex((c) => c.isRange === true)
  if (ammo < 0 || range < 0) return true
  const arrowKey = cells[ammo].arrowKey
  if (i === range) return cand.bow !== true || choice[ammo] < 0 || cells[ammo].list[choice[ammo]].key === arrowKey
  if (i === ammo) return choice[range] < 0 || cells[range].list[choice[range]].bow !== true || cand.key === arrowKey
  return true
}

/** Does some cell but `skip` hold an item with at least `floor` haste? */
export function holdsHaste(cells: readonly CapCell[], choice: readonly number[], floor: number, skip: readonly number[] = []): boolean {
  return choice.some((j, i) => j >= 0 && !skip.includes(i) && cells[i].list[j].haste >= floor)
}

/** Would `j` in cell `i` keep the haste the loadout must hold, if it holds it now? */
export function keepsHaste(cells: readonly CapCell[], choice: readonly number[], [i, j]: readonly [number, number], floor: number | undefined): boolean {
  if (floor === undefined || floor <= 0 || (j >= 0 && cells[i].list[j].haste >= floor)) return true
  return holdsHaste(cells, choice, floor, [i]) || !holdsHaste(cells, choice, floor)
}

/** Would putting candidate `j` (or nothing, -1) in cell `i` keep the loadout legal? */
export function legal(cells: readonly CapCell[], choice: readonly number[], i: number, j: number): boolean {
  if (j < 0) return true
  const cand = cells[i].list[j]
  if ((used(cells, choice, i).get(cand.key) ?? 0) + 1 > cand.copies || !bowRuleHolds(cells, choice, i, cand)) return false
  const primary = cells.findIndex((c) => c.isPrimary)
  const secondary = cells.findIndex((c) => c.isSecondary)
  if (cells[i].isPrimary && cand.twoHand) return secondary < 0 || choice[secondary] < 0
  if (cells[i].isSecondary && primary >= 0 && choice[primary] >= 0) return !cells[primary].list[choice[primary]].twoHand
  return true
}

const MAX_SWEEPS = 8

/** A condition every loadout the pass tries must meet. */
type Keeps = (choice: readonly number[]) => boolean

/** Try every legal option in cell `i`, keeping the best that beats `value`; its value, or undefined. */
function bestInCell(state: { cells: readonly CapCell[]; choice: number[]; rules: CapRules; keeps?: Keeps }, i: number, value: number): number | undefined {
  const { cells, choice, rules, keeps } = state
  let best = value
  for (let j = -1; j < cells[i].list.length; j++) {
    if (j === choice[i] || !legal(cells, choice, i, j) || !keepsHaste(cells, choice, [i, j], rules.hasteFloor)) continue
    const before = choice[i]
    choice[i] = j
    const v = keeps?.(choice) === false ? best : cappedValue(cells, choice, rules)
    if (v > best + 1e-9) best = v
    else choice[i] = before
  }
  return best > value ? best : undefined
}

/**
 * Improve `choice` (indices into each cell's list) in place under the capped value. Returns the value. With
 * `keeps` the start is not the exact answer to anything, so the pass runs whether or not a cap binds.
 */
export function improveUnderCaps(cells: readonly CapCell[], choice: number[], rules: CapRules, keeps?: Keeps): number {
  let value = cappedValue(cells, choice, rules)
  if (keeps === undefined && !capsBind(cells, choice, rules)) return value
  for (let sweep = 0; sweep < MAX_SWEEPS; sweep++) {
    let improved = false
    for (let i = 0; i < cells.length; i++) {
      const next = bestInCell({ cells, choice, rules, keeps }, i, value)
      if (next === undefined) continue
      value = next
      improved = true
    }
    if (!improved) break
  }
  return value
}
