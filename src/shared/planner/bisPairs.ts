// planner/bisPairs.ts — WHERE A PAIR'S TWO PICKS SIT ON THE BEST IN SLOT SHEET: the cells that come in twos (ears,
// wrists, rings, the two Any slots) and the layout that puts each pick on the side the player wears it, or facing the
// worn item it is most like. Only the side moves, never a score or the total. Moved out of `bisSheet.ts` (which
// re-exports `alignPairsToWorn`) when the locks came (2026-12-14): a locked pick stays in the cell it was locked in.
//
// PURE, type-only imports of the sheet (it imports this), relative value imports (the shared/planner house rule).

import type { BisCell, BisSheet } from './bisSheet'
import type { GearRow } from './gear'
import { itemLikeness } from './itemLikeness'
import type { TierModel } from './tierWeights'
import type { PlanSlotId } from './types'

/** The cells that come in twos: the same slot, so either holds the other's pick at the same score. */
export const PAIRS: readonly (readonly [PlanSlotId, PlanSlotId])[] = [['EAR', 'EAR2'], ['WRIST', 'WRIST2'], ['FINGER', 'FINGER2'], ['ANY1', 'ANY2']]

/** The worn item itself outranks any likeness (`itemLikeness` ends at 5). */
const SAME_ITEM = 100

/**
 * LAY EACH PAIR ON THE SIDE THE PLAYER ALREADY WEARS IT (owner, 2026-11-24: *"i have earring of
 * bashing, just on the other ear....."*, *"if an item is lore i can't equip 2...."*). The search
 * puts a pair's two picks in either order, so an item worn in the second ear could be shown in the
 * first, read as a second copy, with an amber border on both. Swapping the two cells (pick, its
 * other-haste and runners-up together) changes no score and no total: only the side.
 *
 * WITH NEITHER PICK WORN, EACH FACES THE WORN ITEM IT IS MOST LIKE (`itemLikeness`; owner, 2026-12-12:
 * his Jagged Blade was compared with his shield and the sheet's shield with Blood's Unity).
 */
export function alignPairsToWorn(sheet: BisSheet, wornRow: (cell: PlanSlotId) => GearRow | undefined, model: TierModel): BisSheet {
  const cells = [...sheet.cells]
  const hit = (c: BisCell | undefined, side: PlanSlotId): number => {
    const [pick, worn] = [c?.pick?.row, wornRow(side)]
    if (pick === undefined || worn === undefined) return 0
    return pick.key === worn.key ? SAME_ITEM : itemLikeness(pick, worn, model)
  }
  for (const [a, b] of PAIRS) {
    const i = cells.findIndex((c) => c.cell === a)
    const j = cells.findIndex((c) => c.cell === b)
    // A locked pick stays in the cell it was locked in.
    if (i < 0 || j < 0 || cells[i].locked === true || cells[j].locked === true) continue
    if (hit(cells[j], a) + hit(cells[i], b) <= hit(cells[i], a) + hit(cells[j], b) + 1e-9) continue
    const first = cells[i]
    cells[i] = { ...cells[j], cell: a }
    cells[j] = { ...first, cell: b }
  }
  return { ...sheet, cells }
}
