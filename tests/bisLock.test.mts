// A LOCKED ITEM ON THE BEST IN SLOT SHEET (owner, 2026-12-14: "lets add a Lock icon on each suggestion (primary and the 5
// next bests) so someone can say no, i want this item always in this slot"; src/shared/planner/bisLocks.ts and
// `BisOptions.locked` in bisSheet.ts). The sheet puts the item there and chooses the rest around it: Lore once, a
// two-hander closing the off hand, haste once, the caps pass and Hit my targets both keeping it; the lock rules; and
// the swaps leaving a locked card alone.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ClassAbbr } from '../src/shared/classCombo'
import type { GearRow } from '../src/shared/planner/gear'
import { alignPairsToWorn, buildBisSheet, type BisOptions, type BisSheet } from '../src/shared/planner/bisSheet'
import { arrangementApplies, canSwap, type BisArrangement } from '../src/shared/planner/bisArrange'
import { lockable, lockList, lockMarks, locksFromMarks, withLock, withoutItem, withoutLock, type BisLocks } from '../src/shared/planner/bisLocks'
import { BOARD_STATS, uniformBoard, type Tier, type TierChip, type TierSetup } from '../src/shared/planner/tierChips'
import { conversionsFor, deriveChips, type TierModel } from '../src/shared/planner/tierWeights'
import type { PlanSlotId } from '../src/shared/planner/types'

function row(name: string, over: Partial<GearRow> = {}): GearRow {
  return { key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots: ['FINGER'], classes: [], races: ['ALL'], flags: [], quest: false, playerCrafted: false, stats: {}, effects: [], ...over }
}

function setup(lanes: Partial<Record<TierChip, Tier>>, over: Partial<TierSetup> = {}): TierSetup {
  return { board: { ...uniformBoard('Off'), ...lanes }, step: 4, split: false, caps: {}, ...over }
}

/** Units of 1, so points read as lane weight x value (S 64, C 1). */
function flatModel(classes: readonly ClassAbbr[] = []): TierModel {
  const conv = conversionsFor(classes, 60)
  return { conv, melee: { level: 60, classes, ambidexterity: false }, units: Object.fromEntries(BOARD_STATS.map((c) => [c, 1])) as TierModel['units'], typicalBudget: new Map(), valuesOf: (it) => deriveChips(it, conv, 60) }
}

function sheet(rows: GearRow[], s: TierSetup, extra: Partial<BisOptions> = {}): BisSheet {
  const classes = extra.classes ?? []
  return buildBisSheet({ rows, setup: s, model: flatModel(classes), classes, ...extra })
}

const cellOf = (s: BisSheet, cell: PlanSlotId) => s.cells.find((c) => c.cell === cell)
const pickOf = (s: BisSheet, cell: PlanSlotId): string | undefined => cellOf(s, cell)?.pick?.row.name
const RINGS: PlanSlotId[] = ['FINGER', 'FINGER2', 'ANY1', 'ANY2']
/** Held four times each: an item not held is placed once (`bisSheet.copiesOf`, owner 2026-12-17), so a lock test that fills several cells with one item holds it. */
const held4 = (...names: string[]): Map<string, number> => new Map(names.map((n) => [n.toLowerCase(), 4]))

test('a locked runner-up becomes the pick, the cell is marked locked, and its Next best list still holds what it gave up', () => {
  const rows = [row('Big Boots', { slots: ['FEET'], stats: { STR: 10 } }), row('Small Boots', { slots: ['FEET'], stats: { STR: 2 } })]
  const held = held4('Big Boots')
  const free = sheet(rows, setup({ STR: 'S' }), { held })
  assert.equal(pickOf(free, 'FEET'), 'Big Boots')
  const s = sheet(rows, setup({ STR: 'S' }), { held, locked: { FEET: 'small boots' } })
  assert.equal(pickOf(s, 'FEET'), 'Small Boots')
  assert.equal(cellOf(s, 'FEET')?.locked, true)
  assert.equal(cellOf(s, 'ANY1')?.locked, undefined, 'only the locked cell says so')
  assert.equal(pickOf(s, 'ANY1'), 'Big Boots', 'the other cells are chosen as before')
  assert.deepEqual(cellOf(s, 'FEET')?.runnersUp.map((r) => r.row.name), ['Big Boots'], 'the item it gave up is still on its Next best list')
  assert.equal(s.total, free.total - 64 * 8, 'the total is what the lock cost, the lock weight taken back out')
})

test('a locked Lore item is placed once, in its cell, and every other cell is chosen around it', () => {
  const lore = row('Lore Ring', { flags: ['Lore Equipped'], stats: { STR: 20 } })
  const rows = [lore, row('Plain Ring', { stats: { STR: 5 } })]
  const s = sheet(rows, setup({ STR: 'S' }), { locked: { ANY2: 'lore ring' }, held: held4('Plain Ring') })
  assert.equal(pickOf(s, 'ANY2'), 'Lore Ring')
  assert.equal(RINGS.filter((c) => pickOf(s, c) === 'Lore Ring').length, 1, 'Lore still places it once')
  assert.deepEqual(['FINGER', 'FINGER2', 'ANY1'].map((c) => pickOf(s, c as PlanSlotId)), ['Plain Ring', 'Plain Ring', 'Plain Ring'])
})

test('a locked two-hander takes both hands; a locked off hand keeps a two-hander out of Primary', () => {
  const axe = row('Greataxe', { slots: ['PRIMARY'], skill: '2H Slashing', stats: { DMG: 60, DELAY: 40 } })
  const sword = row('Sword', { slots: ['PRIMARY', 'SECONDARY'], skill: '1H Slashing', stats: { DMG: 10, DELAY: 20 } })
  const shield = row('Tower Shield', { slots: ['SECONDARY'], stats: { AC: 4 } })
  const rows = [axe, sword, shield]
  const pair = setup({ RATIO_2H: 'A', RATIO_1H: 'A', AC: 'S' })
  assert.equal(pickOf(sheet(rows, pair, { classes: ['CLR'], held: held4('Tower Shield') }), 'PRIMARY'), 'Sword', 'unlocked, the sword and shield win')
  const axed = sheet(rows, pair, { classes: ['CLR'], locked: { PRIMARY: 'greataxe' } })
  assert.equal(pickOf(axed, 'PRIMARY'), 'Greataxe')
  assert.equal(pickOf(axed, 'SECONDARY'), undefined)
  assert.equal(cellOf(axed, 'SECONDARY')?.closedByTwoHander, true)

  const axeBoard = setup({ RATIO_2H: 'S', RATIO_1H: 'S', AC: 'F' })
  assert.equal(pickOf(sheet(rows, axeBoard, { classes: ['CLR'] }), 'PRIMARY'), 'Greataxe', 'unlocked, damage first picks the axe')
  const shielded = sheet(rows, axeBoard, { classes: ['CLR'], locked: { SECONDARY: 'tower shield' } })
  assert.equal(pickOf(shielded, 'SECONDARY'), 'Tower Shield')
  assert.equal(pickOf(shielded, 'PRIMARY'), 'Sword', 'the off hand is locked, so Primary takes a one-hander')
})

test('haste is counted once with the locked item in place: another haste item adds nothing beside it', () => {
  const belt = row('Haste Belt', { slots: ['WAIST'], stats: { HASTE: 30 } })
  const hasteCloak = row('Haste Cloak', { slots: ['BACK'], stats: { HASTE: 30, AC: 1 } })
  const acCloak = row('Plated Cloak', { slots: ['BACK'], stats: { AC: 5 } })
  const s = sheet([belt, hasteCloak, acCloak], setup({ HASTE: 'S', AC: 'C' }), { locked: { BACK: 'haste cloak' }, held: held4('Plated Cloak') })
  assert.equal(pickOf(s, 'BACK'), 'Haste Cloak')
  assert.equal(s.totals.HASTE, 30)
  assert.equal(s.total, 64 * 30 + 1 + 5 + 5, "the haste once, the locked cloak's AC, the plated cloak in both Any slots")
  const waist = cellOf(s, 'WAIST')?.pick
  assert.ok(waist === undefined || waist.hasteCounted === 0, 'the belt is credited no haste beside the locked cloak')
})

test('the caps pass keeps a locked item where it is, and so does Hit my targets', () => {
  const big = row('Big Ring', { flags: ['Lore Item'], stats: { STR: 20 } })
  const small = row('Small Ring', { stats: { STR: 2, AC: 1 } })
  const capped = setup({ STR: 'S', AC: 'C' }, { caps: { STR: 20 } })
  const s = sheet([big, small], capped, { locked: { FINGER2: 'big ring' } })
  assert.equal(pickOf(s, 'FINGER2'), 'Big Ring', 'the cap binds and the pass runs; the lock holds')
  assert.equal(RINGS.filter((c) => pickOf(s, c) === 'Big Ring').length, 1)

  const aimed = sheet([row('Str Ring', { stats: { STR: 10 } }), row('Weak Ring', { stats: { STR: 1 } })], setup({ STR: 'S' }), { aims: { targets: { STR: 100 } }, locked: { FINGER: 'weak ring' } })
  assert.equal(pickOf(aimed, 'FINGER'), 'Weak Ring', 'aiming for a target, the locked ring still holds its cell')
  assert.equal(pickOf(aimed, 'FINGER2'), 'Str Ring')
})

test('a lock beats the gates: an excluded item, or one the classes cannot use, is placed in its cell and nowhere else', () => {
  const rows = [row('Big Ring', { stats: { STR: 10 } }), row('Cleric Ring', { classes: ['CLR'], stats: { STR: 30 } })]
  const s = sheet(rows, setup({ STR: 'S' }), { classes: ['WAR'], excluded: new Set(['big ring']), locked: { FINGER: 'big ring', FINGER2: 'cleric ring' } })
  assert.equal(pickOf(s, 'FINGER'), 'Big Ring')
  assert.equal(pickOf(s, 'FINGER2'), 'Cleric Ring')
  assert.equal(pickOf(s, 'ANY1'), undefined, 'outside their locked cells the gates still hold')
})

test('an Any slot takes a locked weapon as a stat stick; a lock that cannot be met changes nothing', () => {
  const sword = row('Big Sword', { slots: ['PRIMARY'], skill: '1H Slashing', stats: { DMG: 40, DELAY: 20, STR: 1 } })
  const ring = row('Big Ring', { stats: { STR: 10 } })
  const s = sheet([sword, ring], setup({ RATIO_1H: 'S', STR: 'C' }), { locked: { ANY1: 'big sword' }, held: held4('Big Ring') })
  assert.equal(pickOf(s, 'ANY1'), 'Big Sword')
  assert.equal(cellOf(s, 'ANY1')?.pick?.score, 1, 'no ratio in an Any slot: its STR alone')
  assert.equal(pickOf(s, 'ANY2'), 'Big Ring')
  const free = sheet([sword, ring], setup({ RATIO_1H: 'S', STR: 'C' }))
  const unmet = sheet([sword, ring], setup({ RATIO_1H: 'S', STR: 'C' }), { locked: { FINGER: 'no such ring', NECK: 'big sword' } })
  assert.deepEqual(unmet.cells.map((c) => c.pick?.row.name), free.cells.map((c) => c.pick?.row.name), 'an unknown key, and a sword in Neck, are passed over')
  assert.equal(unmet.total, free.total)
  assert.ok(!unmet.cells.some((c) => c.locked === true))
})

test('the lock rules: one lock a cell, a Lore item locked once, a two-hander and an off hand never both locked, never Ammo', () => {
  const rowOf = (key: string): GearRow | undefined => [row('Greataxe', { skill: '2H Slashing' }), row('Sword', { skill: '1H Slashing' })].find((r) => r.key === key)
  const lore = row('Lore Ring', { flags: ['Lore Item'] })
  let locks: BisLocks = withLock({}, 'FINGER', lore, rowOf)
  locks = withLock(locks, 'ANY1', lore, rowOf)
  assert.deepEqual(locks, { ANY1: 'lore ring' }, 'the Lore ring\'s lock moved')
  const plain = row('Plain Ring')
  assert.deepEqual(withLock(withLock({}, 'FINGER', plain, rowOf), 'FINGER2', plain, rowOf), { FINGER: 'plain ring', FINGER2: 'plain ring' }, 'a plain item may be locked twice')
  const shieldLocked = withLock({}, 'SECONDARY', row('Tower Shield', { slots: ['SECONDARY'] }), rowOf)
  assert.deepEqual(withLock(shieldLocked, 'PRIMARY', row('Greataxe', { skill: '2H Slashing' }), rowOf), { PRIMARY: 'greataxe' })
  assert.deepEqual(withLock({ PRIMARY: 'greataxe' }, 'SECONDARY', row('Tower Shield'), rowOf), { SECONDARY: 'tower shield' })
  assert.deepEqual(withLock({ PRIMARY: 'sword' }, 'SECONDARY', row('Tower Shield'), rowOf), { PRIMARY: 'sword', SECONDARY: 'tower shield' })
  assert.deepEqual(withLock({}, 'AMMO', row('Arrow'), rowOf), {}, 'Ammo is never locked')
  assert.equal(lockable('AMMO'), false)
  assert.deepEqual(withoutLock({ FINGER: 'a', NECK: 'b' }, 'FINGER'), { NECK: 'b' })
  assert.deepEqual(withoutItem({ FINGER: 'a', FINGER2: 'a', NECK: 'b' }, 'a'), { NECK: 'b' }, 'excluding an item unlocks it everywhere')
})

test('locks round-trip through the per-character marks; a bad mark is skipped', () => {
  const locks: BisLocks = { FINGER2: "jaela's ring: of x", PRIMARY: 'greataxe' }
  const marks = lockMarks(locks)
  assert.deepEqual(marks, ["finger2:jaela's ring: of x", 'primary:greataxe'])
  assert.deepEqual(locksFromMarks(marks), locks)
  assert.deepEqual(locksFromMarks(['ammo:arrow', 'nowhere:x', 'neck:', ':x', 'neck']), {})
})

test('a locked card trades with none, a stored arrangement that would move it waits, and the pair aligner leaves it', () => {
  const chest = (name: string, ac: number): GearRow => row(name, { slots: ['CHEST'], flags: ['Lore Item'], stats: { AC: ac } })
  const rows = [chest('Robe', 9), chest('Breastplate', 8), chest('Darkwood', 7)]
  const free = sheet(rows, setup({ AC: 'S' }))
  assert.ok(canSwap(free, 'CHEST', 'ANY1'))
  const s = sheet(rows, setup({ AC: 'S' }), { locked: { CHEST: 'robe' } })
  assert.equal(canSwap(s, 'CHEST', 'ANY1'), false)
  assert.equal(canSwap(s, 'ANY1', 'ANY2'), true, 'the unlocked cells still trade')
  const moved: BisArrangement = { from: { CHEST: 'robe', ANY1: pickOf(s, 'ANY1')?.toLowerCase() ?? '' }, to: { CHEST: pickOf(s, 'ANY1')?.toLowerCase() ?? '', ANY1: 'robe' } }
  assert.equal(arrangementApplies(moved, free), true)
  assert.equal(arrangementApplies(moved, s), false)

  const bashing = row('Bashing Earring', { slots: ['EAR'], flags: ['Lore Item'], stats: { STR: 9 } })
  const ears = sheet([bashing, row('Checkmate', { slots: ['EAR'], flags: ['Lore Item'], stats: { STR: 5 } })], setup({ STR: 'S' }), { locked: { EAR: 'bashing earring' } })
  const laid = alignPairsToWorn(ears, (c) => (c === 'EAR2' ? bashing : undefined), flatModel())
  assert.equal(pickOf(laid, 'EAR'), 'Bashing Earring', 'worn in the other ear, the locked earring stays where it was locked')
})

test('the Locked chip lists every lock once, in sheet order, and nothing when none is set (owner, 2026-12-15)', () => {
  assert.deepEqual(lockList({ ANY2: 'c', FEET: 'b', HEAD: 'a', FINGER2: 'a ring', FINGER: 'a ring' }), [
    { cell: 'HEAD', key: 'a' },
    { cell: 'FINGER', key: 'a ring' },
    { cell: 'FINGER2', key: 'a ring' },
    { cell: 'FEET', key: 'b' },
    { cell: 'ANY2', key: 'c' }
  ])
  assert.deepEqual(lockList({}), [], 'no lock: the chip is not drawn')
})

// Owner, 2026-12-15, the EAR cards: "i locked a lore item to 1 ear, it should check the best of my remaining ears, and
// recommend a DIFFERENT earring for the other slot" (the item was Pearly Sarnak Bangle, which a newer earring replaced).
const EARS: PlanSlotId[] = ['EAR', 'EAR2', 'ANY1', 'ANY2']
const ear = (name: string, over: Partial<GearRow> = {}): GearRow => row(name, { slots: ['EAR'], ...over })

test('a Lore earring locked in one ear is neither the pick nor a Next best in the other', () => {
  const rows = [ear('Lore Earring', { flags: ['Lore Item'], stats: { STR: 20 } }), ear('Plain Earring', { stats: { STR: 5 } }), ear('Small Earring', { stats: { STR: 2 } })]
  const s = sheet(rows, setup({ STR: 'S' }), { locked: { EAR: 'lore earring' } })
  assert.equal(pickOf(s, 'EAR'), 'Lore Earring')
  assert.equal(pickOf(s, 'EAR2'), 'Plain Earring')
  assert.equal(EARS.filter((c) => pickOf(s, c) === 'Lore Earring').length, 1)
  assert.ok(!(cellOf(s, 'EAR2')?.runnersUp ?? []).some((r) => r.row.name === 'Lore Earring'), 'the other ear never offers it')
})

test('a locked replaced earring stays in its ear; the other ear gets a different earring, held one copy or none', () => {
  const bangle = ear('Pearly Sarnak Bangle', { flags: ['Magic Item', 'No Drop'], stats: { STR: 20 }, replacedBy: ['Pearly Sarnak Bauble'] })
  const rows = [bangle, ear('Pearly Sarnak Bauble', { flags: ['Magic Item', 'Lore Item'], stats: { STR: 19 } }), ear('Plain Earring', { stats: { STR: 5 } })]
  for (const held of [new Map([['pearly sarnak bangle', 1]]), new Map<string, number>()]) {
    const s = sheet(rows, setup({ STR: 'S' }), { held, locked: { EAR: 'pearly sarnak bangle' } })
    assert.equal(pickOf(s, 'EAR'), 'Pearly Sarnak Bangle', 'the lock is the player\'s word')
    assert.equal(pickOf(s, 'EAR2'), 'Pearly Sarnak Bauble')
    assert.equal(EARS.filter((c) => pickOf(s, c) === 'Pearly Sarnak Bangle').length, 1, 'no second copy of a replaced item')
    assert.ok(!(cellOf(s, 'EAR2')?.runnersUp ?? []).some((r) => r.row.name === 'Pearly Sarnak Bangle'))
  }
})
