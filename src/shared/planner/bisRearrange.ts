// planner/bisRearrange.ts: THE PLAYER'S OWN ARRANGEMENT READ ONTO A CHOSEN LOADOUT (owner, 2026-12-13; `bisSheet.BisPlacement`
// has the ask, `bisArrange.ts` what the tab stores). Moved out of `bisSheet.ts`, which reads the answer back.
//
// PURE, type-only imports of the sheet (it imports this).

import type { BisPlacement, Candidates, Chosen } from './bisSheet'
import type { Scored } from './bisLoadout'
import type { PlanSlotId } from './types'

/** A placement read onto the chosen loadout: the indices, where each cell's item came from, and what that did to the total. */
export interface Rearranged {
  choice: number[]
  /** per cell, the cell whose chosen item it now holds (itself when nothing moved) */
  from: number[]
  delta: number
}

const EMPTY_CELL = ''

/** A cell's item as the loadout's total counts it: its stats there, the damage-first weight left out (`bisSheet.choose`). */
const worthIn = (list: readonly Scored[], index: number, prioWeight: number): number => (index < 0 ? 0 : list[index].base - list[index].prio * prioWeight)

/**
 * THE TWO-HANDER RULE UNDER A REARRANGEMENT: Primary keeps a two-hander, or keeps a one-hander. Bringing one in would
 * have to empty Secondary and taking one out would leave Secondary open with nothing chosen for it; both change the
 * loadout, not only where its items sit.
 */
function handsKept(order: readonly PlanSlotId[], lists: readonly Scored[][], before: readonly number[], after: readonly number[]): boolean {
  const p = order.indexOf('PRIMARY')
  const twoHand = (c: readonly number[]): boolean => c[p] >= 0 && lists[p][c[p]].twoHand
  return twoHand(before) === twoHand(after)
}

/** A bow the player moved into Range gets the arrow Ammo holds for a bow, when a copy is free (it scores nothing: `cellScore`). */
function arrowForMovedBow({ order, lists, arrows }: Candidates, out: number[]): void {
  const [range, ammo] = [order.indexOf('RANGE'), order.indexOf('AMMO')]
  const arrow = arrows.at(0)
  if (arrow === undefined || out[ammo] >= 0 || out[range] < 0 || lists[range][out[range]].bow !== true) return
  if (out.filter((j, i) => j >= 0 && lists[i][j].key === arrow.key).length < arrow.copies) out[ammo] = lists[ammo].indexOf(arrow)
}

/**
 * The chosen loadout with the player's placement, or undefined when the placement is not a rearrangement of it (an
 * item it does not hold there, one that does not fit its new cell, Ammo, the two-hander rule): the sheet then reads
 * as chosen. The total changes only where an item's points depend on its cell: a weapon's ratio counts in the hands and
 * Range, never in an Any slot (`tierWeights.ratioCounts`). Aiming for targets nothing depends on the cell.
 */
export function rearrange(c: Candidates, chosen: Chosen, placed: BisPlacement): Rearranged | undefined {
  const { order, lists } = c
  const choice = chosen.choice
  const at = (Object.keys(placed) as PlanSlotId[]).map((cell) => order.indexOf(cell))
  if (at.some((i) => i < 0 || order[i] === 'AMMO')) return undefined
  const keyAt = (i: number): string => (choice[i] >= 0 ? lists[i][choice[i]].key : EMPTY_CELL)
  const free = [...at]
  const out = [...choice]
  const from = order.map((_, i) => i)
  for (const i of at) {
    const want = placed[order[i]] ?? EMPTY_CELL
    const k = free.findIndex((j) => keyAt(j) === want)
    out[i] = want === EMPTY_CELL ? -1 : lists[i].findIndex((s) => s.key === want)
    if (k < 0 || (want !== EMPTY_CELL && out[i] < 0)) return undefined
    from[i] = free.splice(k, 1)[0]
  }
  if (!handsKept(order, lists, choice, out)) return undefined
  arrowForMovedBow(c, out)
  const weight = chosen.priced.prioWeight ?? 0
  const delta = chosen.aimed !== undefined ? 0 : at.reduce((sum, i) => sum + worthIn(lists[i], out[i], weight) - worthIn(lists[i], choice[i], weight), 0)
  return { choice: out, from, delta }
}
