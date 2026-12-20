// THE TWO ANY SLOTS ON THE BEST IN SLOT SHEET (owner, 2026-12-17, both Any cards recommending Shield of Rainbow Hues:
// "the app should compare like for like, or let me move the suggestions for the any slots or something. it's
// recommending 2 of these and it won't show me the blood"). His export wears the shield (plain: Attunable, Placeable;
// one copy held) in the first Any Slot row and Blood's Unity (Lore Equipped) in the second.
//
// Pinned here: each Any cell reads the item in ITS row (file order); an item the character holds is placed no more
// times than held copies, in best overall too (src/shared/planner/bisSheet.ts `copiesOf`); that one copy is laid in the
// cell it is worn in when that costs nothing (`bisWornSide.keepWornInPlace`), so Any 1 compares the shield with itself;
// with the shield once, the two Any picks differ, so they swap (`bisArrange.canSwap`); the lock keeps the worn Blood's
// Unity in Any 2.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { GearRow } from '../src/shared/planner/gear'
import { parseInventoryDump } from '../src/main/outputs/inventoryParse'
import { equippedHosts } from '../src/shared/planner/inventorySlots'
import { alignPairsToWorn, buildBisSheet, planBisSheet, readBisSheet, type BisOptions, type BisSheet } from '../src/shared/planner/bisSheet'
import { keepWornInPlace } from '../src/shared/planner/bisWornSide'
import { canSwap } from '../src/shared/planner/bisArrange'
import { BOARD_STATS, uniformBoard, type Tier, type TierChip, type TierSetup } from '../src/shared/planner/tierChips'
import { conversionsFor, deriveChips, type TierModel } from '../src/shared/planner/tierWeights'
import type { PlanSlotId } from '../src/shared/planner/types'

function row(name: string, over: Partial<GearRow> = {}): GearRow {
  return { key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots: ['SECONDARY'], classes: [], races: ['ALL'], flags: [], quest: false, playerCrafted: false, stats: {}, effects: [], ...over }
}

function setup(lanes: Partial<Record<TierChip, Tier>>): TierSetup {
  return { board: { ...uniformBoard('Off'), ...lanes }, step: 4, split: false, caps: {} }
}

function flatModel(): TierModel {
  const conv = conversionsFor([], 60)
  return { conv, melee: { level: 60, classes: [], ambidexterity: false }, units: Object.fromEntries(BOARD_STATS.map((c) => [c, 1])) as TierModel['units'], typicalBudget: new Map(), valuesOf: (it) => deriveChips(it, conv, 60) }
}

// Any cell takes anything, so the shield (AC 18, the best item on an AC board) is wanted in Secondary and both Any
// slots; Blood's Unity (Lore, Primary) once; a plain ring (AC 1) fills what is left. Where the solver puts one copy among
// equal cells is its own choice, so the tests count copies rather than name a cell, except where a lock or the worn
// side decides.
const SHIELD = row('Shield of Rainbow Hues', { flags: ['Attunable', 'Placeable'], stats: { AC: 18 } })
const BLOOD = row("Blood's Unity", { slots: ['PRIMARY'], skill: '1H Slashing', flags: ['Lore Equipped', 'No Trade'], stats: { AC: 9 } })
const RING = row('Plain Ring', { slots: ['FINGER'], stats: { AC: 1 } })
const ROWS = [SHIELD, BLOOD, RING]
const BOARD = setup({ AC: 'S' })
const HIS = new Map([['shield of rainbow hues', 1], ["blood's unity", 4]])

function sheet(extra: Partial<BisOptions> = {}): BisSheet {
  return buildBisSheet({ rows: ROWS, setup: BOARD, model: flatModel(), classes: [], ...extra })
}

const pickOf = (s: BisSheet, cell: PlanSlotId): string | undefined => s.cells.find((c) => c.cell === cell)?.pick?.row.name
const anyPicks = (s: BisSheet): (string | undefined)[] => [pickOf(s, 'ANY1'), pickOf(s, 'ANY2')]
const count = (s: BisSheet, name: string): number => s.cells.filter((c) => c.pick?.row.name === name).length

test("his export: the first Any Slot row is Any 1's worn item and the second is Any 2's, each compared with its own", () => {
  const dump = parseInventoryDump(
    [
      'Location\tName\tID\tCount\tSlots',
      'Any Slot\tShield of Rainbow Hues +10\t11644\t1\t11',
      'Any Slot-Slot2\tEmpty\t0\t0\t0',
      'Fingers\tAzure Ruby Ring +7\t1\t1\t11',
      'Waist\tBelt of the Four Winds +10\t11673\t1\t11',
      "Any Slot\tBlood's Unity +10\t181103\t1\t11",
      'Any Slot-Slot1\tEmpty\t0\t0\t0',
      'General 1\tBag\t1\t1\t10'
    ].join('\r\n')
  )
  const any = equippedHosts(dump).filter((h) => h.slot === 'ANY1' || h.slot === 'ANY2')
  assert.deepEqual(any.map((h) => [h.slot, h.name, h.tier]), [['ANY1', 'Shield of Rainbow Hues', 10], ['ANY2', "Blood's Unity", 10]])
})

test('best overall: a plain item the character holds once is placed once, never in both Any slots', () => {
  const free = sheet()
  assert.equal(count(free, 'Shield of Rainbow Hues'), 1, 'held by nobody: one cell too (owner, 2026-12-17)')
  const once = sheet({ held: HIS })
  assert.equal(count(once, 'Shield of Rainbow Hues'), 1, 'his one shield fills one cell')
  assert.equal(count(once, "Blood's Unity"), 1, 'the blood is on the sheet, once (Lore)')
  assert.notDeepEqual(anyPicks(once), ['Shield of Rainbow Hues', 'Shield of Rainbow Hues'])
  const thrice = sheet({ held: new Map([['shield of rainbow hues', 3]]) })
  assert.equal(count(thrice, 'Shield of Rainbow Hues'), 3, 'three held: Secondary and both Any slots')
  assert.ok(once.total < thrice.total, 'the second and third shield count only when held')
  const twice = sheet({ held: new Map([['shield of rainbow hues', 2]]) })
  assert.equal(count(twice, 'Shield of Rainbow Hues'), 2, 'two held, two placed')
})

test('a Lore item is placed once whatever is held (four copies of Blood\'s Unity)', () => {
  const s = buildBisSheet({ rows: [BLOOD, RING], setup: BOARD, model: flatModel(), classes: [], held: new Map([["blood's unity", 4]]) })
  assert.equal(count(s, "Blood's Unity"), 1)
})

test('owned-only is unchanged: one copy owned, one cell', () => {
  const s = sheet({ owned: new Map([['shield of rainbow hues', 1], ["blood's unity", 1], ['plain ring', 9]]) })
  assert.equal(count(s, 'Shield of Rainbow Hues'), 1)
})

test('laid on the worn side: picks the search put in either order face the Any slot each is worn in', () => {
  const s = sheet({ held: HIS, locked: { ANY1: "blood's unity", ANY2: 'shield of rainbow hues' } })
  const unlocked: BisSheet = { ...s, cells: s.cells.map((c) => ({ ...c, locked: undefined })) }
  assert.deepEqual(anyPicks(unlocked), ["Blood's Unity", 'Shield of Rainbow Hues'], 'the wrong way round, as a search may answer')
  const worn: Partial<Record<PlanSlotId, GearRow>> = { ANY1: SHIELD, ANY2: BLOOD }
  assert.deepEqual(anyPicks(alignPairsToWorn(unlocked, (cell) => worn[cell], flatModel())), ['Shield of Rainbow Hues', "Blood's Unity"])
})

test('the two Any picks trade once they differ; two of one item never could (why "move" did nothing)', () => {
  assert.equal(canSwap(sheet({ held: new Map([['shield of rainbow hues', 3]]) }), 'ANY1', 'ANY2'), false, 'the same item in both: nothing to trade')
  const once = sheet({ held: HIS, locked: { ANY1: 'shield of rainbow hues' } })
  const unlocked: BisSheet = { ...once, cells: once.cells.map((c) => ({ ...c, locked: undefined })) }
  assert.equal(canSwap(unlocked, 'ANY1', 'ANY2'), true, pickOf(unlocked, 'ANY2'))
})

test('locking the worn Blood\'s Unity in Any 2 keeps it there and fills the rest around it', () => {
  const s = sheet({ held: HIS, locked: { ANY2: "blood's unity" } })
  assert.equal(pickOf(s, 'ANY2'), "Blood's Unity")
  assert.equal(s.cells.find((c) => c.cell === 'ANY2')?.locked, true)
  assert.equal(count(s, "Blood's Unity"), 1)
  assert.equal(count(s, 'Shield of Rainbow Hues'), 1, 'his one shield still goes somewhere')
  const shieldLocked = sheet({ held: HIS, locked: { ANY2: 'shield of rainbow hues' } })
  assert.equal(pickOf(shieldLocked, 'ANY2'), 'Shield of Rainbow Hues')
  assert.equal(count(shieldLocked, 'Shield of Rainbow Hues'), 1, 'the lock takes his one copy; no other cell gets a second')
})

// A second shield, Lore, that Secondary can take when the worn one moves to Any 1.
const GREEN = row('Shield of the Green Dragon', { flags: ['Lore Item'], stats: { AC: 10 } })

test('his one shield is laid in Any 1, where he wears it, whichever cell the search gave it; the total does not move', () => {
  const opts: BisOptions = { rows: [...ROWS, GREEN], setup: BOARD, model: flatModel(), classes: [], held: new Map([...HIS, ['plain ring', 4]]) }
  const plan = planBisSheet(opts)
  const worn: Partial<Record<PlanSlotId, string>> = { ANY1: 'shield of rainbow hues', ANY2: "blood's unity" }
  const base = readBisSheet(plan)
  const keys = Object.fromEntries(base.cells.filter((c) => c.cell !== 'AMMO').map((c) => [c.cell, c.pick?.row.key ?? null]))
  // the same loadout with the three shields-and-ring laid every way the cells take them, as the search may answer: the
  // shield in Secondary with the ring in Any 1 needs a turn of three (the ring does not fit Secondary)
  const three = ['shield of rainbow hues', 'shield of the green dragon', 'plain ring']
  const orders = three.flatMap((a) => three.filter((b) => b !== a).map((b) => [a, b, three.find((c) => c !== a && c !== b) ?? '']))
  const starts = orders.map(([sec, any1, any2]) => readBisSheet(plan, { ...keys, SECONDARY: sec, ANY1: any1, ANY2: any2 })).filter((s) => s.arranged !== undefined)
  const outside = starts.filter((s) => pickOf(s, 'ANY1') !== 'Shield of Rainbow Hues')
  assert.deepEqual(outside.map((s) => `${String(pickOf(s, 'SECONDARY'))} / ${String(pickOf(s, 'ANY1'))}`).sort(), [
    'Shield of Rainbow Hues / Plain Ring',
    'Shield of Rainbow Hues / Shield of the Green Dragon',
    'Shield of the Green Dragon / Plain Ring'
  ])
  for (const start of outside) {
    const laid = keepWornInPlace(plan, start, (cell) => worn[cell])
    const from = start.cells.find((c) => c.pick?.row.key === 'shield of rainbow hues')?.cell
    assert.equal(pickOf(laid, 'ANY1'), 'Shield of Rainbow Hues', `from ${String(from)}`)
    assert.equal(count(laid, 'Shield of Rainbow Hues'), 1)
    assert.equal(pickOf(laid, 'SECONDARY'), 'Shield of the Green Dragon', 'Secondary takes the other shield')
    assert.equal(laid.total, base.total, 'only the side moves')
    assert.equal(laid.arranged, undefined, 'the sheet\'s own layout, not a player\'s arrangement')
  }
})

test('a weapon worn in an Any slot stays in the hand where its ratio counts: a move that costs points is refused', () => {
  const sword = row('Fine Sword', { slots: ['PRIMARY'], skill: '1H Slashing', stats: { DMG: 20, DELAY: 20 } })
  const club = row('Plain Club', { slots: ['PRIMARY'], skill: '1H Blunt', stats: { DMG: 10, DELAY: 20, AC: 5 } })
  const opts: BisOptions = { rows: [sword, club, RING], setup: setup({ RATIO_1H: 'S', AC: 'C' }), model: flatModel(), classes: [], held: new Map([['fine sword', 1]]) }
  const plan = planBisSheet(opts)
  const s = readBisSheet(plan)
  assert.equal(pickOf(s, 'PRIMARY'), 'Fine Sword')
  assert.equal(pickOf(s, 'ANY1'), 'Plain Club', 'a trade the step could try: the club fits Primary')
  const laid = keepWornInPlace(plan, s, (cell) => (cell === 'ANY1' ? 'fine sword' : undefined))
  assert.equal(pickOf(laid, 'PRIMARY'), 'Fine Sword', 'its ratio counts only in the hand')
  assert.equal(laid.total, s.total)
})

// ONE SLOT FOR AN ITEM NOT HELD (owner, 2026-12-17, asked "should a target also be suggested in one slot only, with the
// second slot getting its next-best item?": "sure"). `bisSheet.copiesOf`: not held, one cell; held, as many as held;
// Lore once. `bisLoadout.namedBeforeAny`: that one copy sits in its own slot, the first of a pair, before an Any slot.

const PAIRED = [
  row('Best Ring', { slots: ['FINGER'], stats: { AC: 10 } }),
  row('Next Ring', { slots: ['FINGER'], stats: { AC: 5 } }),
  row('Best Earring', { slots: ['EAR'], stats: { AC: 10 } }),
  row('Next Earring', { slots: ['EAR'], stats: { AC: 5 } }),
  row('Best Bracer', { slots: ['WRIST'], stats: { AC: 10 } }),
  row('Next Bracer', { slots: ['WRIST'], stats: { AC: 5 } })
]
const paired = (extra: Partial<BisOptions> = {}): BisSheet => buildBisSheet({ rows: PAIRED, setup: BOARD, model: flatModel(), classes: [], ...extra })
const pairPicks = (s: BisSheet): (string | undefined)[] => (['FINGER', 'FINGER2', 'EAR', 'EAR2', 'WRIST', 'WRIST2'] as PlanSlotId[]).map((c) => pickOf(s, c))

test('a target not held fills one slot: the second ring, ear and wrist get the next best, and Any slots nothing of it', () => {
  const s = paired()
  assert.deepEqual(pairPicks(s), ['Best Ring', 'Next Ring', 'Best Earring', 'Next Earring', 'Best Bracer', 'Next Bracer'])
  for (const name of ['Best Ring', 'Best Earring', 'Best Bracer']) assert.equal(count(s, name), 1, name)
  assert.deepEqual(anyPicks(s), [undefined, undefined], 'each item placed once, nothing is left for the Any slots')
  assert.ok(!(s.cells.find((c) => c.cell === 'FINGER2')?.runnersUp ?? []).some((r) => r.row.name === 'Best Ring'), 'Ring 2 does not offer the ring Ring 1 holds')
})

test('two held copies fill two slots; the next best moves to an Any slot', () => {
  const s = paired({ held: new Map([['best ring', 2]]) })
  assert.deepEqual([pickOf(s, 'FINGER'), pickOf(s, 'FINGER2')], ['Best Ring', 'Best Ring'])
  assert.equal(count(s, 'Best Ring'), 2)
  assert.equal(pickOf(s, 'ANY1'), 'Next Ring', 'Any 1 before Any 2, the better item first')
})

test('Lore once, held twice or not', () => {
  const lore = { ...PAIRED[0], flags: ['Lore Equipped'] }
  for (const held of [new Map([['best ring', 2]]), undefined]) {
    const s = buildBisSheet({ rows: [lore, ...PAIRED.slice(1)], setup: BOARD, model: flatModel(), classes: [], ...(held === undefined ? {} : { held }) })
    assert.equal(count(s, 'Best Ring'), 1)
    assert.equal(pickOf(s, 'FINGER2'), 'Next Ring')
  }
})

test('two locks on one item not held hold two copies: the lock is the player\'s word', () => {
  const s = paired({ locked: { FINGER: 'best ring', FINGER2: 'best ring' } })
  assert.deepEqual([pickOf(s, 'FINGER'), pickOf(s, 'FINGER2')], ['Best Ring', 'Best Ring'])
  assert.equal(count(s, 'Best Ring'), 2)
})
