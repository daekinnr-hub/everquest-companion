// planner/bisArrange.ts — THE PLAYER REARRANGES THE BEST IN SLOT SHEET (owner, 2026-12-13: *"In the BiS, items that
// are recommended for either Any slot can be swapped with the recommendations for the other Any slot or for the
// slot(s) that the item would normally be equipped. For example, if the BiS calculator is recommending to me Robe of
// the Azure Sky, Lustrous Russet Breastplate, and Tolan's Darkwood Breastplate for Chest and the two Any slots, they
// should be able to be rearranged between those slots in any combination."*).
//
// A SWAP TRADES TWO PICKS between cells each item fits (`bisSheet.fitsCell`: an Any slot takes anything, a two-hander
// never goes in Secondary). Never Ammo: it gives no stats and holds an arrow for the bow only (owner, 2026-12-13), so
// no stat item goes in and no arrow comes out. Primary keeps its kind (`canSwap`): a two-hander in or out would change
// Secondary, which is a different loadout, not a different arrangement of it.
//
// THE ARRANGEMENT IS STORED AGAINST THE SHEET IT WAS MADE ON: `from` is what the sheet chose for each moved cell, `to`
// what the player put there. It applies only while the sheet still chooses every `from` item in its cell, so a changed
// recommendation (a new board, a new item, a class) falls back to the sheet's own layout and never leaves a stale swap.
// Swapping back drops the cell; an arrangement with no cell left is none.
//
// A LOCKED PICK NEVER MOVES (owner, 2026-12-14: *"i want this item always in this slot"*; `bisLocks.ts`): its card trades
// with none, and a stored arrangement that would move it waits, as for a changed recommendation.
//
// THE TOTAL: an item counts the same in an Any slot as in its own slot, haste once and caps on the whole loadout, so a
// rearrangement of the same items scores the same. The one exception is a weapon's ratio, which counts in Primary,
// Secondary and Range and never in an Any slot; `bisSheet.readBisSheet` reads the new total and says by how much.
//
// PURE, relative value imports (the shared/planner house rule) so the node test runner loads it.

import { fitsCell, type BisPlacement, type BisSheet } from './bisSheet'
import type { GearRow } from './gear'
import { gearHandedness } from './roleWeights'
import { PLAN_SLOTS, type PlanSlotId } from './types'

export interface BisArrangement {
  /** the item key the sheet chose for each moved cell */
  from: Partial<Record<PlanSlotId, string>>
  /** the item key the player put there */
  to: Partial<Record<PlanSlotId, string>>
}

type Cells = Pick<BisSheet, 'cells'>

const pickIn = (sheet: Cells, cell: PlanSlotId): GearRow | undefined => sheet.cells.find((c) => c.cell === cell)?.pick?.row

const lockedIn = (sheet: Cells, cell: PlanSlotId): boolean => sheet.cells.find((c) => c.cell === cell)?.locked === true

const twoHanded = (row: GearRow): boolean => gearHandedness(row.skill) === '2h'

/** May the picks in `a` and `b` trade places? Both picked, neither locked, different items, each fitting the other's cell, never Ammo, Primary keeping its kind. */
export function canSwap(sheet: Cells, a: PlanSlotId, b: PlanSlotId): boolean {
  if (a === b || a === 'AMMO' || b === 'AMMO' || lockedIn(sheet, a) || lockedIn(sheet, b)) return false
  const [x, y] = [pickIn(sheet, a), pickIn(sheet, b)]
  if (x === undefined || y === undefined || x.key === y.key) return false
  if (!fitsCell(x, b) || !fitsCell(y, a)) return false
  return !(a === 'PRIMARY' || b === 'PRIMARY') || twoHanded(x) === twoHanded(y)
}

/** The cells the pick in `cell` can trade places with, in sheet order. */
export function swapTargets(sheet: Cells, cell: PlanSlotId): PlanSlotId[] {
  return sheet.cells.map((c) => c.cell).filter((c) => canSwap(sheet, cell, c))
}

/** Is the stored arrangement for this sheet: does the sheet still choose every item it moved, in the cell it moved it from, and is none of them locked there? */
export function arrangementApplies(arrangement: BisArrangement | null, chosen: Cells): arrangement is BisArrangement {
  if (arrangement === null) return false
  const cells = Object.keys(arrangement.to) as PlanSlotId[]
  return cells.length > 0 && cells.every((c) => arrangement.from[c] !== undefined && pickIn(chosen, c)?.key === arrangement.from[c] && !lockedIn(chosen, c))
}

/** The placement `readBisSheet` reads: every cell but Ammo as the sheet lays it out (pairs on the worn side included), the moved ones as the player put them. */
export function placementOf(arrangement: BisArrangement, chosen: Cells): BisPlacement {
  const out: BisPlacement = {}
  for (const c of chosen.cells) if (c.cell !== 'AMMO') out[c.cell] = arrangement.to[c.cell] ?? c.pick?.row.key ?? null
  return out
}

/**
 * The arrangement after the player swaps the picks in `a` and `b` on the sheet as shown. `current` is the arrangement
 * in force (null for none), `chosen` the sheet's own layout. Cells back where the sheet put them are dropped; nothing
 * left is null.
 */
export function withSwap(current: BisArrangement | null, chosen: Cells, shown: Cells, [a, b]: readonly [PlanSlotId, PlanSlotId]): BisArrangement | null {
  const [x, y] = [pickIn(shown, a), pickIn(shown, b)]
  if (x === undefined || y === undefined) return current
  const to: Partial<Record<PlanSlotId, string>> = { ...(current?.to ?? {}), [a]: y.key, [b]: x.key }
  const out: BisArrangement = { from: {}, to: {} }
  for (const c of Object.keys(to) as PlanSlotId[]) {
    const own = pickIn(chosen, c)?.key
    if (own === undefined || own === to[c]) continue
    out.from[c] = own
    out.to[c] = to[c]
  }
  return Object.keys(out.to).length === 0 ? null : out
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The cell → item key pairs of a stored record that name a real cell and a key. */
function keysOf(raw: unknown): Partial<Record<PlanSlotId, string>> {
  const out: Partial<Record<PlanSlotId, string>> = {}
  if (!isRecord(raw)) return out
  for (const cell of PLAN_SLOTS) {
    const v = raw[cell]
    if (typeof v === 'string' && v !== '') out[cell] = v
  }
  return out
}

/** A stored arrangement, or null when it is not one: two cells or more, each with both its keys, never Ammo. */
export function sanitizeArrangement(raw: unknown): BisArrangement | null {
  if (!isRecord(raw)) return null
  const [from, to] = [keysOf(raw.from), keysOf(raw.to)]
  const cells = Object.keys(to) as PlanSlotId[]
  if (cells.length < 2 || cells.includes('AMMO') || cells.some((c) => from[c] === undefined) || Object.keys(from).length !== cells.length) return null
  return { from, to }
}
