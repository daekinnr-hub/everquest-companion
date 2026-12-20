// THE GEAR ROW HOVER'S WORDS AND ROWS - `gearCompare.ts`. Since 2026-12-12 the hover is Best in slot's
// (owner: "use the same one we have built on the gear best in slot"): Worn, this item, then the shared
// compare table, Worn | This item | Diff. These pins keep its rows honest:
//   * every stat either item states, in the Gear table's column order and header words, the weapon ratio
//     after DELAY, values in the table's spelling, the Diff in Best in slot's (`writtenDiffText`);
//   * the Diff is coloured by which side is BETTER: DELAY and WEIGHT run the other way, a penalty arriving
//     is a loss (`compareDirection`, owner 2026-12-12, Rod of Annihilation);
//   * a two-hander is one table against both hands; a ring one table per finger; no dump, no choice;
//   * both items are read at the slider's tier, the worn copy with its own Amplification (`wornCell`);
//   * a two-hander against a dual-wielded pair gets a Both hands row (`bothHandsRow`, meleeModel.handsRatio);
//   * the This item line says "(amplified)" when the slider reads it amplified (`thisItemName`);
//   * several places: each table's caption names the worn copy it replaces, then the place (`placeCaption`).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { GearRow, GearStats } from '../src/shared/planner/gear'
import type { PlannerInventoryHost } from '../src/shared/planner/inventorySlots'
import type { PlanSlotId } from '../src/shared/planner/types'
import { ITEM_UPGRADE_BASE } from '../src/shared/itemUpgrade'
import { scaleGearRow } from '../src/shared/planner/gearScale'
import { offHandWeight } from '../src/shared/planner/meleeModel'
import {
  BOTH_HANDS_LABEL,
  COMPARE_KEYS,
  bothHands,
  bothHandsRow,
  compareChoices,
  compareDirection,
  gearCompareRows,
  hostText,
  placeCaption,
  sliderText,
  sliderTitle,
  thisItemName,
  wornCell,
  wornName,
  type CompareInputs
} from '../src/renderer/src/features/gear/gearCompare'

const MINUS = '−'

function gear(name: string, slots: GearRow['slots'], stats: GearStats, skill?: string): GearRow {
  const key = name.toLowerCase()
  return { key, name, searchKey: key, slots, classes: [], races: ['ALL'], flags: [], quest: false, playerCrafted: false, stats, effects: [], ...(skill === undefined ? {} : { skill }) }
}

const BO_STAFF = gear('Bo Staff of Trorsmang', ['PRIMARY'], { STR: 10, STA: 10, DMG: 42, DELAY: 35, WEIGHT: 5 }, '2H Blunt')
const WU = gear("Wu's Fist of Mastery", ['PRIMARY', 'SECONDARY'], { DMG: 16, DELAY: 22, WEIGHT: 0.5 }, 'Hand to Hand')
const RING_A = gear('Ring of the Ancients', ['FINGER'], { AC: 5, STR: 4, HP: 20 })
const RING_B = gear('Platinum Band', ['FINGER'], { AC: 2, MP: 15 })
const RING_NEW = gear('Engineer Ring', ['FINGER'], { AC: 6, HP: 30, MP: 10 })

const host = (row: GearRow, slot: PlanSlotId, extra: Partial<PlannerInventoryHost> = {}): PlannerInventoryHost => ({ key: row.key, name: row.name, slot, ...extra })

function inputs(hosts: PlannerInventoryHost[], extra: Partial<CompareInputs> = {}): CompareInputs {
  const byKey = new Map([BO_STAFF, WU, RING_A, RING_B, RING_NEW].map((r) => [r.key, r]))
  return { equipped: new Map(hosts.map((h) => [h.slot, h])), byKey, state: ITEM_UPGRADE_BASE, hasDump: true, ready: true, ...extra }
}

const table = (rows: ReturnType<typeof gearCompareRows>): string[] => rows.map((r) => `${r.label} ${r.worn} ${r.best} ${r.diff} ${r.ahead}`)

test('Bo Staff against dual-wielded Wu\'s Fists: ONE table against both hands, the weapon block the main hand\'s', () => {
  const choices = compareChoices(BO_STAFF, inputs([host(WU, 'PRIMARY'), host(WU, 'SECONDARY')]))
  assert.equal(choices.length, 1, 'a two-hander is one choice')
  const [c] = choices
  assert.equal(c.twoHand, true)
  assert.deepEqual(c.places.map((p) => [p.cell, p.worn?.name]), [['PRIMARY', WU.name], ['SECONDARY', WU.name]])
  // STA in the table's order (after STR), Ratio after DELAY, WEIGHT last; both hands' weight summed.
  assert.deepEqual(table(c.rows), [
    'STR - 10 +10 best',
    'STA - 10 +10 best',
    'DMG 16 42 +26 best',
    'DELAY 22 35 +13 worn',
    'Ratio 0.73 1.20 +0.47 best',
    'WEIGHT 1.0 5.0 +4.0 worn'
  ])
})

test('a two-hander with the off hand bare compares against the main hand alone', () => {
  const [c] = compareChoices(BO_STAFF, inputs([host(WU, 'PRIMARY')]))
  assert.deepEqual(c.places.map((p) => [p.cell, p.host === null ? 'bare' : p.host.name]), [['PRIMARY', WU.name], ['SECONDARY', 'bare']])
  assert.ok(table(c.rows).includes('WEIGHT 0.5 5.0 +4.5 worn'))
})

test('both hands: stats add up, haste is the higher, an off-hand weapon\'s DMG and delay do not count', () => {
  assert.deepEqual(bothHands({ AC: 2, HASTE: 20, DMG: 9, DELAY: 20 }, { AC: 3, HASTE: 30, DMG: 7, DELAY: 18 }), { AC: 5, HASTE: 30, DMG: 9, DELAY: 20 })
  assert.deepEqual(bothHands(undefined, { AC: 3, DMG: 7 }), { AC: 3 })
})

test('a ring against two worn rings: one table per finger, each against its own ring', () => {
  const choices = compareChoices(RING_NEW, inputs([host(RING_A, 'FINGER', { tier: 3 }), host(RING_B, 'FINGER2')]))
  assert.deepEqual(choices.map((c) => c.places.map((p) => p.label)), [['FINGER 1'], ['FINGER 2']])
  assert.ok(choices.every((c) => !c.twoHand))
  assert.deepEqual(table(choices[0].rows), ['AC 5 6 +1 best', 'STR 4 - ' + MINUS + '4 worn', 'HP 20 30 +10 best', 'MP - 10 +10 best'])
  assert.deepEqual(table(choices[1].rows), ['AC 2 6 +4 best', 'HP - 30 +30 best', 'MP 15 10 ' + MINUS + '5 worn'])
  assert.equal(wornName(choices[0].places[0].worn!), 'Ring of the Ancients +3', 'the worn copy keeps its real tier in its name')
})

test('an item against the Ammo slot compares its DMG only; in Range its stats count (owner, 2026-12-13: all ammo slot items give no stats)', () => {
  const fangs = gear('Shissar Fangs', ['RANGE', 'AMMO'], { DMG: 6, STR: 9, HP: 40 })
  const old = gear('Old Arrow', ['AMMO'], { DMG: 4, STR: 3 })
  const data = inputs([host(old, 'AMMO'), host(RING_A, 'RANGE')])
  data.byKey = new Map([...data.byKey, [old.key, old], [fangs.key, fangs]])
  const [range, ammo] = compareChoices(fangs, data)
  assert.equal(range.places[0].label, 'RANGE')
  assert.ok(table(range.rows).some((r) => r.startsWith('STR ')) && table(range.rows).some((r) => r.startsWith('HP ')), 'Range reads the stats')
  assert.deepEqual(table(ammo.rows).map((r) => r.split(' ')[0]), ['DMG'], 'Ammo reads the arrow damage only')
})

test('the ring you already wear: no table, the hover says so; a worn item the data lacks: no table either', () => {
  const [same, other] = compareChoices(RING_A, inputs([host(RING_A, 'FINGER'), host(RING_B, 'FINGER2')]))
  assert.equal(same.same, true)
  assert.deepEqual(same.rows, [])
  assert.equal(other.same, false)
  const unknown = { key: 'mystery band', name: 'Mystery Band', slot: 'FINGER' as const }
  const [u, bare] = compareChoices(RING_NEW, inputs([unknown]))
  assert.equal(u.unknown, true)
  assert.deepEqual(u.rows, [])
  assert.equal(bare.places[0].host, null, 'the other finger is bare')
  assert.equal(bare.rows.length, 3, 'a bare finger still has its table, against nothing')
})

test('no dump, or the first read not settled: no choice, and the item reads against nothing', () => {
  assert.deepEqual(compareChoices(RING_NEW, inputs([], { hasDump: false })), [])
  assert.deepEqual(compareChoices(RING_NEW, inputs([host(RING_A, 'FINGER')], { ready: false })), [])
  assert.deepEqual(table(gearCompareRows(RING_NEW.stats, undefined)), ['AC - 6 +6 best', 'HP - 30 +30 best', 'MP - 10 +10 best'])
})

test('an amplified worn +11 is read amplified at the slider, whatever the box says; the hover title says whose counts', () => {
  const state = { full: 11, fraction: 0 }
  const worn = wornCell(host(RING_A, 'FINGER', { tier: 11, amplified: true }), new Map([[RING_A.key, RING_A]]), state)
  assert.deepEqual(worn.row?.stats, scaleGearRow(RING_A, { full: 11, fraction: 0, amplified: true }).stats)
  assert.notDeepEqual(worn.row?.stats, scaleGearRow(RING_A, state).stats, 'the exaltation adds something')
  assert.equal(wornName(worn), 'Ring of the Ancients +11 (amplified)')
  assert.equal(hostText({ name: RING_A.name, tier: 11, amplified: true }), 'Ring of the Ancients +11 (amplified)')
  const choices = compareChoices(RING_NEW, inputs([host(RING_A, 'FINGER', { tier: 11, amplified: true })], { state }))
  assert.match(sliderTitle(state, choices), /^Both at \+11 \(the slider\); yours is amplified/)
})

test('the slider line: a few words on screen, the worn tiers in its title', () => {
  assert.equal(sliderText(ITEM_UPGRADE_BASE), 'Both at +0 (the slider)')
  assert.match(sliderText({ full: 3, fraction: 3 }), /^Both at \+3 \(the slider\) · 3\/8 · \+\d/)
  const choices = compareChoices(RING_NEW, inputs([host(RING_A, 'FINGER', { tier: 4 }), host(RING_B, 'FINGER2')]))
  assert.equal(sliderTitle(ITEM_UPGRADE_BASE, choices), 'Both at +0 (the slider); you wear yours at +4.')
})

test('the rows follow the Gear table: every stat key, the ratio after DELAY, no derived score', () => {
  assert.ok(COMPARE_KEYS.indexOf('RATIO') === COMPARE_KEYS.indexOf('DELAY') + 1)
  for (const k of ['EFF_HP', 'EFF_DMG', 'BIS', 'SKILL_MOD']) assert.ok(!(COMPARE_KEYS as readonly string[]).includes(k), k)
  // The table's header words: the saves read FR, Attack ATK; haste keeps its percent in the cells and the Diff.
  assert.deepEqual(table(gearCompareRows({ SV_FIRE: 10, ATTACK: 5, HASTE: 41 }, { SV_FIRE: 10, HASTE: 36 })), ['ATK - 5 +5 best', 'HASTE 36% 41% +5% best', 'FR 10 10 = same'])
})

test('the Diff colour: DELAY and WEIGHT run the other way', () => {
  assert.equal(compareDirection({ key: 'DELAY', item: 40, equipped: 24 }), 'loss')
  assert.equal(compareDirection({ key: 'DELAY', item: 24, equipped: 40 }), 'gain')
  assert.equal(compareDirection({ key: 'WEIGHT', item: 2.5, equipped: 0.1 }), 'loss')
  assert.equal(compareDirection({ key: 'WEIGHT', item: 2.5 }), 'loss', 'a stated weight where none was is a cost arriving')
  assert.equal(compareDirection({ key: 'WEIGHT', equipped: 2.5 }), 'gain')
  // A one-sided DELAY is the weapon arriving or leaving: it reads the way its DMG does.
  assert.equal(compareDirection({ key: 'DELAY', equipped: 24 }), 'loss')
  assert.equal(compareDirection({ key: 'DELAY', item: 24 }), 'gain')
})

test('a PENALTY arriving is a loss, and losing one is a gain (Rod of Annihilation, owner 2026-12-12)', () => {
  const rod = { INT: -200, MP: -500, SV_MAGIC: 10, DMG: 60, DELAY: 40 }
  const worn = { DMG: 16, DELAY: 22 }
  const ahead = (rows: ReturnType<typeof gearCompareRows>): Record<string, string> => Object.fromEntries(rows.map((r) => [r.label, r.ahead]))
  assert.deepEqual(ahead(gearCompareRows(rod, worn)), { INT: 'worn', MP: 'worn', MR: 'best', DMG: 'best', DELAY: 'worn', Ratio: 'best' })
  assert.deepEqual(ahead(gearCompareRows(worn, rod)), { INT: 'best', MP: 'best', MR: 'worn', DMG: 'worn', DELAY: 'best', Ratio: 'worn' })
  assert.equal(compareDirection({ key: 'INT', item: -5, equipped: -10 }), 'gain', 'the smaller penalty is the better one')
})

// ---- Both hands (owner, 2026-12-12: Bo Staff of Trorsmang against Wu's Fist +11 amplified and Wu's Fist +10) ----

/** The owner's trio at 55: the board's off hand (Monk Dual Wield 252, measured; x 0.94 for no triple attack). */
const TRIO_55 = offHandWeight(['WAR', 'MNK', 'SHM'], 55)
const PLUS11 = { full: 11, fraction: 0 }

test("the owner's case: Bo Staff +11 against Wu's Fist +11 amplified (36/22) and Wu's Fist +10 (33/22 at +11), monk at 55", () => {
  const staff = scaleGearRow(BO_STAFF, PLUS11)
  assert.deepEqual([staff.stats.DMG, staff.stats.DELAY], [88, 35])
  const [c] = compareChoices(staff, inputs([host(WU, 'PRIMARY', { tier: 11, amplified: true }), host(WU, 'SECONDARY', { tier: 10 })], { state: PLUS11, offHand: TRIO_55 }))
  const rows = table(c.rows)
  // Ratio stays the main hand's, as the item window reads it; Both hands right under it.
  const at = rows.findIndex((r) => r.startsWith('Ratio '))
  assert.equal(rows[at], 'Ratio 1.64 2.51 +0.87 best')
  // Worn: 36/22 + 13.31/44 bonus + 33/22 x 0.59 = 1.64 + 0.30 + 0.88 = 2.82. Bo Staff: 88/35 + 46.59/70 = 2.51 + 0.67 = 3.18.
  // The wiki model (the one Best in slot ranks by) still puts the two-hander ahead: its 1.1 bonus outweighs the off hand.
  assert.equal(rows[at + 1], 'Both hands 2.82 3.18 +0.36 best')
  const both = c.rows[at + 1]
  assert.match(both.title ?? '', /^Damage per delay of both hands \(eqlwiki's Dual Wield model\)\. Worn: main hand 1\.64 \+ 0\.30 damage bonus, off hand 1\.50 x 59% = 0\.88\. This item: 2\.51 \+ 0\.67 damage bonus\. Off hand counts 59%: dual wield 252\/400 at level 55 \(measured in game at level 55\)/)
})

test('Both hands: red when the pair out-swings the two-hander, and only when the off hand counts', () => {
  const pair = { DMG: 36, DELAY: 22 }
  // A weaker two-hander (66/35 = 1.89 + 0.50 bonus = 2.38) loses to the pair's 2.82.
  const weak = bothHandsRow({ DMG: 66, DELAY: 35 }, pair, { DMG: 33, DELAY: 22 }, TRIO_55)
  assert.equal(weak?.label, BOTH_HANDS_LABEL)
  assert.deepEqual([weak?.worn, weak?.best, weak?.diff, weak?.ahead], ['2.82', '2.38', '−0.44', 'worn'])
  // No class on the board dual wields: the off hand counts nothing, no row (Ratio says it all).
  assert.equal(bothHandsRow({ DMG: 88, DELAY: 35 }, pair, { DMG: 33, DELAY: 22 }, offHandWeight(['SHM', 'CLR'], 55)), undefined)
  // A shield or a bare off hand swings nothing: no row.
  assert.equal(bothHandsRow({ DMG: 88, DELAY: 35 }, pair, { AC: 20 }, TRIO_55), undefined)
  assert.equal(bothHandsRow({ DMG: 88, DELAY: 35 }, pair, undefined, TRIO_55), undefined)
  // A surface with no board (no off hand given): no row.
  assert.equal(bothHandsRow({ DMG: 88, DELAY: 35 }, pair, { DMG: 33, DELAY: 22 }, undefined), undefined)
  const [c] = compareChoices(BO_STAFF, inputs([host(WU, 'PRIMARY'), host(WU, 'SECONDARY')]))
  assert.ok(!c.rows.some((r) => r.label === BOTH_HANDS_LABEL), 'compareChoices with no offHand draws no Both hands row')
  const [bare] = compareChoices(BO_STAFF, inputs([host(WU, 'PRIMARY')], { offHand: TRIO_55 }))
  assert.ok(!bare.rows.some((r) => r.label === BOTH_HANDS_LABEL), 'off hand bare: no row')
})

test('the This item line says (amplified) at Tier 11 with the box ticked, as the worn line does', () => {
  assert.equal(thisItemName(BO_STAFF.name, { full: 11, fraction: 0, amplified: true }), 'Bo Staff of Trorsmang (amplified)')
  assert.equal(thisItemName(BO_STAFF.name, PLUS11), 'Bo Staff of Trorsmang')
  assert.equal(thisItemName(BO_STAFF.name, { full: 10, fraction: 0, amplified: true }), 'Bo Staff of Trorsmang', 'below +11 the box means nothing')
  // And its numbers are the amplified ones: 42 base + 20% (8) on top of the +11's 88.
  assert.equal(scaleGearRow(BO_STAFF, { full: 11, fraction: 0, amplified: true }).stats.DMG, 96)
})

test("several places: each caption names the worn copy it replaces, then the place (owner, 2026-12-12: \"just say the item directly at the spot\")", () => {
  const whip = gear('Cruel Chain Whip', ['PRIMARY', 'SECONDARY'], { DMG: 12, DELAY: 24 }, '1H Slashing')
  const choices = compareChoices(whip, inputs([host(WU, 'PRIMARY', { tier: 11, amplified: true }), host(WU, 'SECONDARY', { tier: 10 })]))
  assert.deepEqual(choices.map((c) => placeCaption(c.places[0])), [
    { name: "Wu's Fist of Mastery +11 (amplified)", slot: ' · Primary' },
    { name: "Wu's Fist of Mastery +10", slot: ' · Secondary' }
  ])
  const [, bare] = compareChoices(whip, inputs([host(WU, 'PRIMARY')]))
  assert.deepEqual(placeCaption(bare.places[0]), { name: 'nothing', slot: ' · Secondary' }, 'a bare hand')
  const rings = compareChoices(RING_NEW, inputs([host(RING_A, 'FINGER', { tier: 3 }), host(RING_B, 'FINGER2')]))
  assert.deepEqual(rings.map((c) => placeCaption(c.places[0])), [
    { name: 'Ring of the Ancients +3', slot: ' · Finger 1' },
    { name: 'Platinum Band', slot: ' · Finger 2' }
  ])
})

// ---- a bare hand swings the weapon worn in Hands (Malkil, 2026-12-18; planner/handsWeapon.ts) -------------

const FISTS = gear('Celestial Fists', ['HANDS'], { STR: 20, HP: 100, DMG: 22, DELAY: 26, AC: 15 }, 'Hand to Hand')
const SWORD = gear('Sword', ['PRIMARY', 'SECONDARY'], { DMG: 10, DELAY: 20 }, '1H Slashing')

function fistInputs(hosts: PlannerInventoryHost[], extra: Partial<CompareInputs> = {}): CompareInputs {
  const base = inputs(hosts, extra)
  return { ...base, byKey: new Map([...base.byKey, [FISTS.key, FISTS], [SWORD.key, SWORD]]) }
}

test('CELESTIAL FISTS: a one-hander into a bare hand is weighed against the fists worn in Hands, labelled', () => {
  const choices = compareChoices(SWORD, fistInputs([host(FISTS, 'HANDS'), host(WU, 'SECONDARY')]))
  const primary = choices.find((c) => c.places[0].cell === 'PRIMARY')!
  assert.equal(primary.places[0].fromHands?.name, 'Celestial Fists')
  assert.equal(placeCaption(primary.places[0]).name, 'Celestial Fists (Hands)')
  // Only the fists' DMG and delay: their STR, HP and AC stay worn whatever the hand holds.
  assert.deepEqual(table(primary.rows), ['DMG 22 10 ' + MINUS + '12 worn', 'DELAY 26 20 ' + MINUS + '6 best', 'Ratio 0.85 0.50 ' + MINUS + '0.35 worn'])
  // The Secondary holds Wu's Fist: its own weapon, the fists not read there.
  const secondary = choices.find((c) => c.places[0].cell === 'SECONDARY')!
  assert.equal(secondary.places[0].fromHands, undefined)
  assert.equal(placeCaption(secondary.places[0]).name, "Wu's Fist of Mastery")
})

test('CELESTIAL FISTS: an empty off hand beside a one-hander swings the fists; beside a two-hander it is closed', () => {
  const [, off] = compareChoices(SWORD, fistInputs([host(FISTS, 'HANDS'), host(WU, 'PRIMARY')]))
  assert.equal(off.places[0].cell, 'SECONDARY')
  assert.equal(off.places[0].fromHands?.name, 'Celestial Fists')
  const [, closed] = compareChoices(SWORD, fistInputs([host(FISTS, 'HANDS'), host(BO_STAFF, 'PRIMARY')]))
  assert.equal(closed.places[0].fromHands, undefined)
  assert.equal(placeCaption(closed.places[0]).name, 'nothing')
})

test('CELESTIAL FISTS: a two-hander against both bare hands reads the fists in each, with a Both hands row', () => {
  const offHand = offHandWeight(['MNK'], 50)
  const [c] = compareChoices(BO_STAFF, fistInputs([host(FISTS, 'HANDS')], { offHand }))
  assert.deepEqual(c.places.map((p) => p.fromHands?.name), ['Celestial Fists', 'Celestial Fists'])
  assert.ok(table(c.rows).includes('Ratio 0.85 1.20 +0.35 best'), table(c.rows).join(' | '))
  assert.ok(c.rows.some((r) => r.label === BOTH_HANDS_LABEL), 'the off hand swings the fists, so the Both hands row is drawn')
})

test('without a weapon in Hands a bare hand stays nothing', () => {
  const gloves = gear('Gloves', ['HANDS'], { AC: 5 })
  const data = fistInputs([host(gloves, 'HANDS')])
  const [primary] = compareChoices(SWORD, { ...data, byKey: new Map([...data.byKey, [gloves.key, gloves]]) })
  assert.equal(primary.places[0].fromHands, undefined)
  assert.equal(placeCaption(primary.places[0]).name, 'nothing')
})
