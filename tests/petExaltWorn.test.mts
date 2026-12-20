// Worn exaltations for the pet (src/shared/pets/petExaltWorn.ts): a worn exaltation gives its donor's worn
// EFFECT, a spell, so its worth is read off the spell's lines and weighed in the pet's own score.
// Donors and spell lines are the real ones (items.json and spells.json, 2026-12-03 scrape); Razing
// Sword of Skarlon's Serpent Sight sits in the owner's Fangol +10.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { CarryRow } from '../src/shared/carryAll'
import type { GearRow } from '../src/shared/planner/gear'
import { CLASS_ABBRS } from '../src/shared/classCombo'
import { ownedPetExaltations, petExaltItems } from '../src/shared/pets/petExalt'
import { placedOfItems, statsText, wornAdvice, wornExaltationRows, wornSpellNames, wornStats, wornValue, type WornContext } from '../src/shared/pets/petExaltWorn'
import type { PetCandidate, PetPick } from '../src/shared/pets/petPlan'
import { PET_CLEAVE_PER_SWING, petBaseHit, petFamily, petTierAt } from '../src/shared/pets/petFacts'

interface Eff {
  name: string
  kind: string
}
function row(name: string, slots: string[], classes: readonly string[], more: { effects?: Eff[]; stats?: Record<string, number> } = {}): GearRow {
  return { key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots, classes: [...classes], races: ['ALL'], flags: [], quest: false, playerCrafted: false, stats: more.stats ?? {}, effects: more.effects ?? [] } as unknown as GearRow
}

const SPELL_LINES: Record<string, string[]> = {
  'Serpent Sight': ['Infravision(1)'],
  'Rage of Tallon': ['Increase DEX by 40', 'Increase ATK by 30', 'Increase AC by 12'],
  'Aura of Battle': ['Increase Hitpoints by 2 per tick', 'Increase ATK by 10'],
  'Seething Fury': ['Increase Attack Speed by 40%', 'Increase AC by 9', 'Increase ATK by 40'],
  'Heritage of Mistmoore': ['Increase HP regen by 1', 'Increase MP regen by 1', 'Decrease Magic resist by 10', 'Decrease Fire resist by 15']
}

const FANGOL = row('Fangol', ['PRIMARY'], ['WAR'], { stats: { STR: 13, DEX: 20, STA: 20, DMG: 58, DELAY: 35 } })
const BELT_WINDS = row('Belt of the Four Winds', ['WAIST'], ['WAR'], { stats: { AC: 15, STR: 24, DEX: 16, HASTE: 51 } })
const SILVER_MASK = row('Silver Mask of the Slayer', ['FACE'], ['WAR', 'PAL', 'RNG', 'SHD', 'MNK', 'BRD', 'ROG'], { effects: [{ name: 'Aura of Battle', kind: 'worn' }] })
const RAZING = row('Razing Sword of Skarlon', ['PRIMARY'], ['WAR', 'PAL', 'SHD', 'BER'], { effects: [{ name: 'Serpent Sight', kind: 'worn' }] })
const TACTICS = row('Blade of Tactics', ['PRIMARY', 'SECONDARY'], ['WAR'], { effects: [{ name: 'Rage of Tallon', kind: 'worn' }] })
const TURTLE = row('Belt of the Great Turtle', ['WAIST'], ['WAR', 'PAL', 'RNG', 'SHD', 'BRD', 'ROG'], { effects: [{ name: 'Aura of Battle', kind: 'worn' }] })
const RAGEBRINGER = row('Ragebringer', ['PRIMARY', 'SECONDARY'], ['ROG'], { effects: [{ name: 'Seething Fury', kind: 'worn' }] })
const MISTMOORE = row('Mistmoore Heirloom Ring', ['FINGER'], CLASS_ABBRS, { effects: [{ name: 'Heritage of Mistmoore', kind: 'worn' }] })
const BY_KEY = new Map([FANGOL, BELT_WINDS, SILVER_MASK, RAZING, TACTICS, TURTLE, RAGEBRINGER, MISTMOORE].map((r) => [r.key, r]))

let line = 0
const at = (location: string, name: string, lane = 'bags'): CarryRow => ({ name, searchKey: name.toLowerCase(), location, count: 1, lane, line: ++line })
const C = {
  fangol10: at('General 12-Slot1', 'Fangol +10'),
  razingInFangol: at('General 12-Slot1-Slot9', 'Razing Sword of Skarlon (Exaltation)'),
  mask: at('General 12-Slot2', 'Silver Mask of the Slayer +5'),
  tactics: at('KeyRing / Augmentation', 'Blade of Tactics (Exaltation)', 'keyring'),
  turtle: at('KeyRing / Augmentation', 'Belt of the Great Turtle (Exaltation)', 'keyring'),
  ragebringer: at('KeyRing / Augmentation', 'Ragebringer (Exaltation)', 'keyring'),
  mistmoore: at('KeyRing / Augmentation', 'Mistmoore Heirloom Ring (Exaltation)', 'keyring'),
  razingLoose: at('KeyRing / Augmentation', 'Razing Sword of Skarlon (Exaltation)', 'keyring')
}
const CARRY = Object.values(C)
const EXALTATIONS = ownedPetExaltations(CARRY, BY_KEY)

const SHM = petFamily('shm')!
const TIER = petTierAt(SHM, 50)
const CTX = { baseHit: petBaseHit(TIER, 10), dw: (TIER.dw ?? 0) / 100, cleave: PET_CLEAVE_PER_SWING }
const RULE = { pairs: [SHM.pair], mine: ['WAR', 'MNK', 'SHM'] as never[] }

const fromCarry = (c: CarryRow, r: GearRow): PetCandidate => ({ id: `inv:${String(c.line)}`, label: c.name, row: r, where: c.location, onPet: false, worn: false, proc: null })
const onPet = (label: string, r: GearRow, i: number): PetCandidate => ({ id: `pet:${String(i)}`, label, row: r, where: 'On pet', onPet: true, worn: false, proc: null })
const pick = (cand: PetCandidate, slot: string): PetPick => ({ cand, slot } as PetPick)

const ITEMS = petExaltItems(
  [pick(fromCarry(C.fangol10, FANGOL), 'PRIMARY'), pick(onPet('Belt of the Four Winds +10', BELT_WINDS, 1), 'WAIST'), pick(fromCarry(C.mask, SILVER_MASK), 'FACE')],
  CARRY,
  EXALTATIONS
)
const wc = (mode: 'damage' | 'tank'): WornContext => ({ petLevel: 46, rule: RULE, dualWield: true, effectsOf: (n) => SPELL_LINES[n], mode, ctx: CTX, placed: placedOfItems(ITEMS) })

test('a worn effect read as stats: points, haste in percent, per tick and "HP regen" lines as regen', () => {
  assert.deepEqual(wornStats(SPELL_LINES['Rage of Tallon'], 46), { DEX: 40, ATTACK: 30, AC: 12 })
  assert.deepEqual(wornStats(SPELL_LINES['Aura of Battle'], 46), { ATTACK: 10, HP_REGEN: 2 })
  assert.deepEqual(wornStats(SPELL_LINES['Seething Fury'], 46), { HASTE: 40, AC: 9, ATTACK: 40 })
  assert.deepEqual(wornStats(SPELL_LINES['Heritage of Mistmoore'], 46), { SV_MAGIC: -10, SV_FIRE: -15, HP_REGEN: 1, MANA_REGEN: 1 })
  assert.deepEqual(wornStats(SPELL_LINES['Serpent Sight'], 46), {}, 'a sight effect gives no stat')
  assert.equal(statsText({ ATTACK: 10, HP_REGEN: 2 }), 'ATK +10, HP regen +2')
})

test("Fangol +10's Serpent Sight gives the pet nothing: Blade of Tactics (Rage of Tallon) goes in its Worn socket", () => {
  const [fangol] = wornAdvice(ITEMS, EXALTATIONS, wc('damage'))
  assert.equal(fangol.now.effect?.name, 'Serpent Sight')
  assert.equal(fangol.now.value?.damage, 0)
  assert.equal(fangol.best?.exaltation.name, 'Blade of Tactics')
  assert.ok((fangol.best?.value.damage ?? 0) > 0)
})

test('same-name worn effects do not stack: Aura of Battle goes in one pet item, not two', () => {
  const advice = wornAdvice(ITEMS, EXALTATIONS, wc('tank'))
  const auras = advice.filter((a) => a.best?.effect.name === 'Aura of Battle')
  assert.equal(auras.length, 1)
  assert.equal(advice.find((a) => a.item.cand.label === 'Belt of the Four Winds +10')?.now.sure, false, "the pet's belt: its socket is unknown")
})

test("the ranked list: what each owned worn exaltation adds to the pet, which pet slots it fits; sight effects are left off; Ragebringer (ROG) fits none", () => {
  const rows = wornExaltationRows(ITEMS, EXALTATIONS, wc('damage'))
  const names = rows.map((r) => r.exaltation.name)
  assert.ok(!names.includes('Razing Sword of Skarlon'), 'Serpent Sight adds nothing a pet counts')
  assert.equal(names[0], 'Blade of Tactics', 'DEX 40 and ATK 30 beat ATK 40 (its haste adds nothing beside the belt)')
  assert.deepEqual(rows.find((r) => r.exaltation.name === 'Ragebringer')?.fits, [])
  assert.deepEqual(rows.find((r) => r.exaltation.name === 'Blade of Tactics')?.fits, [1])
  assert.ok(!names.includes('Mistmoore Heirloom Ring'), 'Heritage of Mistmoore: mana regen adds no damage, and the resists it costs outweigh its HP regen in Tank')
  const ring = wornValue({ name: 'Heritage of Mistmoore', kind: 'worn' }, wc('damage'))!
  assert.equal(ring.damage, 0)
  assert.ok(ring.tank < 0)
})

test('haste does not stack: Seething Fury is worth its AC and ATK alone beside the 51% belt', () => {
  const lines = { ...SPELL_LINES, 'Fury without haste': ['Increase AC by 9', 'Increase ATK by 40'] }
  const ctx: WornContext = { ...wc('damage'), effectsOf: (n) => lines[n] }
  const fury = wornValue({ name: 'Seething Fury', kind: 'worn' }, ctx)!
  const noHaste = wornValue({ name: 'Fury without haste', kind: 'worn' }, ctx)!
  assert.equal(fury.stats.HASTE, 40)
  assert.ok(Math.abs(fury.damage - noHaste.damage) < 1e-9)
})

test('the spell names to look up: every owned worn exaltation and every pet item worn effect, once each', () => {
  assert.deepEqual(wornSpellNames(ITEMS, EXALTATIONS), ['Aura of Battle', 'Heritage of Mistmoore', 'Rage of Tallon', 'Seething Fury', 'Serpent Sight'])
})
