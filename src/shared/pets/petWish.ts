// pets/petWish.ts: the pet wishlist (owner F4, 2026-12-04: "a pet wishlist so it shows items
// they should go get that they don't have in their inventory"). Items the pets can use that the
// character does not own, each scored like the plan scores and compared with the best copy the
// character owns for the same wear slot; only real gains, biggest first, with where they drop.

import type { GearRow } from '../planner/gear'
import type { EquipSlot } from '../planner/types'
import { itemValue, type PetMode, type PetScoreContext } from './petScore'
import { petSlots, petUse, type PetCandidate, type PetUse, type PetWearRule } from './petPlan'

/** A gear row with the drop witnesses the gear index view carries. */
export type PetWishSource = GearRow & { dropMobs?: readonly string[]; dropZones?: readonly string[]; dropPages?: readonly string[] }

export interface PetWishRow {
  row: PetWishSource
  use: PetUse
  /** the wear slot it gains most in */
  slot: EquipSlot
  score: number
  /** over the best owned copy for that wear slot */
  gain: number
  hay: string
}

export interface PetWishInput {
  index: readonly PetWishSource[]
  owned: readonly PetCandidate[]
  rule: PetWearRule
  ctx: PetScoreContext
  mode: PetMode
  /** the era gate: true hides the row (gearData `eraHidden`) */
  hidden: (row: GearRow) => boolean
}

/** The most rows listed: the wishlist is a short list of what to go get. */
export const PET_WISH_LIMIT = 60

function bestOwnedBySlot(input: PetWishInput): Map<EquipSlot, number> {
  const best = new Map<EquipSlot, number>()
  for (const c of input.owned) {
    if (petUse(c.row, input.rule) === null) continue
    const v = itemValue(c.row, input.mode, input.ctx)
    for (const s of petSlots(c.row)) best.set(s, Math.max(best.get(s) ?? 0, v))
  }
  return best
}

function hayOf(r: PetWishSource): string {
  return [r.name, r.slots.join(' '), r.skill ?? '', (r.dropMobs ?? []).join(' '), (r.dropZones ?? []).join(' '), r.effects.map((e) => e.name).join(' ')].join(' ').toLowerCase()
}

export function petWishRows(input: PetWishInput): PetWishRow[] {
  const ownedKeys = new Set(input.owned.map((c) => c.row.key))
  const best = bestOwnedBySlot(input)
  const out: PetWishRow[] = []
  for (const row of input.index) {
    const slots = petSlots(row)
    if (ownedKeys.has(row.key) || slots.length === 0 || input.hidden(row)) continue
    const use = petUse(row, input.rule)
    if (use === null) continue
    const score = itemValue(row, input.mode, input.ctx)
    let slot = slots[0]
    let gain = -Infinity
    for (const s of slots) {
      const g = score - (best.get(s) ?? 0)
      if (g > gain) [slot, gain] = [s, g]
    }
    if (gain > 1e-9) out.push({ row, use, slot, score, gain, hay: hayOf(row) })
  }
  return out.sort((a, b) => b.gain - a.gain || a.row.name.localeCompare(b.row.name)).slice(0, PET_WISH_LIMIT)
}

/** The wishlist's filter: the same slot and words as the storage table. */
export function filterPetWish(rows: readonly PetWishRow[], slot: EquipSlot | 'ALL', query: string): PetWishRow[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return rows.filter((r) => (slot === 'ALL' || r.row.slots.includes(slot)) && words.every((w) => r.hay.includes(w)))
}

/**
 * How many rows a rule keeps off the list (owner, 2026-12-15: nothing is hidden without a way back): the rows with the
 * wider gate `wide` (the rule switched off) less the rows with the list's own. The Pet wishlist's "N hidden: not out yet".
 */
export function petWishHidden(input: PetWishInput, wide: (row: GearRow) => boolean): number {
  return petWishRows({ ...input, hidden: wide }).length - petWishRows(input).length
}
