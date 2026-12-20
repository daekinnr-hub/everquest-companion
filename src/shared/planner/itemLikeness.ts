// planner/itemLikeness.ts — HOW ALIKE TWO ITEMS ARE, so the Best in slot sheet compares like with like
// where a slot comes in twos (owner, 2026-12-12, on the two Any slots: *"can we somehow intelligently
// compare items, i think the jagged and bloodmoon would compare better and the 2 shields compare better
// no?"*). It ranks pairings only; no score reads it.
//
// KIND FIRST, THEN STATS: a weapon against a weapon, a shield against a shield, a breastplate against a
// breastplate, then whichever shares the most of its stats. Pure.

import type { GearRow } from './gear'
import { boardStats, isRatioChip } from './tierChips'
import { weaponKindOf, type TierModel } from './tierWeights'

type LikeRow = Pick<GearRow, 'skill' | 'slots' | 'stats'>

const isWeapon = (row: LikeRow): boolean => weaponKindOf(row.skill) !== null || (row.stats.DMG ?? 0) > 0

/** 0 to 1: the wear slots both fit, over the slots either fits. */
function slotOverlap(a: LikeRow, b: LikeRow): number {
  const shared = a.slots.filter((s) => b.slots.includes(s)).length
  const all = new Set([...a.slots, ...b.slots]).size
  return all === 0 ? 0 : shared / all
}

/** 0 to 1: the stats both have, over the stats either has, each in its board unit so HP does not drown STR. */
function statOverlap(a: LikeRow, b: LikeRow, model: TierModel): number {
  const [x, y] = [model.valuesOf(a), model.valuesOf(b)]
  let shared = 0
  let all = 0
  for (const chip of boardStats(false)) {
    if (isRatioChip(chip)) continue
    const [p, q] = [Math.max(0, x[chip] ?? 0), Math.max(0, y[chip] ?? 0)]
    shared += Math.min(p, q) / model.units[chip]
    all += Math.max(p, q) / model.units[chip]
  }
  return all === 0 ? 0 : shared / all
}

/** 0 to 5, higher is more alike: weapon or not (2), the wear slots (2), the stats (1). */
export function itemLikeness(a: LikeRow, b: LikeRow, model: TierModel): number {
  return (isWeapon(a) === isWeapon(b) ? 2 : 0) + 2 * slotOverlap(a, b) + statOverlap(a, b, model)
}
