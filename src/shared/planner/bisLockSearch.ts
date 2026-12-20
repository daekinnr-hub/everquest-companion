// planner/bisLockSearch.ts — THE PLAYER'S LOCKS IN THE BEST IN SLOT SEARCHES (owner, 2026-12-14: *"i want this item
// always in this slot"*; the lock rules are `bisLocks.ts`). `bisSheet.ts` builds each cell's scored list; here a locked
// cell's list becomes its item alone, weighted so every search keeps it, and the choice is read back onto the full
// lists, so the cards and their Next best lists read the item as it is.
//
// PURE, type-only imports of the sheet (it imports this), relative value imports (the shared/planner house rule).

import type { BisCell } from './bisSheet'
import type { GearRow } from './gear'
import type { Scored } from './bisLoadout'
import type { BisLocks } from './bisLocks'
import type { PlanSlotId } from './types'

/**
 * WHAT A LOCK WEIGHS IN EVERY SEARCH, in damage-first ratio points: 100, so 100 x `DAMAGE_FIRST` = 1e8 points. A whole
 * loadout is worth about 2e7 at most (three ratios of a few points at `DAMAGE_FIRST`, and 23 cells of stats at "S always
 * wins", 25^3 a unit), so no search ever leaves a locked item out to gain elsewhere: the exact search (its `base`), the
 * caps pass and the targets' search (their `prio x prioWeight`) all count it. It rides on `prio` only in the search
 * lists, so it goes back out with the damage-first weight (`bisSheet.choose`) and is never shown.
 */
export const LOCK_PRIO = 100

/** What `lockedLists` scores a locked item with that its cell's list lacks: every row, and the sheet's own cell scorer. */
export interface LockScoring {
  rows: readonly GearRow[]
  /** the rows that fit the cell, scored there (`bisSheet.scoreCell`) */
  score: (cell: PlanSlotId, rows: readonly GearRow[]) => Scored[]
  /** the damage-first weight, a `prio` point in points */
  prioWeight: number
}

/** A locked row the gates left out of its cell's list, scored there; undefined when no row has the key or it does not fit the cell. */
function outside(cell: PlanSlotId, key: string, { rows, score }: Pick<LockScoring, 'rows' | 'score'>): Scored | undefined {
  const row = rows.find((r) => r.key === key)
  return row === undefined ? undefined : score(cell, [row]).at(0)
}

/**
 * The lists the searches choose from: a locked cell offers only its item, at `LOCK_PRIO` and at least one copy per cell
 * locked to it, so the cell holds it or nothing, and every search holds it. A locked item the gates left out of its cell's list (excluded,
 * another release, a class the picks lack, not owned in Owned only) is scored there and added to that list first,
 * so the sheet reads it back: the lock is the player's own word. `lists` itself when nothing is locked. Never Ammo.
 */
export function lockedLists(order: readonly PlanSlotId[], lists: Scored[][], locked: BisLocks | undefined, { rows, score, prioWeight }: LockScoring): Scored[][] {
  if (locked === undefined) return lists
  let any = false
  const out = order.map((cell, i) => {
    const key = locked[cell]
    if (key === undefined || cell === 'AMMO') return lists[i]
    const own = lists[i].find((s) => s.key === key) ?? outside(cell, key, { rows, score })
    if (own === undefined) return lists[i]
    if (!lists[i].includes(own)) lists[i].push(own)
    any = true
    // as many copies as cells locked to it: an item not held is placed once (`bisSheet.copiesOf`), but two locks are two
    const copies = Math.max(own.copies, order.filter((c) => c !== 'AMMO' && locked[c] === key).length)
    return [{ ...own, prio: own.prio + LOCK_PRIO, base: own.base + LOCK_PRIO * prioWeight, copies }]
  })
  return any ? out : lists
}

/**
 * A choice made on the search lists, read onto the full `lists`: a locked cell's weighted entry becomes its item's own
 * (its real `prio`), the other cells' lists being the same arrays.
 */
export function onLists<T extends { choice: number[]; surplus?: Scored[][] }>(lists: readonly Scored[][], search: readonly Scored[][], chosen: T): T {
  if (search === lists) return chosen
  const same = (i: number): boolean => search[i] === lists[i]
  const own = (i: number, s: Scored): Scored => lists[i].find((x) => x.key === s.key) ?? s
  const choice = chosen.choice.map((j, i) => (j < 0 || same(i) ? j : lists[i].indexOf(own(i, search[i][j]))))
  const surplus = chosen.surplus?.map((list, i) => (same(i) ? list : list.map((s) => own(i, s))))
  return { ...chosen, choice, ...(surplus === undefined ? {} : { surplus }) }
}

/** Marks each cell whose pick is the item locked there. */
export function markLocked(byCell: ReadonlyMap<PlanSlotId, BisCell>, locked: BisLocks | undefined): void {
  if (locked === undefined) return
  for (const [cell, read] of byCell) if (cell !== 'AMMO' && read.pick !== undefined && locked[cell] === read.pick.row.key) read.locked = true
}
