// shared/planner/bisUpgrade.ts — DOES THIS ITEM BEAT WHAT THE CHARACTER WEARS, and by how much (owner, 2026-12-14, the
// Zone page: "what loots are important that drop here"; requirements/map-improvements.md).
//
// It is Best in slot's own worn compare, asked of an item the sheet did not pick: the item's `cellScore` in a cell
// against the worn item's `cellScore` in the same cell, both beside the sheet's cell (`BisCell`: the other cells' haste,
// what they give towards the caps, the targets when the sheet aims). BisCompare.tsx makes the same two calls for its
// "Worn:" score, so the gain said here and the scores on the Best in slot tab can never disagree.
//
// THE RULES, stated once:
//   - only cells the item fits (`fitsCell`); never Ammo (no worn stats count there, owner 2026-12-13) and never an Any
//     cell (gearCompare.ts decision 3: a cell that constrains no slot is not "the slot this item occupies");
//   - a bare cell is worn score 0, so anything that scores there is an upgrade (the dump says the place is empty), except
//     a bare hand beside a weapon worn in Hands, which swings it (Celestial Fists; `swungIn`, handsWeapon.ts);
//   - and the mirror: a Hands item in place of a worn Hands weapon also takes its swing out of each bare hand, so the
//     worn side in HANDS is the weapon's own score plus its swing's in those hands (`handsSwingsLost`);
//   - a two-hander in Primary replaces both hands, so the worn side is Primary's score plus Secondary's;
//   - the item already worn in that cell is no upgrade there;
//   - DAMAGE FIRST, as the sheet ranks a cell (`bisSheet.damageFirst`, owner 2026-11-24): where an S-lane ratio counts,
//     an item whose ratio there is below the worn one's is no upgrade, whatever its stats score. Without it a Sarnak
//     Skullsplitter (off-hand ratio 0.61, SV Disease and Poison 19 on an S resists lane) was called +213.4 over a worn
//     Wu's Fist of Mastery +11 (0.97) in Secondary, an item the sheet itself ranks below it (owner, 2026-12-15);
//     a better ratio with a lower score is still left out (the gain says points, and there are none to say);
//   - the best cell wins; a gain under `MIN_GAIN` points is no upgrade (scores are kept to three places).
// WHO MAY HAVE IT is the sheet's own row gate (`sheetUpgrade` -> `bisAdmits`: classes, deity, the excluded list, the
// Era menu, Obtainable, Owned only), so nothing is called an upgrade that the sheet itself would hide (coordinator,
// 2026-12-15). The caller decides that a dump exists at all: with no `/outputfile inventory` nothing is known to be
// worn, and every item would look like an upgrade.
//
// PURE, relative value imports (the shared/planner house rule) so the node test runner loads it.

import type { GearRow } from './gear'
import { bisAdmits, cellScore, damageFirst, fitsCell, type BisCell, type BisOptions } from './bisSheet'
import { gearHandedness } from './roleWeights'
import { effectiveHands, handSwingRow, isHandsWeapon } from './handsWeapon'
import { equipSlotOf, isAnyCell, type PlanSlotId } from './types'

/** Below this many points over what is worn, an item is not called an upgrade. */
export const MIN_GAIN = 0.05

export interface WornUpgrade {
  cell: PlanSlotId
  /** the item's score in that cell minus what is worn there */
  gain: number
  score: number
  wornScore: number
  /** the worn item's name; absent when the cell is bare */
  worn?: string
}

/** What the compare reads: the sheet's cells, what is worn in each, and the board. */
export interface UpgradeAsk {
  cells: readonly BisCell[]
  wornIn: (cell: PlanSlotId) => GearRow | undefined
  opts: Pick<BisOptions, 'setup' | 'model' | 'classes' | 'hasteRoom'>
}

/**
 * The worn side's score and damage-first ratio in one cell: what is there, for a two-hander in Primary the off hand too,
 * and in HANDS, when `row` is no Hands weapon, the swings the worn Hands weapon gives the bare hands.
 */
function wornScoreIn(c: BisCell, row: GearRow, ask: UpgradeAsk): { score: number; prio: number; worn?: string } {
  const twoHander = gearHandedness(row.skill) === '2h'
  const worn = swungIn(c.cell, ask)
  let score = worn === undefined ? 0 : cellScore(worn, c.cell, c, ask.opts).score
  let prio = worn === undefined ? 0 : damageFirst(worn, c.cell, ask.opts)
  if (equipSlotOf(c.cell) === 'HANDS' && !isHandsWeapon(row)) {
    const lost = handsSwingsLost(ask)
    score += lost.score
    prio += lost.prio
  }
  if (twoHander && equipSlotOf(c.cell) === 'PRIMARY') {
    const off = ask.cells.find((x) => equipSlotOf(x.cell) === 'SECONDARY')
    const offWorn = off === undefined ? undefined : swungIn(off.cell, ask)
    if (off !== undefined && offWorn !== undefined) {
      score += cellScore(offWorn, off.cell, off, ask.opts).score
      prio += damageFirst(offWorn, off.cell, ask.opts) // the search's two-hander variant: main hand plus weighted off hand
    }
  }
  return { score, prio, ...(worn === undefined ? {} : { worn: worn.name }) }
}

/**
 * What the worn Hands weapon gives the hands it swings in (each bare, open hand; `swungIn`), as those cells score it:
 * what an item in its place in HANDS takes away (Celestial Fists for gloves leaves both bare hands with nothing).
 */
function handsSwingsLost(ask: UpgradeAsk): { score: number; prio: number } {
  let score = 0
  let prio = 0
  for (const hand of ask.cells) {
    const slot = equipSlotOf(hand.cell)
    if ((slot !== 'PRIMARY' && slot !== 'SECONDARY') || ask.wornIn(hand.cell) !== undefined) continue
    const swing = swungIn(hand.cell, ask)
    if (swing === undefined) continue
    score += cellScore(swing, hand.cell, hand, ask.opts).score
    prio += damageFirst(swing, hand.cell, ask.opts)
  }
  return { score, prio }
}

/**
 * What a cell swings or wears: the worn item, or for a bare, open hand the weapon worn in Hands as that hand swings it
 * (Malkil, 2026-12-18; `handsWeapon.handSwingRow`, named "Celestial Fists (Hands)"), so a weapon is weighed against it.
 */
function swungIn(cell: PlanSlotId, ask: UpgradeAsk): GearRow | undefined {
  const worn = ask.wornIn(cell)
  const slot = equipSlotOf(cell)
  if (worn !== undefined || (slot !== 'PRIMARY' && slot !== 'SECONDARY')) return worn
  const wornAt = (s: 'PRIMARY' | 'HANDS'): GearRow | undefined => {
    const at = ask.cells.find((x) => equipSlotOf(x.cell) === s)
    return at === undefined ? undefined : ask.wornIn(at.cell)
  }
  const hands = wornAt('HANDS')
  const eff = effectiveHands({ primary: slot === 'SECONDARY' ? wornAt('PRIMARY') : undefined, hands })
  return hands !== undefined && (slot === 'PRIMARY' ? eff.primary : eff.secondary).from === 'hands' ? handSwingRow(hands) : undefined
}

/** Below the worn ratio by more than float dust (both are kept to two places). */
const RATIO_DUST = 1e-9

/** The cell where the item beats what is worn by the most, or undefined when it beats it nowhere. */
export function wornUpgrade(row: GearRow, ask: UpgradeAsk): WornUpgrade | undefined {
  let best: WornUpgrade | undefined
  for (const c of ask.cells) {
    if (c.cell === 'AMMO' || isAnyCell(c.cell) || !fitsCell(row, c.cell)) continue
    if (ask.wornIn(c.cell)?.key === row.key) continue
    const worn = wornScoreIn(c, row, ask)
    if (damageFirst(row, c.cell, ask.opts) < worn.prio - RATIO_DUST) continue // damage first (file header)
    const score = cellScore(row, c.cell, c, ask.opts).score
    const gain = Math.round((score - worn.score) * 1000) / 1000
    if (gain < MIN_GAIN || (best !== undefined && gain <= best.gain)) continue
    best = { cell: c.cell, gain, score, wornScore: worn.score, ...(worn.worn === undefined ? {} : { worn: worn.worn }) }
  }
  return best
}

/** The sheet's own row gate, the same `BisOptions` fields the sheet is searched with. */
export type SheetGate = Pick<BisOptions, 'classes' | 'deity' | 'admit' | 'owned' | 'held' | 'excluded' | 'listed'>

/** `wornUpgrade` for an item the sheet may use at all (`bisAdmits`); undefined for one it would hide. */
export function sheetUpgrade(row: GearRow, gate: SheetGate, ask: UpgradeAsk): WornUpgrade | undefined {
  return bisAdmits(row, gate) ? wornUpgrade(row, ask) : undefined
}
