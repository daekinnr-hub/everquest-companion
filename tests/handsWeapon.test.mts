// A weapon worn in Hands swings in an empty hand (src/shared/planner/handsWeapon.ts; Malkil, 2026-12-18:
// "if a Primary or Secondary slot is left empty, the character will use the Skill, Damage, Delay, and
// Ratio from the Celestial Fists in the empty slot(s). This also applies to pets"): the shared rule, the
// real Celestial Fists row, and the pets' round.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import itemsJson from '../src/main/data/items.json'
import type { ItemDbFile } from '../src/main/itemsDb'
import { buildGearIndex } from '../src/main/planner/gearIndex'
import { effectiveHands, handsWeaponLabel, isHandsWeapon } from '../src/shared/planner/handsWeapon'
import type { GearRow } from '../src/shared/planner/gear'
import { damageValue, petHands, PET_WEIGHTS } from '../src/shared/pets/petScore'

const row = (name: string, slots: string[], stats: Record<string, number>, skill?: string): GearRow =>
  ({ key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots, classes: ['MNK'], races: ['ALL'], flags: [], quest: false, playerCrafted: false, stats, effects: [], skill }) as unknown as GearRow

const FISTS = row('Celestial Fists', ['HANDS'], { DMG: 22, DELAY: 26, STR: 20 }, 'Hand to Hand')
const SWORD = row('Sword', ['PRIMARY', 'SECONDARY'], { DMG: 10, DELAY: 20 }, '1H Slashing')
const AXE = row('Axe', ['PRIMARY'], { DMG: 30, DELAY: 40 }, '2H Slashing')
const SHIELD = row('Shield', ['SECONDARY'], { AC: 20 })
const GLOVES = row('Gloves', ['HANDS'], { AC: 5, STR: 10 })

test('the real Celestial Fists row is a Hands weapon, and the only one in the item data', () => {
  const rows = buildGearIndex(itemsJson as unknown as ItemDbFile).rows
  const fists = rows.find((r) => r.name === 'Celestial Fists' && r.slots.includes('HANDS'))
  assert.ok(fists, 'Celestial Fists is in the gear index')
  assert.equal(fists.skill, 'Hand to Hand')
  assert.equal(fists.stats.DMG, 22)
  assert.equal(fists.stats.DELAY, 26)
  assert.ok(isHandsWeapon(fists))
  assert.deepEqual(rows.filter((r) => isHandsWeapon(r)).map((r) => r.name), ['Celestial Fists'])
})

test('what is and is not a Hands weapon', () => {
  assert.ok(isHandsWeapon(FISTS))
  assert.ok(!isHandsWeapon(GLOVES), 'no DMG or delay')
  assert.ok(!isHandsWeapon(SWORD), 'worn in a hand already')
  assert.ok(!isHandsWeapon(row('Odd', ['HANDS'], { DMG: 5, DELAY: 20 })), 'no skill: not shown to be a melee weapon')
  assert.ok(!isHandsWeapon(row('Bow gloves', ['HANDS'], { DMG: 5, DELAY: 20 }, 'Archery')), 'not a one-hand melee skill')
  assert.ok(!isHandsWeapon(undefined))
})

test('an empty main hand swings the fists; the off hand keeps its weapon', () => {
  const h = effectiveHands({ secondary: SWORD, hands: FISTS })
  assert.deepEqual([h.primary.from, h.primary.row?.name], ['hands', 'Celestial Fists'])
  assert.deepEqual([h.secondary.from, h.secondary.row?.name], ['weapon', 'Sword'])
})

test('an empty off hand swings the fists beside a one-hander', () => {
  const h = effectiveHands({ primary: SWORD, hands: FISTS })
  assert.deepEqual([h.primary.from, h.primary.row?.name], ['weapon', 'Sword'])
  assert.deepEqual([h.secondary.from, h.secondary.row?.name], ['hands', 'Celestial Fists'])
})

test('both hands empty: the fists in both', () => {
  const h = effectiveHands({ hands: FISTS })
  assert.deepEqual([h.primary.from, h.secondary.from], ['hands', 'hands'])
  assert.equal(h.primary.row, FISTS)
  assert.equal(h.secondary.row, FISTS)
})

test('a weapon in a hand ignores the fists for that hand; a shield fills the off hand; a two-hander closes it', () => {
  const both = effectiveHands({ primary: SWORD, secondary: SWORD, hands: FISTS })
  assert.deepEqual([both.primary.from, both.secondary.from], ['weapon', 'weapon'])
  const shield = effectiveHands({ secondary: SHIELD, hands: FISTS })
  assert.deepEqual([shield.primary.from, shield.secondary.from, shield.secondary.row?.name], ['hands', 'weapon', 'Shield'])
  const two = effectiveHands({ primary: AXE, hands: FISTS })
  assert.deepEqual([two.primary.from, two.secondary.from], ['weapon', 'closed'])
  assert.equal(two.secondary.row, undefined)
})

test('plain gloves in Hands change nothing: an empty hand stays empty', () => {
  const h = effectiveHands({ primary: SWORD, hands: GLOVES })
  assert.deepEqual([h.primary.from, h.secondary.from], ['weapon', 'none'])
  assert.deepEqual([effectiveHands({}).primary.from, effectiveHands({}).secondary.from], ['none', 'none'])
})

test('the label names where the numbers came from', () => {
  assert.equal(handsWeaponLabel('Celestial Fists'), 'Celestial Fists (Hands)')
})

test("THE PET CASE: a pet's empty hands swing the fists it wears in Hands", () => {
  const c = { baseHit: 0, dw: 0.5, cleave: 0 }
  const ratio = 22 / 26
  // Alone in Hands: both hands empty, the main hand and the off hand swing the fists (STR adds its percent).
  const alone = damageValue([{ slot: 'HANDS', row: { ...FISTS, stats: { DMG: 22, DELAY: 26 } } }], c)
  assert.ok(Math.abs(alone - (ratio * PET_WEIGHTS.oneHand + 0.5 * ratio * PET_WEIGHTS.oneHand)) < 1e-9, String(alone))
  // Beside a sword in the main hand: the off hand swings the fists.
  const pair = damageValue([{ slot: 'PRIMARY', row: SWORD }, { slot: 'HANDS', row: { ...FISTS, stats: { DMG: 22, DELAY: 26 } } }], c)
  assert.ok(Math.abs(pair - (0.5 * PET_WEIGHTS.oneHand + 0.5 * ratio * PET_WEIGHTS.oneHand)) < 1e-9, String(pair))
  // Beside a two-hander: the fists swing nowhere.
  const two = damageValue([{ slot: 'PRIMARY', row: AXE }, { slot: 'HANDS', row: { ...FISTS, stats: { DMG: 22, DELAY: 26 } } }], c)
  assert.ok(Math.abs(two - (30 / 40) * PET_WEIGHTS.twoHand) < 1e-9, String(two))
  // Gloves with no weapon block: a bare pet's round, as before.
  assert.equal(damageValue([{ slot: 'HANDS', row: { ...GLOVES, stats: { AC: 5 } } }], c), 0)
  assert.deepEqual([petHands([{ slot: 'HANDS', row: FISTS }]).primary.from, petHands([{ slot: 'HANDS', row: FISTS }]).secondary.from], ['hands', 'hands'])
})
