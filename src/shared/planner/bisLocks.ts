// planner/bisLocks.ts — THE PLAYER LOCKS AN ITEM IN A SLOT OF THE BEST IN SLOT SHEET (owner, 2026-12-14: *"lets add a
// Lock icon on each suggestion (primary and the 5 next bests) so someone can say no, i want this item always in this
// slot"* and *"also if their item isn't in the top 5 comparison to lock, a "lock worn" button"*).
//
// A LOCK IS A CELL AND AN ITEM KEY. The sheet then always puts that item in that cell and chooses every other cell
// around it (`BisOptions.locked`, read in `bisSheet.ts`): Lore still places an item once, a two-hander in Primary still
// closes Secondary, haste still counts once with the locked item in place. Never Ammo: it gives no stats and holds the
// arrow for the bow in Range (owner, 2026-12-13), so its pick follows the bow.
//
// THE RULES THAT KEEP LOCKS FROM FIGHTING EACH OTHER, applied when one is set (`withLock`): a cell holds one lock, a
// Lore item is locked in one cell (locking it elsewhere moves the lock), and a two-hander locked in Primary leaves no
// lock in Secondary (and the other way round). A plain item may be locked in two cells, as the sheet may wear two.
//
// LOCK AND EXCLUDE UNDO EACH OTHER, the newer word wins: locking an excluded item puts it back, excluding a locked item
// unlocks it (`withoutItem`); the renderer does both, the stores being two.
//
// STORED as the shared per-character marks (renderer `lib/characterMarks.ts`), one `cell:key` mark a lock
// (`lockMarks`, `locksFromMarks`); marks are lowercase, cells are read back in capitals.
//
// PURE, relative value imports (the shared/planner house rule) so the node test runner loads it.

import type { GearRow } from './gear'
import { isLoreRow } from './bisSheet'
import { gearHandedness } from './roleWeights'
import { PLAN_SLOTS, type PlanSlotId } from './types'

/** The item key the player locked in each cell. */
export type BisLocks = Partial<Record<PlanSlotId, string>>

/** Can a cell be locked? Every one but Ammo. */
export const lockable = (cell: PlanSlotId): boolean => cell !== 'AMMO'

const twoHanded = (row: Pick<GearRow, 'skill'> | undefined): boolean => row !== undefined && gearHandedness(row.skill) === '2h'

/** The locks but those `drop` refuses. */
function keep(locks: BisLocks, drop: (cell: PlanSlotId, key: string) => boolean): BisLocks {
  const out: BisLocks = {}
  for (const [cell, key] of Object.entries(locks) as [PlanSlotId, string][]) if (!drop(cell, key)) out[cell] = key
  return out
}

/** The locks without `cell`'s. */
export const withoutLock = (locks: BisLocks, cell: PlanSlotId): BisLocks => keep(locks, (c) => c === cell)

/** The locks without any of `key` (it was excluded). */
export const withoutItem = (locks: BisLocks, key: string): BisLocks => keep(locks, (_c, k) => k === key)

/**
 * The locks with `row` locked in `cell`. `rowOf` finds a locked key's row, for the two-hander rule. A Lore item's lock
 * in another cell moves here; a two-hander in Primary drops Secondary's lock, and a lock in Secondary drops a two-hander's
 * in Primary.
 */
export function withLock(locks: BisLocks, cell: PlanSlotId, row: Pick<GearRow, 'key' | 'flags' | 'skill'>, rowOf: (key: string) => Pick<GearRow, 'skill'> | undefined): BisLocks {
  if (!lockable(cell)) return locks
  let out = isLoreRow(row) ? withoutItem(locks, row.key) : { ...locks }
  if (cell === 'PRIMARY' && twoHanded(row)) out = withoutLock(out, 'SECONDARY')
  const primary = out.PRIMARY
  if (cell === 'SECONDARY' && primary !== undefined && twoHanded(rowOf(primary))) out = withoutLock(out, 'PRIMARY')
  return { ...out, [cell]: row.key }
}

/** The locks in sheet order (`PLAN_SLOTS`), for the toolbar's Locked chip (owner, 2026-12-15). */
export function lockList(locks: BisLocks): { cell: PlanSlotId; key: string }[] {
  return PLAN_SLOTS.flatMap((cell) => {
    const key = locks[cell]
    return key === undefined ? [] : [{ cell, key }]
  })
}

const SEP = ':'

/** The locks as marks, one `cell:key` each. */
export function lockMarks(locks: BisLocks): string[] {
  return (Object.entries(locks) as [PlanSlotId, string][]).map(([cell, key]) => `${cell}${SEP}${key}`.toLowerCase())
}

/** Marks read back as locks: a mark that names no lockable cell is skipped; a cell named twice keeps the last. */
export function locksFromMarks(marks: Iterable<string>): BisLocks {
  const out: BisLocks = {}
  for (const mark of marks) {
    const at = mark.indexOf(SEP)
    const cell = mark.slice(0, at).toUpperCase() as PlanSlotId
    const key = mark.slice(at + 1)
    if (at > 0 && key !== '' && PLAN_SLOTS.includes(cell) && lockable(cell)) out[cell] = key
  }
  return out
}
