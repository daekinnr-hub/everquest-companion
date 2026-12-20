// The Pets tab's scoring and plan (src/shared/pets/): pet-specific weights, the class rule the
// owner's test verified, slot counts, pet level. Rows are hand-built from the owner's real items
// at their +N (the mockup's extraction, 2026-12-04).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { GearRow } from '../src/shared/planner/gear'
import { damageValue, itemValue, PET_WEIGHTS, tankValue } from '../src/shared/pets/petScore'
import { currentPicks, petPlan, petUse, placeText, unusedText, petNotes, procLine, filterPetTable, petTableRows, petTableView, petTableWears, type PetCandidate, type PetWornRow } from '../src/shared/pets/petPlan'
import { ownedProcExaltations, procOfCopy, procSwapsFor, socketedProcExaltations } from '../src/shared/pets/petProcs'
import { procWorthOf } from '../src/shared/pets/petProcWorth'
import { PROC_SPELLS, SCALE_46 } from './petProcSpells.mts'
import { PET_BACKSTAB_PER_SWING, PET_CLEAVE_FROM, PET_CLEAVE_PER_SWING, measuredDualWield, petBackstab, petBaseHit, petCleave, petDualWield, petFamily, petLevelOf, petSlotCount, petTierAt, petRankOf } from '../src/shared/pets/petFacts'
import { petCheckStale, PET_CHECK_STALE_MS, petSetup } from '../src/shared/pets/petSetup'
import { exaltationsByPlace, procSwaps, takeOuts } from '../src/shared/pets/petPlanView'
import { petWishRows } from '../src/shared/pets/petWish'
import type { CarryRow } from '../src/shared/carryAll'

function row(name: string, slots: string[], classes: string[], stats: Record<string, number>): GearRow {
  return { key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots, classes, races: ['ALL'], flags: [], quest: false, playerCrafted: false, stats, effects: [] } as unknown as GearRow
}
const withExtra = (r: GearRow, extra: Partial<GearRow>): GearRow => ({ ...r, ...extra })
const cand = (r: GearRow, where = 'Bank 1, slot 1', worn = false): PetCandidate => ({ id: `${r.name}|${where}`, label: r.name, row: r, where, onPet: false, worn, proc: null })

// Real items (stats at the copy's +N, the mockup's cands.json).
const RUBICITE_BP = row('Rubicite Breastplate', ['CHEST'], ['WAR', 'CLR', 'PAL', 'RNG', 'SHD', 'BRD', 'ROG', 'SHM'], { AC: 34 })
const RED_DRAGONSCALE = row('Red Dragonscale Armor', ['CHEST'], ['WAR', 'PAL', 'RNG', 'SHD', 'BRD', 'ROG'], { AC: 33, STR: 32 })
const FANGOL = withExtra(row('Fangol', ['PRIMARY'], ['WAR'], { STR: 13, DEX: 20, STA: 20, DMG: 58, DELAY: 35 }), {
  skill: '2H Slashing',
  effects: [{ name: "Fangol's Breath", kind: 'combat', reqLevel: 50 }] as GearRow['effects']
})
const DAGAS = withExtra(row('Dagas', ['PRIMARY', 'SECONDARY'], ['WAR'], { AC: 32, HP: 160, STR: 9, AGI: 8, DMG: 17, DELAY: 21 }), { skill: '1H Slashing' })
const BELT = row('Belt of the Four Winds', ['WAIST'], ['WAR'], { AC: 15, STR: 24, DEX: 16, HASTE: 51 })
const MONSOON = withExtra(row('Monsoon, Sword of the Swiftwind', ['PRIMARY'], ['WAR'], { STR: 20, HASTE: 46, DMG: 40, DELAY: 30 }), { skill: '2H Slashing' })
const SODE = row('Sode of Empowerment', ['SHOULDERS'], ['MNK'], { AC: 16, STR: 13, STA: 13, AGI: 13, DEX: 13 })
const CHA_RING = row('Charm Ring', ['FINGER'], ['WAR'], { CHA: 30 })
const MANA_EAR = row('Mana Earring', ['EAR'], ['WAR'], { INT: 10, WIS: 10, MP: 50 })
// Talisman of Kejaar Kerrath +10 as items.json scales it: three regens and a void save, no melee stat.
const TALISMAN = row('Talisman of Kejaar Kerrath', ['NECK'], ['ALL'], { HP_REGEN: 12, MANA_REGEN: 12, END_REGEN: 12, SV_VOID: 10 })

const SHM = petFamily('shm')!
const tier = petTierAt(SHM, 50)
const ctx = { baseHit: petBaseHit(tier, 10), dw: (tier.dw ?? 0) / 100, cleave: PET_CLEAVE_PER_SWING }
const rule = { pairs: [SHM.pair], mine: ['WAR', 'MNK', 'SHM'] as never[] }

test('RUBICITE NEVER WINS DAMAGE: pure armor adds no pet damage, so it scores 0 and is never picked for it', () => {
  assert.equal(itemValue(RUBICITE_BP, 'damage', ctx), 0)
  assert.ok(itemValue(RED_DRAGONSCALE, 'damage', ctx) > 0, 'STR adds a little damage')
  const pool = [RUBICITE_BP, RED_DRAGONSCALE, FANGOL, BELT, DAGAS].map((r) => cand(r))
  const picks = petPlan({ pool, slots: 5, mode: 'damage', ctx })
  const chest = picks.find((p) => p.slot === 'CHEST')
  assert.equal(chest?.cand.row.name, 'Red Dragonscale Armor', 'the chest that adds damage, not the bigger AC')
  assert.ok(!picks.some((p) => p.cand.row.name === 'Rubicite Breastplate'))
})

test('Damage gives the weapon first; with few slots pure armor never takes a damage slot', () => {
  const pool = [RUBICITE_BP, FANGOL, BELT].map((r) => cand(r))
  const picks = petPlan({ pool, slots: 2, mode: 'damage', ctx })
  assert.deepEqual(picks.map((p) => p.cand.row.name), ['Fangol', 'Belt of the Four Winds'])
})

test('a spare slot in Damage stays as it is: pure armor is never added for damage', () => {
  const pool = [RUBICITE_BP, FANGOL].map((r) => cand(r))
  const picks = petPlan({ pool, slots: 4, mode: 'damage', ctx })
  assert.deepEqual(picks.map((p) => p.cand.row.name), ['Fangol'])
})

test('weapon damage is ratio x 28 one-hand, x 42.5 two-hand; delay comes from the pet, not the weapon', () => {
  const two = damageValue([{ slot: 'PRIMARY', row: withExtra(row('2h', ['PRIMARY'], ['WAR'], { DMG: 20, DELAY: 20 }), { skill: '2H Blunt' }) }], { baseHit: 40, dw: 0, cleave: 0 })
  assert.equal(two, PET_WEIGHTS.twoHand)
  const one = damageValue([{ slot: 'PRIMARY', row: withExtra(row('1h', ['PRIMARY'], ['WAR'], { DMG: 20, DELAY: 20 }), { skill: '1H Blunt' }) }], { baseHit: 40, dw: 0, cleave: 0 })
  assert.equal(one, PET_WEIGHTS.oneHand)
})

test('THE OFF HAND IS A FULL HIT: fist + ratio x 28, dual wield times a main-hand swing; no off hand beside a two-hander or an empty one', () => {
  const oneH = (n: string): GearRow => withExtra(row(n, ['PRIMARY', 'SECONDARY'], ['WAR'], { DMG: 20, DELAY: 20 }), { skill: 'Hand to Hand' })
  const c = { baseHit: 40, dw: 0.5, cleave: 0 }
  const pair = damageValue([{ slot: 'PRIMARY', row: oneH('a') }, { slot: 'SECONDARY', row: oneH('b') }], c)
  assert.equal(pair, PET_WEIGHTS.oneHand + 0.5 * (40 + PET_WEIGHTS.oneHand), 'the off hand carries the fist part too (owner, 2026-12-05: two Wu fists)')
  assert.equal(damageValue([{ slot: 'PRIMARY', row: oneH('a') }], c), PET_WEIGHTS.oneHand, 'one weapon: no off-hand swing')
  assert.equal(damageValue([{ slot: 'SECONDARY', row: oneH('b') }], c), 0, 'an off hand alone does not swing')
  assert.equal(damageValue([{ slot: 'PRIMARY', row: oneH('a') }, { slot: 'SECONDARY', row: oneH('b') }], { ...c, dw: 0 }), PET_WEIGHTS.oneHand, 'a pet that does not dual wield yet')
})

// The owner's log, 2026-12-05 (MEASURED.md "Pet melee"): every pet cleaves about once every 4 rounds
// with its main-hand weapon, 0.25 cleave swings at the target per main-hand swing, a cleave hit the size
// of a main-hand hit; the off hand never joins. Owner, on counting it: "if we know true numbers sure".
test('CLEAVE: the main hand counts 1 + cleave times, the off hand once; the bare pet cleaves too, so an item that adds nothing still scores 0', () => {
  const oneH = (n: string): GearRow => withExtra(row(n, ['PRIMARY', 'SECONDARY'], ['WAR'], { DMG: 20, DELAY: 20 }), { skill: 'Hand to Hand' })
  const c = { baseHit: 40, dw: 0.5, cleave: 0.25 }
  const two = withExtra(row('2h', ['PRIMARY'], ['WAR'], { DMG: 20, DELAY: 20 }), { skill: '2H Slashing' })
  assert.equal(damageValue([{ slot: 'PRIMARY', row: two }], c), 1.25 * PET_WEIGHTS.twoHand, 'a two-hander: its ratio part rides on every cleave')
  const pair = damageValue([{ slot: 'PRIMARY', row: oneH('a') }, { slot: 'SECONDARY', row: oneH('b') }], c)
  assert.equal(pair, 1.25 * PET_WEIGHTS.oneHand + 0.5 * (40 + PET_WEIGHTS.oneHand), 'the off-hand hits are not cleaved')
  assert.equal(itemValue(RUBICITE_BP, 'damage', ctx), 0)
  assert.equal(itemValue(TALISMAN, 'damage', ctx), 0)
  const belt = damageValue([{ slot: 'WAIST', row: BELT }], c)
  assert.ok(Math.abs(belt - 40 * 1.25 * ((1 + (24 * 0.1 + 16 * 0.05) / 100) * 1.51 - 1)) < 1e-9, 'haste and STR multiply the cleave too (it comes every few rounds, so haste speeds it)')
})

test("CLEAVE is every pet's from the Warrior's level 5; a pet below it does not cleave", () => {
  assert.equal(PET_CLEAVE_FROM, 5)
  assert.equal(petCleave(4), 0)
  assert.equal(petCleave(5), PET_CLEAVE_PER_SWING)
  assert.equal(petCleave(46), 0.25)
  assert.equal(petSetup(['shm'], ['WAR', 'MNK', 'SHM'] as never[], 50, () => 10).ctx.cleave, 0.25, 'Frenzied Spirit X at 50: pet 46')
  assert.equal(petSetup(['nec'], ['NEC'] as never[], 1, () => undefined).ctx.cleave, 0, 'Cavorting Bones: pet level 1')
  assert.equal(petSetup([], ['WAR'] as never[], 50, () => undefined).ctx.cleave, PET_CLEAVE_PER_SWING, 'no pet picked: a Warrior, so it cleaves')
})

test('CLEAVE BY PET KIND, MEASURED (owner, 2026-12-06: "use the correct value that we know")', () => {
  const kind = (id: string): number => petCleave(46, petFamily(id))
  assert.equal(kind('shm'), 0.25, "the owner's shaman spirits, 78,252 main-hand swings")
  for (const id of ['magAir', 'magEarth', 'magWater', 'magFire', 'magMonster']) assert.equal(kind(id), 0.21, `${id}: Malkil's elementals, 274,411`)
  assert.equal(kind('bst'), 0.2, 'warders, 31,012')
  assert.equal(kind('nec'), 0.2, 'undead, 9,994')
  assert.equal(kind('shd'), 0.2, 'the same undead pets')
  assert.equal(kind('enc'), 0.35, 'animations, 8,086')
  assert.equal(petCleave(4, petFamily('enc')), 0, 'below level 5 no kind cleaves')
  assert.equal(petSetup(['magAir'], ['MAG'] as never[], 50, () => 10).ctx.cleave, 0.21)
  assert.ok(Math.abs(petSetup(['shm', 'magAir'] as never[], ['MAG', 'SHM'] as never[], 50, () => 10).ctx.cleave - 0.23) < 1e-9, 'two pets: their average')
})

test('MEASURED OFF-HAND SWINGS: the guide by default, the log only when ticked and only for a measured spell and rank', () => {
  const air = petFamily('magAir')!
  const gc = air.tiers.find((t) => t.spell === 'Greater Conjuration: Air')!
  assert.equal(petDualWield(air, gc, 50, { rank: 10 }), 0.69, 'default: the guide')
  assert.equal(petDualWield(air, gc, 50, { rank: 10, measured: true }), 0.887, 'ticked: Malkil, 10,567 swings')
  assert.equal(petDualWield(air, gc, 45, { rank: 4, measured: true }), 0.69, 'a rank no log measured keeps the guide')
  assert.equal(petDualWield(air, air.tiers[0], 3, { measured: true }), 0, 'below its dual wield level: none, measured or not')
  assert.equal(measuredDualWield(air, gc, 10)?.swings, 10567)
  const shm = (on: boolean): number => petSetup(['shm'], ['WAR', 'MNK', 'SHM'] as never[], 50, { rankOf: () => 10, measuredDw: on }).ctx.dw
  assert.equal(shm(false), 0.55)
  assert.equal(shm(true), 0.57, "the owner's Frenzied Spirit X with two Wu fists")
})

test("CLEAVE NARROWS THE WU PAIR'S LEAD: two Wu's Fist of Mastery +10 still beat Fangol +10 for Frenzied Spirit X, by about 5%, not 13%", () => {
  const FIST = withExtra(row("Wu's Fist of Mastery", ['PRIMARY', 'SECONDARY'], ['MNK'], { DMG: 32, DELAY: 22 }), { skill: 'Hand to Hand' })
  const round = (set: { slot: 'PRIMARY' | 'SECONDARY'; row: GearRow }[], cleave: number): number => damageValue(set, { ...ctx, cleave }) + ctx.baseHit * (1 + cleave)
  const pair = [{ slot: 'PRIMARY' as const, row: FIST }, { slot: 'SECONDARY' as const, row: FIST }]
  const fangol = [{ slot: 'PRIMARY' as const, row: FANGOL }]
  const strip = (r: GearRow): GearRow => ({ ...r, stats: { DMG: r.stats.DMG, DELAY: r.stats.DELAY } })
  const bare = (set: { slot: 'PRIMARY' | 'SECONDARY'; row: GearRow }[]) => set.map((p) => ({ ...p, row: strip(p.row) }))
  const without = round(bare(pair), 0) / round(bare(fangol), 0)
  const withCleave = round(bare(pair), 0.25) / round(bare(fangol), 0.25)
  assert.ok(without > 1.12 && without < 1.14, `no cleave: ${String(without)}`)
  assert.ok(withCleave > 1.04 && withCleave < 1.06, `with cleave: ${String(withCleave)}`)
})

test('BOTH HANDS AT ONCE: the plan trades a two-hander for a better one-hand pair even when one fist alone scores less', () => {
  const FIST = withExtra(row("Wu's Fist of Mastery", ['PRIMARY', 'SECONDARY'], ['MNK'], { DMG: 32, DELAY: 22 }), { skill: 'Hand to Hand' })
  assert.ok(itemValue(FIST, 'damage', ctx) < itemValue(FANGOL, 'damage', ctx), 'one fist alone is worth less than Fangol')
  const pool = [cand(FANGOL, 'On pet: Primary'), cand(BELT, 'On pet: Waist'), cand(FIST, 'Worn: Primary', true), cand(FIST, 'Worn: Secondary', true)]
  const current = [{ cand: pool[0], slot: 'PRIMARY' as const }, { cand: pool[1], slot: 'WAIST' as const }]
  const picks = petPlan({ pool, slots: 3, mode: 'damage', ctx, current })
  assert.deepEqual(picks.map((p) => `${p.slot} ${p.cand.row.name}`), ["PRIMARY Wu's Fist of Mastery", "SECONDARY Wu's Fist of Mastery", 'WAIST Belt of the Four Winds'])
  const two = petPlan({ pool, slots: 2, mode: 'damage', ctx, current })
  assert.deepEqual(two.map((p) => p.cand.row.name), ['Fangol', 'Belt of the Four Winds'], 'with two slots the belt and Fangol beat two fists')
})

test("PETS DO NOT SHOOT (Malkil, 2026-12-08: Bow of the Underfoot +10 recommended for Range): nothing goes in Range or Ammo, and the slot goes to the next-best item", () => {
  const BOW = withExtra(row('Bow of the Underfoot', ['RANGE'], ['WAR'], { AC: 20, HP: 80, STR: 30, DEX: 25, ATTACK: 20, DMG: 30, DELAY: 40 }), { skill: 'Archery' })
  const ARROWS = withExtra(row('Fine Arrows', ['AMMO'], ['WAR'], { STR: 30, AC: 20, DMG: 10 }), { skill: 'Archery' })
  assert.ok(itemValue(BOW, 'damage', ctx) > itemValue(RED_DRAGONSCALE, 'damage', ctx), "the bow's stats alone outscore the chest")
  const pool = [FANGOL, BELT, BOW, ARROWS, RED_DRAGONSCALE, RUBICITE_BP].map((r) => cand(r))
  const damage = petPlan({ pool, slots: 3, mode: 'damage', ctx })
  assert.deepEqual(damage.map((p) => p.cand.row.name), ['Fangol', 'Belt of the Four Winds', 'Red Dragonscale Armor'], 'the chest takes the slot the bow held')
  const tank = petPlan({ pool, slots: 3, mode: 'tank', ctx })
  assert.ok(!tank.some((p) => p.slot === 'RANGE' || p.slot === 'AMMO'), 'Tank never fills Range or Ammo either')
  assert.ok(tank.some((p) => p.cand.row.name === 'Rubicite Breastplate'))
  // A bow the pet holds now is not kept: it is a Take out.
  const onPet: PetCandidate = { ...cand(BOW, 'On pet: Range'), id: 'pet:0', onPet: true }
  const worn: PetWornRow[] = [{ slotWord: 'Range', slot: 'RANGE', label: 'Bow of the Underfoot', candidate: onPet }]
  const current = currentPicks(worn, rule, 3)
  assert.deepEqual(current, [])
  const picks = petPlan({ pool: [onPet, cand(BELT)], slots: 3, mode: 'damage', ctx, current })
  assert.deepEqual(takeOuts(picks, worn).map((w) => w.label), ['Bow of the Underfoot'])
  // The storage table and the wishlist leave out what fits only Range or Ammo.
  const rows = petTableRows([cand(BOW), cand(ARROWS), cand(BELT)], rule, ctx)
  assert.deepEqual(filterPetTable(rows, 'ALL', '', true).map((r) => r.cand.row.name), ['Belt of the Four Winds'])
  assert.deepEqual(filterPetTable(rows, 'RANGE', '', true), [])
  const wish = petWishRows({ index: [BOW, ARROWS, RED_DRAGONSCALE], owned: [], rule, ctx, mode: 'damage', hidden: () => false })
  assert.deepEqual(wish.map((w) => w.row.name), ['Red Dragonscale Armor'])
})

test('a Secondary-only weapon scores nothing alone but still joins a one-hand main hand', () => {
  const MAIN = withExtra(row('Main Blade', ['PRIMARY'], ['WAR'], { DMG: 30, DELAY: 20 }), { skill: '1H Slashing' })
  const OFF = withExtra(row('Off Dirk', ['SECONDARY'], ['WAR'], { DMG: 20, DELAY: 20 }), { skill: 'Piercing' })
  assert.equal(itemValue(OFF, 'damage', ctx), 0)
  const picks = petPlan({ pool: [cand(MAIN), cand(OFF)], slots: 4, mode: 'damage', ctx })
  assert.deepEqual(picks.map((p) => `${p.slot} ${p.cand.row.name}`), ['PRIMARY Main Blade', 'SECONDARY Off Dirk'])
})

test('Lore Equipped: the pet wears one copy, so two copies never fill both hands', () => {
  const LORE = withExtra(row('Lore Blade', ['PRIMARY', 'SECONDARY'], ['WAR'], { DMG: 30, DELAY: 20 }), { skill: '1H Slashing', flags: ['Lore Equipped'] })
  const pool = [cand(LORE, 'Bank 1, slot 1'), cand(LORE, 'Bank 1, slot 2'), cand(DAGAS)]
  const picks = petPlan({ pool, slots: 5, mode: 'damage', ctx })
  assert.equal(picks.filter((p) => p.cand.row.name === 'Lore Blade').length, 1)
  assert.deepEqual(picks.map((p) => p.slot).sort(), ['PRIMARY', 'SECONDARY'])
})

test('LORE LIMITS WHAT IS EQUIPPED, per wearer: a copy you wear or hold never keeps the pet from its own (owner, 2026-12-18)', () => {
  // "a player can have 1000 copies of a lore item, they just can't equip more than 1 on their character, and
  // separately only 1 on the pet. 2 equipped total between the pet and player".
  // The pet's own copy and yours: the pet keeps one, and the copy on you is not counted against it.
  const FISTS = withExtra(row('Lore Fists', ['HANDS'], ['MNK', 'WAR'], { DMG: 20, DELAY: 20 }), { skill: 'Hand to Hand', flags: ['Lore Equipped'] })
  const onPet: PetCandidate = { ...cand(FISTS, 'On your pet'), onPet: true }
  const yours = cand(FISTS, 'Worn: Hands', true)
  const picks = petPlan({ pool: [onPet, yours], slots: 4, mode: 'damage', ctx })
  assert.equal(picks.filter((p) => p.cand.row.name === 'Lore Fists').length, 1, 'one copy on the pet')
  // Yours alone: the pet may take it too; nothing refuses a Lore item because you hold one.
  assert.equal(petPlan({ pool: [yours], slots: 4, mode: 'damage', ctx }).filter((p) => p.cand.row.name === 'Lore Fists').length, 1)
  // You wear one and hold more in the bank: the pet takes one (its own limit), any of them; holding is no limit.
  const banked = [cand(FISTS, 'Bank 1, slot 1'), cand(FISTS, 'Bank 1, slot 2')]
  const fromBank = petPlan({ pool: [yours, ...banked], slots: 4, mode: 'damage', ctx }).filter((p) => p.cand.row.name === 'Lore Fists')
  assert.equal(fromBank.length, 1, 'one on the pet, the rest stay yours')
})

test('haste does not add up: the highest worn haste counts', () => {
  const a = damageValue([{ slot: 'WAIST', row: BELT }], ctx)
  const both = damageValue([{ slot: 'WAIST', row: BELT }, { slot: 'PRIMARY', row: MONSOON }], ctx)
  const monsoonAlone = damageValue([{ slot: 'PRIMARY', row: MONSOON }], ctx)
  assert.ok(both < a + monsoonAlone, 'the second haste item adds only its weapon and STR')
})

test('CHA counts for nothing; INT, WIS, mana and mana regen add no damage, even for a pet that casts (Frenzied Spirit)', () => {
  assert.ok(SHM.casts, 'the shaman spirit casts')
  assert.equal(itemValue(CHA_RING, 'damage', ctx), 0)
  assert.equal(itemValue(CHA_RING, 'tank', ctx), 0)
  assert.equal(itemValue(MANA_EAR, 'damage', ctx), 0)
  assert.equal(itemValue(MANA_EAR, 'tank', ctx), 0)
  assert.ok(!('casterPct' in PET_WEIGHTS), 'no mana weight left anywhere')
})

test("TALISMAN OF KEJAAR KERRATH (owner, 2026-12-05: 6% pet damage from mana regen, \"nah that's silly\"): 0 damage, its HP regen counts for Tank", () => {
  assert.equal(itemValue(TALISMAN, 'damage', ctx), 0)
  const set = [{ slot: 'PRIMARY' as const, row: FANGOL }, { slot: 'WAIST' as const, row: BELT }]
  assert.equal(damageValue([...set, { slot: 'NECK', row: TALISMAN }], ctx), damageValue(set, ctx), 'it adds nothing to a set either')
  assert.equal(itemValue(TALISMAN, 'tank', ctx), 12 * PET_WEIGHTS.tank.HP_REGEN!)
  const picks = petPlan({ pool: [FANGOL, BELT, TALISMAN].map((r) => cand(r)), slots: 5, mode: 'damage', ctx })
  assert.deepEqual(picks.map((p) => p.cand.row.name), ['Fangol', 'Belt of the Four Winds'], 'a spare slot stays empty rather than take the talisman for damage')
})

test('tank counts AC, HP, STA, AGI and resists', () => {
  assert.equal(tankValue([{ slot: 'CHEST', row: RUBICITE_BP }]), 34 * PET_WEIGHTS.tank.AC!)
  const picks = petPlan({ pool: [RUBICITE_BP, RED_DRAGONSCALE].map((r) => cand(r)), slots: 1, mode: 'tank', ctx })
  assert.equal(picks[0].cand.row.name, 'Rubicite Breastplate')
})

test('THE CLASS RULE (owner test 2026-12-04): the pet pair OR your current classes; else unused', () => {
  assert.equal(petUse(FANGOL, rule), 'pet', 'WAR is the pet pair')
  assert.equal(petUse(SODE, rule), 'you', 'MNK only, used through the MNK loadout')
  assert.equal(petUse(SODE, { pairs: [SHM.pair], mine: ['WAR', 'SHM'] as never[] }), null, 'no MNK: red and unused')
  assert.equal(unusedText(SODE), 'not used: needs MNK in your loadout')
  const notes = petNotes(cand(SODE), null)
  assert.equal(notes[0].kind, 'unused')
})

test('several pets: an item must suit every one of them', () => {
  const twoPets = { pairs: [['WAR', 'BST'], ['WAR', 'ROG']] as never[], mine: ['MAG', 'BST'] as never[] }
  const rogueOnly = row('Rogue Mask', ['FACE'], ['ROG'], { AC: 5 })
  assert.equal(petUse(rogueOnly, twoPets), null, 'the warder cannot wear it and neither can you')
  assert.equal(petUse(FANGOL, twoPets), 'pet')
})

const EARTHEN = withExtra(row('Earthen Blade', ['PRIMARY'], ['WAR'], { DMG: 10, DELAY: 30 }), { skill: '1H Slashing', effects: [{ name: 'Haste', kind: 'combat', reqLevel: 25 }] as GearRow['effects'] })
const BY_KEY = new Map([FANGOL, EARTHEN].map((r) => [r.key, r]))
const WORTH = procWorthOf((n) => PROC_SPELLS[n], SCALE_46)

test("THE PROC IS PER COPY: a socketed exaltation (the dump's -Slot10 row) is the live proc; else the base proc, worded as such", () => {
  const carry = [
    { name: 'Fangol +10', searchKey: '', location: 'General 11-Slot22', count: 1, lane: 'bags', line: 1 },
    { name: 'Earthen Blade (Exaltation)', searchKey: '', location: 'General 11-Slot22-Slot10', count: 1, lane: 'bags', line: 2 },
    { name: 'Fangol (Exaltation)', searchKey: '', location: 'KeyRing / Augmentation', count: 1, lane: 'keyring', line: 3 }
  ]
  const exaltations = socketedProcExaltations(carry, BY_KEY)
  assert.equal(exaltations.get(1), 'Earthen Blade', 'keyed by the host row: the dump writes some locations twice')
  const live = procOfCopy(FANGOL, exaltations.get(1), BY_KEY)
  assert.deepEqual(live, { exaltation: 'Earthen Blade', effect: 'Haste', reqLevel: 25, socketed: true })
  assert.equal(procLine(live, 46)?.text, 'Proc: Haste (Earthen Blade) needs 25')
  const base = procOfCopy(FANGOL, undefined, BY_KEY)
  assert.deepEqual(procLine(base, 46), { text: "Proc: Fangol's Breath (base) needs 50, pet 46; a swapped proc may differ", tooHigh: true })
  // The item itself stays neutral: no note on it, and its score never counts the proc.
  assert.deepEqual(petNotes(cand(FANGOL), 'pet'), [])
  const owned = ownedProcExaltations(carry, BY_KEY)
  assert.deepEqual(procSwapsFor(owned, 46, WORTH).map((g) => g.name), ['Earthen Blade'], "Fangol's Breath needs 50: not offered for a 46 pet")
  assert.equal(placeText(carry[1]), 'Bag 11, slot 22, proc socket')
  assert.equal(placeText(carry[2]), 'Exaltations storage')
})

test('IN USE ONLY WHEN SOCKETED IN AN ITEM: a loose exaltation in a bank bag slot is free (Bank1-Slot8 is bag contents, not a socket)', () => {
  // The owner's dump shape (Drywrought, 2026-12-04): a bag row, then a loose exaltation in its slot 8; an
  // item in a bag with an exaltation nested under it; a worn weapon with its Proc exaltation.
  const BAG = row('Large Bag', [], ['WAR'], {})
  const keyed = new Map([FANGOL, EARTHEN, BAG].map((r) => [r.key, r]))
  const carry = [
    { name: 'Large Bag', searchKey: '', location: 'Bank1', count: 1, lane: 'bank', line: 1 },
    { name: 'Earthen Blade (Exaltation)', searchKey: '', location: 'Bank1-Slot8', count: 1, lane: 'bank', line: 2 },
    { name: 'Fangol +10', searchKey: '', location: 'General 12-Slot1', count: 1, lane: 'bags', line: 3 },
    { name: 'Earthen Blade (Exaltation)', searchKey: '', location: 'General 12-Slot1-Slot10', count: 1, lane: 'bags', line: 4 },
    { name: 'Fangol +8', searchKey: '', location: 'Primary', count: 1, lane: 'worn', line: 5 },
    { name: 'Earthen Blade (Exaltation)', searchKey: '', location: 'Primary-Slot10', count: 1, lane: 'worn', line: 6 }
  ]
  const owned = ownedProcExaltations(carry, keyed)
  assert.deepEqual(owned.map((g) => [g.location, g.inUse]), [['Bank1-Slot8', false], ['General 12-Slot1-Slot10', true], ['Primary-Slot10', true]])
  assert.equal(procSwapsFor(owned, 46, WORTH)[0].location, 'Bank1-Slot8', 'the free copy is offered first')
  assert.deepEqual([...socketedProcExaltations(carry, keyed)], [[3, 'Earthen Blade'], [5, 'Earthen Blade']], 'the bag holds no proc')
})

test('BEST GEAR`S SWAP LIST RANKS BY WHAT THE PROC DOES: Haste (25) above Dismiss Summoned (30), Boil Blood above both', () => {
  const DISMISS = withExtra(row('Wand of Dismissal', ['PRIMARY'], ['WAR'], {}), { effects: [{ name: 'Dismiss Summoned', kind: 'combat', reqLevel: 30 }] as GearRow['effects'] })
  const BLOOD = withExtra(row('Blood Fire', ['PRIMARY'], ['WAR'], {}), { effects: [{ name: 'Boil Blood', kind: 'combat', reqLevel: 46 }] as GearRow['effects'] })
  const keyed = new Map([EARTHEN, DISMISS, BLOOD].map((r) => [r.key, r]))
  const carry = ['Wand of Dismissal', 'Earthen Blade', 'Blood Fire'].map((n, i) => ({ name: `${n} (Exaltation)`, searchKey: '', location: 'KeyRing / Augmentation', count: 1, lane: 'keyring', line: i + 1 }))
  assert.deepEqual(procSwapsFor(ownedProcExaltations(carry, keyed), 46, WORTH).map((g) => g.effect), ['Boil Blood', 'Haste', 'Dismiss Summoned'])
})

test("BEST GEAR'S SWAP LIST: two copies of one exaltation in one place are one line x2 (owner's errors.log 2026-12-05: two Earthshaker in Exaltations storage, one React key twice); one weapon in both hands is a swap per hand", () => {
  const ring = (n: string, line: number): CarryRow => ({ name: `${n} (Exaltation)`, searchKey: '', location: 'KeyRing / Augmentation', count: 1, lane: 'keyring', line })
  const carry = [ring('Earthen Blade', 1), ring('Earthen Blade', 2), { ...ring('Earthen Blade', 3), location: 'Bank1-Slot8', lane: 'bank' }]
  const owned = ownedProcExaltations(carry, BY_KEY)
  assert.equal(owned.length, 3)
  const grouped = exaltationsByPlace(procSwapsFor(owned, 46, WORTH))
  assert.deepEqual(grouped.map((g) => [g.location, g.copies]).sort(), [['Bank1-Slot8', 1], ['KeyRing / Augmentation', 2]])
  const keys = grouped.map((g) => `${g.name}:${g.location}`)
  assert.equal(new Set(keys).size, keys.length, "PetsPlan's key is unique per line")
  const fangol = { ...cand(FANGOL), proc: procOfCopy(FANGOL, undefined, BY_KEY) }
  const swaps = procSwaps([{ cand: fangol, slot: 'PRIMARY' }, { cand: { ...fangol, id: 'second' }, slot: 'SECONDARY' }], owned, 46, WORTH)
  assert.deepEqual(swaps.map((s) => [s.slot, s.weapon, s.exaltations.map((g) => g.copies)]), [['PRIMARY', 'Fangol', [2, 1]], ['SECONDARY', 'Fangol', [2, 1]]])
})

test('slots: 4 plus MAG 3, BST 3, NEC 2, ENC/DRU/SHM 1, SHD none, at most 12', () => {
  assert.equal(petSlotCount(['WAR', 'MNK', 'SHM'] as never[]), 5)
  assert.equal(petSlotCount(['MAG', 'BST', 'NEC'] as never[]), 12)
  assert.equal(petSlotCount(['SHD'] as never[]), 4)
})

test("pet level: the spell's pet level plus one per rank, never above the player's current level (owner, 2026-12-06)", () => {
  // "my pet goes from 36 -> 46, but Malkil's stops at 50"
  assert.equal(tier.spell, 'Frenzied Spirit')
  assert.equal(petLevelOf(tier, petRankOf(10), 50), 46)
  assert.equal(petLevelOf(tier, 10, null), 46, 'no level known: no cap')
  assert.equal(petRankOf(undefined), 0)
  const fsx = { rankOf: (): undefined => undefined, casts: [{ name: 'Frenzied Spirit X', ts: 1 }] }
  assert.equal(petSetup(['shm'], ['WAR', 'MNK', 'SHM'] as never[], 50, fsx).pets[0].level, 46, 'Frenzied Spirit X at 50: 36 + 10')
  const gcx = { rankOf: (): undefined => undefined, casts: [{ name: 'Greater Conjuration: Air X', ts: 1 }] }
  assert.equal(petFamily('magAir')!.tiers.at(-1)?.petLevel, 41)
  assert.equal(petSetup(['magAir'], ['MAG'] as never[], 50, gcx).pets[0].level, 50, "Malkil's Greater Conjuration X: 41 + 10 stops at his 50")
  assert.equal(petSetup(['magAir'], ['MAG'] as never[], 55, gcx).pets[0].level, 51, 'the game level cap is no cap of its own: at 55 the pet is 51')
  // A low-level player caps a high-rank pet: Elementaling: Air X (pet 9 + 10) at level 8 is an 8.
  assert.equal(petSetup(['magAir'], ['MAG'] as never[], 8, () => 10).pets[0].level, 8)
  const kin = { rankOf: (): undefined => undefined, casts: [{ name: 'Elementalkin: Air X', ts: 1 }] }
  assert.equal(petSetup(['magAir'], ['MAG'] as never[], 6, kin).pets[0].level, 6, 'Elementalkin: Air X (5 + 10) summoned at 6')
})

test('place text and the storage search', () => {
  assert.equal(placeText({ location: 'General 12-Slot13', lane: 'bags' }), 'Bag 12, slot 13')
  assert.equal(placeText({ location: 'SharedBank1-Slot2', lane: 'bank' }), 'Shared bank 1, slot 2')
  assert.equal(placeText({ location: 'KeyRing / Equipment', lane: 'keyring' }), 'Equipment key ring')
  const rows = petTableRows([cand(FANGOL), cand(BELT, 'Worn: Waist', true), cand(SODE)], rule, ctx)
  assert.deepEqual(filterPetTable(rows, 'ALL', 'haste', true).map((r) => r.cand.row.name), ['Belt of the Four Winds'])
  assert.deepEqual(filterPetTable(rows, 'ALL', 'haste', false).map((r) => r.cand.row.name), [], 'what you wear stays out unless asked')
  assert.deepEqual(filterPetTable(rows, 'PRIMARY', '', true).map((r) => r.cand.row.name), ['Fangol'])
  assert.deepEqual(filterPetTable(rows, 'ALL', 'dex str', true).map((r) => r.cand.row.name).sort(), ['Belt of the Four Winds', 'Fangol', 'Sode of Empowerment'])
})

test('a pet check over a week old is stale (owner, 2026-12-05: "last checked 1 week ago"); none is not', () => {
  const now = Date.UTC(2026, 11, 5)
  assert.equal(petCheckStale(null, now), false)
  assert.equal(petCheckStale({ ts: now - PET_CHECK_STALE_MS + 1000, items: [] }, now), false)
  assert.equal(petCheckStale({ ts: now - PET_CHECK_STALE_MS - 1000, items: [] }, now), true)
})

// Serpent's Tooth +10 as items.json scales it: DMG 13 -> 19, Backstab 13 -> 19 (half DMG's rate).
const SERPENTS_TOOTH = withExtra(row("Serpent's Tooth", ['PRIMARY', 'SECONDARY'], ['WAR', 'ROG'], { DMG: 19, DELAY: 27, BACKSTAB: 19 }), { skill: '1H Piercing' })
const NO_BACKSTAB = withExtra(row('Plain Dagger', ['PRIMARY', 'SECONDARY'], ['WAR', 'ROG'], { DMG: 19, DELAY: 27 }), { skill: '1H Piercing' })

test("WATER PETS BACKSTAB WITH THE WEAPON'S BACKSTAB: only a Rogue pet, only above its fist, main hand only", () => {
  assert.equal(petBackstab(petFamily('magWater')), PET_BACKSTAB_PER_SWING, 'water pets are WAR/ROG')
  for (const id of ['magEarth', 'magAir', 'shm', 'nec'] as const) assert.equal(petBackstab(petFamily(id)), 0, id)
  // Elemental: Water rank 0 (a level 10 magician): fist 9, so Serpent's Tooth +10's 19 counts 10 above it.
  const water = petSetup(['magWater'], ['MAG'] as never[], 10, () => 0).ctx
  assert.deepEqual(water.backstab, { perSwing: PET_BACKSTAB_PER_SWING, fist: 9 })
  const gain = itemValue(SERPENTS_TOOTH, 'damage', water) - itemValue(NO_BACKSTAB, 'damage', water)
  assert.ok(Math.abs(gain - PET_BACKSTAB_PER_SWING * 8 * (19 - 9)) < 1e-9, `8 x the excess per backstab, got ${gain}`)
  // An earth pet (WAR/RNG) never backstabs: the same two daggers score alike.
  const earth = petSetup(['magEarth'], ['MAG'] as never[], 10, () => 0).ctx
  assert.equal(earth.backstab, undefined)
  assert.equal(itemValue(SERPENTS_TOOTH, 'damage', earth), itemValue(NO_BACKSTAB, 'damage', earth))
  // Greater Conjuration: Water X: fist 42 tops any weapon's Backstab, so it adds nothing.
  const big = petSetup(['magWater'], ['MAG'] as never[], 50, () => 10).ctx
  assert.equal(big.backstab?.fist, 42)
  assert.equal(itemValue(SERPENTS_TOOTH, 'damage', big), itemValue(NO_BACKSTAB, 'damage', big))
  // In the off hand it adds nothing; water + earth share the rate over both pets, the fist the water pet's.
  const offOnly = damageValue([{ slot: 'PRIMARY', row: NO_BACKSTAB }, { slot: 'SECONDARY', row: SERPENTS_TOOTH }], water)
  assert.equal(offOnly, damageValue([{ slot: 'PRIMARY', row: NO_BACKSTAB }, { slot: 'SECONDARY', row: NO_BACKSTAB }], water))
  const both = petSetup(['magWater', 'magEarth'], ['MAG'] as never[], 10, () => 0).ctx
  assert.deepEqual(both.backstab, { perSwing: PET_BACKSTAB_PER_SWING / 2, fist: 9 })
})

// NOTHING IS HIDDEN WITHOUT A WAY BACK (owner, 2026-12-15): the storage table counts what the pets cannot wear, and Show lists it.
test('the storage table: "N hidden: your pets cannot wear", and with Show those rows are listed and marked', () => {
  const ROBE = row('Wizard Robe', ['CHEST'], ['WIZ'], { INT: 20 })
  const BOW = row('Bow of the Underfoot', ['RANGE'], ['WAR'], { DEX: 25, DMG: 30, DELAY: 40 })
  const rows = petTableRows([cand(FANGOL), cand(BELT), cand(ROBE), cand(BOW)], rule, ctx)
  const shown = (v: { rows: { cand: PetCandidate }[] }): string[] => v.rows.map((r) => r.cand.row.name)
  const hiding = petTableView(rows, { slot: 'ALL', query: '', includeWorn: true })
  assert.deepEqual(shown(hiding), ['Fangol', 'Belt of the Four Winds'])
  assert.equal(hiding.cannotWear, 2, 'the robe (no class fits) and the bow (pets do not shoot)')
  const all = petTableView(rows, { slot: 'ALL', query: '', includeWorn: true, all: true })
  assert.deepEqual(shown(all), ['Fangol', 'Belt of the Four Winds', 'Wizard Robe', 'Bow of the Underfoot'])
  assert.equal(all.cannotWear, 2)
  assert.deepEqual(all.rows.filter((r) => !petTableWears(r, 'ALL')).map((r) => r.cand.row.name), ['Wizard Robe', 'Bow of the Underfoot'], 'the marked rows')
  // The other filters still apply first: only what they would list is counted.
  assert.equal(petTableView(rows, { slot: 'RANGE', query: '', includeWorn: true }).cannotWear, 1)
  assert.deepEqual(shown(petTableView(rows, { slot: 'RANGE', query: '', includeWorn: true, all: true })), ['Bow of the Underfoot'])
  assert.equal(petTableView(rows, { slot: 'ALL', query: 'int', includeWorn: true }).cannotWear, 1)
  assert.equal(petTableView(rows, { slot: 'WAIST', query: '', includeWorn: true }).cannotWear, 0)
})
