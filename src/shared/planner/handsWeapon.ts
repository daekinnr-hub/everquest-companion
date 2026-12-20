// planner/handsWeapon.ts — A WEAPON WORN IN THE HANDS SLOT SWINGS IN AN EMPTY HAND (Malkil, tester,
// 2026-12-18, relayed by the owner: *"Celestial Fists can count as a weapon, despite being equipped in
// the Hands slot. This means that if a Primary or Secondary slot is left empty, the character will use
// the Skill, Damage, Delay, and Ratio from the Celestial Fists in the empty slot(s). This also applies
// to pets if they can equip them."*; requirements/bis-sheet.md and pets.md).
//
// DATA-DRIVEN, NOT KEYED TO A NAME. The item page states no flag or effect for it: Celestial Fists'
// page carries the plain weapon block (`Skill: Hand to Hand Atk Delay: 26`, `DMG: 22`) under
// `Slot: HANDS`. So the rule is the data's: a row worn in HANDS, in no hand slot, that states a
// one-hand melee skill, DMG and delay. On the corpus of 2026-12-18 that is Celestial Fists alone
// (every other row with DMG and delay is worn in a hand, the Range slot or Ammo).
//
// THE ONE RULE, one place (RULES.md rule 21): each hand swings its own weapon when it holds one; an
// empty hand swings the Hands slot's weapon when one is worn there; the off hand is closed beside a
// two-hander whatever is in Hands. Every reader that turns worn hands into a number (the pets' round,
// the Gear tab's compare, the Best in slot sheet) asks `effectiveHands`.
//
// PURE, relative value imports (the shared/planner house rule) so the node test runner loads it.

import type { GearRow } from './gear'
import type { EquipSlot } from './types'
import { gearHandedness } from './weaponType'

/** What the rule reads of an item: where it is worn, its skill, its DMG and delay. */
export interface HandsItem {
  slots: readonly EquipSlot[]
  skill?: string
  stats: { readonly DMG?: number; readonly DELAY?: number }
}

/** Is this a weapon worn in the Hands slot (Celestial Fists)? The header says why it is read from the data. */
export function isHandsWeapon(row: HandsItem | undefined): boolean {
  if (row?.slots.includes('HANDS') !== true) return false
  if (row.slots.includes('PRIMARY') || row.slots.includes('SECONDARY')) return false
  return gearHandedness(row.skill) === '1h' && (row.stats.DMG ?? 0) > 0 && (row.stats.DELAY ?? 0) > 0
}

/** Where a hand's swing comes from: its own weapon, the Hands slot's weapon, nothing, or closed by a two-hander. */
export type HandSource = 'weapon' | 'hands' | 'none' | 'closed'

/** One hand's effective weapon: the row it swings (absent for 'none' and 'closed') and where it came from. */
export interface EffectiveHand<T> {
  row?: T
  from: HandSource
}

/** What is worn in the three slots the rule reads. */
export interface WornHands<T> {
  primary?: T
  secondary?: T
  hands?: T
}

/**
 * EACH HAND'S EFFECTIVE WEAPON. The main hand: its weapon, else the Hands slot's weapon, else none. The
 * off hand: closed beside a two-hander; else its weapon, else the Hands slot's weapon, else none. A
 * Hands weapon fills both hands when both are empty (the report: "the empty slot(s)").
 */
export function effectiveHands<T extends HandsItem>(worn: WornHands<T>): { primary: EffectiveHand<T>; secondary: EffectiveHand<T> } {
  const fists = isHandsWeapon(worn.hands) ? worn.hands : undefined
  const fill = (own: T | undefined): EffectiveHand<T> => (own !== undefined ? { row: own, from: 'weapon' } : fists !== undefined ? { row: fists, from: 'hands' } : { from: 'none' })
  const primary = fill(worn.primary)
  const closed = worn.primary !== undefined && gearHandedness(worn.primary.skill) === '2h'
  return { primary, secondary: closed ? { from: 'closed' } : fill(worn.secondary) }
}

/** The words beside a stat taken from the Hands slot's weapon, so the player sees why an empty hand has a ratio. */
export function handsWeaponLabel(name: string): string {
  return `${name} (Hands)`
}

/** What the key of a hand's swing of the Hands weapon ends with: never an item's own key. */
export const HAND_SWING_KEY = '#hand-swing'

/**
 * THE HANDS WEAPON AS A HAND SWINGS IT, for a scorer that reads a row in a hand (the Best in slot sheet's
 * cells, its worn compare): the weapon block alone (skill, DMG, delay), worn in either hand. Its stats, worn
 * effect, skill mods and flags stay with the item in Hands, so nothing is counted twice; its key is its own
 * (`HAND_SWING_KEY`), so no copy or Lore rule counts it as a second item; its name is the labelled one.
 */
export function handSwingRow(row: GearRow): GearRow {
  const { worn: _worn, skillMods: _mods, ...rest } = row
  const { DMG, DELAY } = row.stats
  return {
    ...rest,
    key: `${row.key}${HAND_SWING_KEY}`,
    name: handsWeaponLabel(row.name),
    slots: ['PRIMARY', 'SECONDARY'],
    flags: [],
    stats: { ...(DMG === undefined ? {} : { DMG }), ...(DELAY === undefined ? {} : { DELAY }) },
    effects: []
  }
}
