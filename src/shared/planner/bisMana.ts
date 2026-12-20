// planner/bisMana.ts: THE BEST IN SLOT SEARCH FOR CLASSES THAT CAST FROM BOTH INT AND WIS, where only the character's
// higher one gives mana (owner, 2026-12-16; the rule and its words are `manaStat.ts`).
//
// WHICH ONE IS THE HIGHER HANGS ON THE LOADOUT, so the sheet is searched twice, once with each as the one that gives
// mana, and each answer is then read at what it is TRULY worth: with the attribute that is the higher in it. The better
// one wins, so the sheet's attribute is always the higher one in that sheet.
//
// WHY TWO SEARCHES ARE ENOUGH where both attributes are worth the same (one lane, the same mana a point: the usual
// board). A loadout is then worth its other stats plus the larger of its two manas, the mana beside the gear included
// (`besideMana`), and the most of a larger-of-two is the larger of the two mosts. Where they are worth different amounts
// (two lanes, or one chip in Unassigned), a search may end with its own attribute the lower one though a loadout where it
// is the higher would beat the other answer. Only then is a third search run (`leanTowards`): the same exact search with a
// price on the gap between the two attributes, raised until the wanted one is the higher, then the caps pass held to that.
//
// AIMING FOR TARGETS: the targets read INT, WIS and Mana as stated, so the attribute matters only for what they leave
// open. One search, and a second with the other attribute when the first ends with that one the higher.
//
// PURE, type-only imports of the sheet (it imports this).

import { cappedValue, type CapCell } from './bisCaps'
import { exactLoadout, solveWithCaps, type Scored } from './bisLoadout'
import { onLists } from './bisLockSearch'
import type { BisOptions, BisPlan } from './bisSheet'
import { MANA_STATS, castsFromBoth, higherMana, manaStatOf, manaTotals, oneMana, otherMana, type ManaTotals } from './manaStat'
import type { ManaStat } from './roleWeights'
import { HARD_STAT_CAPS, countedAmount } from './statCaps'
import { laneOf, tierWeight } from './tierChips'
import { withMana } from './tierWeights'

/** Which attribute gives a loadout's character its mana, and both totals, gear and everything beside it. */
export interface ManaVerdict {
  stat: ManaStat
  totals: ManaTotals
}

/** A loadout read at what it is worth: a plan on the side of the attribute that is the higher in it, and its points with the mana beside the gear. */
interface Answer {
  plan: BisPlan
  value: number
}

const EPS = 1e-6

const capsOf = (opts: BisOptions): NonNullable<BisOptions['statCaps']> => opts.statCaps ?? HARD_STAT_CAPS

/** The picks' INT and WIS with what stands beside them, and the higher one; `tie` when level. */
function verdictOf(picks: readonly (Scored | undefined)[], ammo: number, opts: BisOptions, tie: ManaStat): ManaVerdict {
  const totals = manaTotals(picks.map((p, i) => (i === ammo ? undefined : p?.row)), opts.outside)
  return { stat: higherMana(totals, capsOf(opts), tie), totals }
}

const ammoOf = (plan: BisPlan): number => plan.candidates.order.indexOf('AMMO')
const picksOf = ({ candidates, chosen }: BisPlan): (Scored | undefined)[] => chosen.choice.map((j, i) => (j < 0 ? undefined : candidates.lists[i][j]))

/** The points one point of `stat` earns as the attribute that gives mana: its chip's lane. */
function manaRate(opts: BisOptions, stat: ManaStat): number {
  const { setup, model } = opts
  const conv = oneMana(model.conv, stat)
  return (tierWeight(setup.board[`MANA_${stat}`], setup.step) * (stat === 'INT' ? conv.manaPerInt : conv.manaPerWis)) / model.units.MANA
}

/** What the mana of the points beside the gear earns, when `stat` is the one that gives it. */
const besideMana = (opts: BisOptions, stat: ManaStat): number => manaRate(opts, stat) * countedAmount(opts.outside?.[stat] ?? 0, capsOf(opts)[stat])

const asCells = (lists: readonly Scored[][]): CapCell[] => lists.map((list) => ({ list, isPrimary: false, isSecondary: false }))

/** A choice's points on its plan's side, the damage-first weight included. */
const pointsOf = (plan: BisPlan, choice: readonly number[]): number => cappedValue(asCells(plan.candidates.lists), choice, plan.chosen.priced)

/** Another plan's loadout as this plan reads it. */
function withChoice(plan: BisPlan, picks: readonly (Scored | undefined)[]): BisPlan {
  const { lists } = plan.candidates
  const choice = picks.map((p, i) => (p === undefined ? -1 : lists[i].findIndex((s) => s.key === p.key)))
  const ranked = picks.reduce((sum, p) => sum + (p?.prio ?? 0), 0)
  return { ...plan, chosen: { ...plan.chosen, choice, worth: pointsOf(plan, choice) - ranked * (plan.chosen.priced.prioWeight ?? 0) } }
}

/** `plan`'s loadout at its true worth, read on the side of its higher attribute; `sides` are both plans. */
function trueAnswer(plan: BisPlan, side: ManaStat, sides: Readonly<Record<ManaStat, BisPlan>>): Answer {
  const picks = picksOf(plan)
  const mana = verdictOf(picks, ammoOf(plan), plan.opts, side)
  const read = mana.stat === side ? plan : withChoice(sides[mana.stat], picks)
  return { plan: { ...read, mana }, value: pointsOf(read, read.chosen.choice) + besideMana(plan.opts, mana.stat) }
}

/** How many times the price on the gap is doubled, and then halved back, before the search settles. */
const DOUBLINGS = 10
const HALVINGS = 4

/** Each list with `price` on every point the item widens the gap by, best first; `twin` gives the entry it came from. */
function leaned(plan: BisPlan, side: ManaStat, price: number): { lists: Scored[][]; twin: Map<Scored, Scored> } {
  const { order, search } = plan.candidates
  const other = otherMana(side)
  const twin = new Map<Scored, Scored>()
  const lists = search.map((list, i) => {
    if (order[i] === 'AMMO') return list
    const priced = list.map((s) => {
      const extra = price * ((s.attrs[side] ?? 0) - (s.attrs[other] ?? 0))
      const copy = { ...s, base: s.base + extra, display: s.display + extra }
      twin.set(copy, s)
      return copy
    })
    return priced.sort((a, b) => b.prio - a.prio || b.display - a.display || a.row.name.localeCompare(b.row.name))
  })
  return { lists, twin }
}

/**
 * The exact search with `price` on the gap, as indices into the search lists. `most`: no loadout where `side` is the
 * higher is worth more than this (there the gap, the part beside the gear included, is never below 0, and no cap adds points).
 */
function leanChoice(plan: BisPlan, side: ManaStat, price: number): { choice: number[]; most: number } {
  const { order, search, arrows } = plan.candidates
  const { priced } = plan.chosen
  const { lists, twin } = leaned(plan, side, price)
  const found = exactLoadout(order, lists, arrows.at(0), { perPercent: priced.hastePerPercent, floor: priced.hasteFloor })
  const choice = found.choice.map((j, i) => {
    if (j < 0) return -1
    const s = lists[i][j]
    return search[i].indexOf(twin.get(s) ?? s)
  })
  const { opts } = plan
  return { choice, most: found.total + besideMana(opts, side) + price * ((opts.outside?.[side] ?? 0) - (opts.outside?.[otherMana(side)] ?? 0)) }
}

/** A choice on the search lists, improved by the caps pass while `holds` stays true, read on its plan's side. */
function polished(plan: BisPlan, side: ManaStat, start: readonly number[], holds: (picks: readonly (Scored | undefined)[]) => boolean): Answer {
  const { opts, candidates, chosen } = plan
  const { choice } = solveWithCaps(candidates.search, start, { rules: chosen.priced, arrow: candidates.arrows.at(0), keeps: holds })
  const full = onLists(candidates.lists, candidates.search, { choice })
  const read = withChoice(plan, full.choice.map((j, i) => (j < 0 ? undefined : candidates.lists[i][j])))
  return { plan: { ...read, mana: verdict(read, side) }, value: pointsOf(read, read.chosen.choice) + besideMana(opts, side) }
}

/** The best loadout found where `side` is the higher attribute, read on its own side; undefined when no gear makes it so, or none worth more than `than` does. */
function leanTowards(plan: BisPlan, side: ManaStat, than: number): Answer | undefined {
  const { opts, candidates } = plan
  const ammo = ammoOf(plan)
  const holds = (picks: readonly (Scored | undefined)[]): boolean => verdictOf(picks, ammo, opts, side).stat === side
  const of = (choice: readonly number[]): (Scored | undefined)[] => choice.map((j, i) => (j < 0 ? undefined : candidates.search[i][j]))
  let low = 0
  let price = manaRate(opts, side) / 4
  let held = leanChoice(plan, side, price)
  for (let k = 0; k < DOUBLINGS && held.most > than + EPS && !holds(of(held.choice)); k++) {
    low = price
    price *= 2
    held = leanChoice(plan, side, price)
  }
  if (held.most <= than + EPS || !holds(of(held.choice))) return undefined
  // The least price that does it costs the other stats least; the caps pass starts from each that did, the best one wins.
  const starts = [held.choice]
  for (let k = 0; k < HALVINGS; k++) {
    const mid = (low + price) / 2
    const at = leanChoice(plan, side, mid)
    if (at.most <= than + EPS) return undefined
    if (holds(of(at.choice))) {
      starts.push(at.choice)
      price = mid
    } else low = mid
  }
  const different = [...new Map(starts.map((s) => [s.join(), s])).values()]
  return different.map((s) => polished(plan, side, s, holds)).reduce(better)
}

const better = (a: Answer, b: Answer | undefined): Answer => (b !== undefined && b.value > a.value + EPS ? b : a)

type Sides = (stat: ManaStat) => BisPlan

/** Best by tier: both sides searched, each answer at its true worth, and a third search where the header says one is due. */
function byTier(opts: BisOptions, on: Sides): BisPlan {
  const sides = { INT: on('INT'), WIS: on('WIS') }
  let best = better(trueAnswer(sides.INT, 'INT', sides), trueAnswer(sides.WIS, 'WIS', sides))
  for (const side of MANA_STATS) {
    // What a search found with its attribute counted whether or not it is the higher is the most it can be worth.
    const most = pointsOf(sides[side], sides[side].chosen.choice) + besideMana(opts, side)
    if (manaRate(opts, side) > 0 && most > best.value + EPS) best = better(best, leanTowards(sides[side], side, best.value))
  }
  return best.plan
}

/** The same loadout read on the side of `mana`: for a choice the mana did not decide. */
const readOn = (plan: BisPlan, mana: ManaVerdict): BisPlan => ({ ...plan, opts: { ...plan.opts, model: withMana(plan.opts.model, mana.stat) }, mana })

/** A plan and the higher attribute in its loadout. */
function verdict(plan: BisPlan, tie: ManaStat): ManaVerdict {
  return verdictOf(picksOf(plan), ammoOf(plan), plan.opts, tie)
}

/** Aiming for targets: the first side's loadout, or the other's when the first makes that one the higher and it agrees. */
function byTargets(first: BisPlan, side: ManaStat, on: Sides): BisPlan {
  const mana = verdict(first, side)
  if (mana.stat === side) return { ...first, mana }
  const second = on(mana.stat)
  const then = verdict(second, mana.stat)
  // Each side's answer makes the other the higher (the targets leave the two level): the first stands, read as it truly is.
  return then.stat === mana.stat ? { ...second, mana: then } : readOn(first, mana)
}

/** The sheet's loadout: `plan` as it is for classes that cast from one attribute or none, else as the header says. */
export function planByMana(opts: BisOptions, plan: (opts: BisOptions) => BisPlan): BisPlan {
  if (!castsFromBoth(opts.model.conv)) return plan(opts)
  const made: Partial<Record<ManaStat, BisPlan>> = {}
  const on: Sides = (stat) => (made[stat] ??= plan({ ...opts, model: withMana(opts.model, stat) }))
  const side = manaStatOf(opts.model.conv) ?? 'INT'
  // With no Mana chip in a tier the two sides score alike: one search, then which attribute it is.
  const idle = laneOf(opts.setup.board, 'MANA') === 'Off'
  if (opts.aims !== undefined && on(side).chosen.aimed !== undefined) return byTargets(on(side), side, on)
  return idle ? readOn(on(side), verdict(on(side), side)) : byTier(opts, on)
}
