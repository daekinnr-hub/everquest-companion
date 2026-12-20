// planner/bisHandsWeapon.ts — THE HANDS WEAPON IN THE BEST IN SLOT SEARCH (Malkil, tester, 2026-12-18, relayed by the
// owner: *"if a Primary or Secondary slot is left empty, the character will use the Skill, Damage, Delay, and Ratio from
// the Celestial Fists in the empty slot(s)"*; the rule is `handsWeapon.ts`).
//
// A FIFTH COUPLING BESIDE THE FOUR `bisSearch.ts` NAMES: an item in HANDS adds a weapon to each empty hand. Taken the way
// the others are, by enumeration around the search: the sheet is searched as before, and once more with the Hands
// weapon held in HANDS and its swing (`handsWeapon.handSwingRow`: the weapon block alone, a key of its own) offered in
// PRIMARY and SECONDARY as one more candidate, scored there by the sheet's own cell scorer. A hand that takes the swing
// is a hand left empty. The better loadout wins, the damage-first ratio counted (`rankedWorth`); a tie keeps the one
// without, so a real weapon is never traded for the same ratio. The swing is never read back as a pick: the hand reads
// empty (`offSwing`), and its card says what swings there (`markHandSwings`).
//
// PURE, type-only imports of the sheet (it imports this), relative value imports (the shared/planner house rule).

import type { BisCell } from './bisSheet'
import type { Scored } from './bisLoadout'
import type { GearRow } from './gear'
import { effectiveHands, handSwingRow, handsWeaponLabel, isHandsWeapon } from './handsWeapon'
import type { PlanSlotId } from './types'

/** The lists to search again with the Hands weapon swinging in an empty hand, and which entries are its swing. */
export interface HandsVariant {
  /** `lists` with the swing in PRIMARY and SECONDARY, in order */
  lists: Scored[][]
  /** what the searches choose from: HANDS offers only the Hands weapon; a locked hand keeps its lock */
  search: Scored[][]
  /** the swing entries */
  swings: ReadonlySet<Scored>
}

/** The sheet's cell scorer (`bisSheet.scoreCell`): the rows that fit the cell, scored there, best first. */
export type CellScorer = (cell: PlanSlotId, rows: readonly GearRow[]) => Scored[]

/** A cell's list order (`bisSheet.scoreCell`): damage first, then the score, then the name. */
const byRank = (a: Scored, b: Scored): number => b.prio - a.prio || b.display - a.display || a.row.name.localeCompare(b.row.name)

/** What the variant is made from: the sheet's `Candidates` (order, lists, search lists). */
export interface HandsLists {
  order: readonly PlanSlotId[]
  lists: Scored[][]
  search: Scored[][]
}

/**
 * The variant to search, or undefined when there is none: no Hands weapon in HANDS's list, or the player locked HANDS
 * (`handsLock`, the locked key) to another item. HANDS locked to the Hands weapon itself keeps its weighted lock entry
 * and still swings it (else the lock forced a weaker weapon into a hand). A hand locked to an item keeps its lock and
 * gets no swing.
 */
export function handsVariant({ order, lists, search }: HandsLists, score: CellScorer, handsLock: string | undefined): HandsVariant | undefined {
  const h = order.indexOf('HANDS')
  const fists = h < 0 ? undefined : lists[h].find((s) => isHandsWeapon(s.row) && (handsLock === undefined || s.key === handsLock))
  if (fists === undefined) return undefined
  const swing = handSwingRow(fists.row)
  const swings = new Set<Scored>()
  const withSwing = order.map((cell, i) => {
    if ((cell !== 'PRIMARY' && cell !== 'SECONDARY') || search[i] !== lists[i]) return lists[i]
    const s = score(cell, [swing]).at(0)
    if (s === undefined) return lists[i]
    // one per hand: its own copy key in each, so both hands may swing it
    const one = { ...s, key: `${s.key}:${cell}`, copies: 1 }
    swings.add(one)
    return [...lists[i], one].sort(byRank)
  })
  if (swings.size === 0) return undefined
  return { lists: withSwing, search: order.map((_, i) => (i === h ? (handsLock === undefined ? [fists] : search[h]) : search[i] === lists[i] ? withSwing[i] : search[i])), swings }
}

/** What a chosen loadout is ranked by: its worth plus the damage-first ratios of its picks (the weight `choose` takes back out). */
export function rankedWorth(chosen: { choice: readonly number[]; worth: number }, lists: readonly Scored[][], prioWeight: number): number {
  return chosen.choice.reduce((sum, j, i) => sum + (j >= 0 ? lists[i][j].prio * prioWeight : 0), chosen.worth)
}

/** What `offSwing` reads back of a choice: its picks, and the lists the runners-up come from. */
interface ChoiceLike {
  choice: number[]
  surplus?: Scored[][]
  aimed?: { choice: number[]; ranked: Scored[][] }
}

/**
 * The variant's choice read onto the sheet's own `lists`: a hand that took the swing is empty, every other pick the
 * same item at its index there, the swing dropped from the runners-up lists. Undefined when the swing was taken but
 * HANDS does not hold the Hands weapon (the Hands weapon went elsewhere): that loadout cannot swing it.
 */
export function offSwing<T extends ChoiceLike>(chosen: T, variant: HandsVariant, lists: readonly Scored[][], order: readonly PlanSlotId[]): T | undefined {
  const h = order.indexOf('HANDS')
  const at = (j: number, i: number): Scored | undefined => (j >= 0 ? variant.lists[i][j] : undefined)
  const swung = chosen.choice.some((j, i) => {
    const s = at(j, i)
    return s !== undefined && variant.swings.has(s)
  })
  if (swung && !isHandsWeapon(at(chosen.choice[h], h)?.row)) return undefined
  const back = (choice: readonly number[]): number[] => choice.map((j, i) => {
    const s = at(j, i)
    return s === undefined || variant.swings.has(s) ? -1 : lists[i].indexOf(s)
  })
  const drop = (ranked: Scored[][]): Scored[][] => ranked.map((list) => list.filter((s) => !variant.swings.has(s)))
  return {
    ...chosen,
    choice: back(chosen.choice),
    ...(chosen.surplus === undefined ? {} : { surplus: drop(chosen.surplus) }),
    ...(chosen.aimed === undefined ? {} : { aimed: { ...chosen.aimed, choice: back(chosen.aimed.choice), ranked: drop(chosen.aimed.ranked) } })
  }
}

/** Marks each empty, open hand that swings the weapon its HANDS pick is (`BisCell.swingsFromHands`), however the sheet was arranged. */
export function markHandSwings(byCell: ReadonlyMap<PlanSlotId, BisCell>): void {
  const [primary, secondary, hands] = (['PRIMARY', 'SECONDARY', 'HANDS'] as const).map((c) => byCell.get(c))
  const eff = effectiveHands({ primary: primary?.pick?.row, secondary: secondary?.pick?.row, hands: hands?.pick?.row })
  const name = hands?.pick === undefined ? '' : handsWeaponLabel(hands.pick.row.name)
  if (primary !== undefined && eff.primary.from === 'hands') primary.swingsFromHands = name
  if (secondary !== undefined && eff.secondary.from === 'hands') secondary.swingsFromHands = name
}
