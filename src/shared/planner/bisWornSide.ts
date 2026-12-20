// planner/bisWornSide.ts — AN ITEM THE SHEET KEEPS GOES WHERE THE PLAYER WEARS IT (owner, 2026-12-17: "the app should
// compare like for like"). The search places one copy of an item among cells that score it the same in either order:
// his one Shield of Rainbow Hues, worn in Any 1, could come out in Secondary, and Any 1's card then offered a worse
// shield against the one he wears there. This layout step moves the picks so the kept item sits in the cell it is
// worn in (a trade, or a turn of three when the item there does not fit the other cell), only where each item fits its
// new cell, none is locked, never Ammo, Primary keeps its kind (`bisRearrange`), and it costs nothing: `readBisSheet`
// reads the total again, so a weapon whose ratio counts in a hand and not in an Any slot stays in the hand. Like
// `bisPairs.alignPairsToWorn`, only the side moves; the player's own arrangement is read on top of this layout.
//
// PURE, relative value imports (the shared/planner house rule).

import { canSwap } from './bisArrange'
import { fitsCell, readBisSheet, type BisCell, type BisPlacement, type BisPlan, type BisSheet } from './bisSheet'
import type { PlanSlotId } from './types'

/** Every cell but Ammo as the sheet holds it, the placement `readBisSheet` reads. */
function placementOf(sheet: BisSheet): BisPlacement {
  const out: BisPlacement = {}
  for (const c of sheet.cells) if (c.cell !== 'AMMO') out[c.cell] = c.pick?.row.key ?? null
  return out
}

const free = (c: BisCell | undefined): c is BisCell & { pick: NonNullable<BisCell['pick']> } => c !== undefined && c.cell !== 'AMMO' && c.locked !== true && c.pick !== undefined

/**
 * The moves that put the item in `there` into `at`, the cell it is worn in: a straight trade, or, where the item in `at`
 * does not fit `there` (a ring worn-side cell, a shield's Secondary), a third cell whose item takes `there` and gives
 * up its own place to it (his shield to Any 1, Any 1's ring to Any 2, Any 2's shield to Secondary).
 */
function movesOf(sheet: BisSheet, at: BisCell, there: BisCell): BisPlacement[] {
  const [mine, worn] = [at.pick?.row, there.pick?.row]
  if (mine === undefined || worn === undefined) return []
  const out: BisPlacement[] = []
  if (canSwap(sheet, at.cell, there.cell)) out.push({ [at.cell]: worn.key, [there.cell]: mine.key })
  for (const third of sheet.cells) {
    if (third.cell === at.cell || third.cell === there.cell || !free(third)) continue
    const row = third.pick.row
    if (row.key === worn.key || !fitsCell(row, there.cell) || !fitsCell(mine, third.cell)) continue
    out.push({ [at.cell]: worn.key, [there.cell]: row.key, [third.cell]: mine.key })
  }
  return out
}

/** The sheet with each kept item moved into the cell it is worn in, where that is free; `wornKey` is the item key worn in a cell. */
export function keepWornInPlace(plan: BisPlan, sheet: BisSheet, wornKey: (cell: PlanSlotId) => string | undefined): BisSheet {
  let out = sheet
  for (const { cell } of sheet.cells) {
    const worn = wornKey(cell)
    const at = out.cells.find((c) => c.cell === cell)
    if (worn === undefined || !free(at) || at.pick.row.key === worn) continue
    // the cell the sheet put the worn item in, unless the player wears a copy there too
    const there = out.cells.find((c) => c.cell !== cell && c.pick?.row.key === worn && wornKey(c.cell) !== worn)
    if (!free(there) || !fitsCell(there.pick.row, cell)) continue
    for (const move of movesOf(out, at, there)) {
      const read = readBisSheet(plan, { ...placementOf(out), ...move })
      if (read.arranged === undefined || read.arranged.delta < -1e-6) continue
      const { arranged: _moved, ...layout } = read
      out = layout
      break
    }
  }
  return out
}
