// The Zone page's "Loot here" ranking and marks (src/shared/lootHere.ts) and the upgrade it ranks by, Best in slot's
// worn compare (src/shared/planner/bisUpgrade.ts). Owner, 2026-12-14; requirements/map-improvements.md.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildLootHere, marksOf, notableOf, upgradeText, upgradeTitle, type LootHereLookups, type LootUpgrade } from '../src/shared/lootHere'
import { buildBisSheet, cellScore } from '../src/shared/planner/bisSheet'
import { MIN_GAIN, sheetUpgrade, wornUpgrade, type SheetGate, type UpgradeAsk } from '../src/shared/planner/bisUpgrade'
import type { GearRow } from '../src/shared/planner/gear'
import { BOARD_STATS, uniformBoard, type TierSetup } from '../src/shared/planner/tierChips'
import { conversionsFor, deriveChips, type TierModel } from '../src/shared/planner/tierWeights'
import type { PlanSlotId } from '../src/shared/planner/types'
import type { ZoneLootDrop, ZoneLootMob, ZoneLootSection } from '../src/shared/zoneLoot'

// ---- the ranking -------------------------------------------------------------------------------

function drop(name: string, over: Partial<ZoneLootDrop> = {}): ZoneLootDrop {
  return { name, key: name.toLowerCase(), stats: [], magic: false, ...over }
}

function mob(name: string, section: ZoneLootSection, drops: ZoneLootDrop[], hi: number | null = 50): ZoneLootMob {
  return { key: name.toLowerCase(), name, aliases: [], level: hi === null ? '' : String(hi), lo: hi, hi, section, outOfEra: false, drops }
}

const NONE: LootHereLookups = { upgrade: () => undefined, wished: new Set() }

function lookups(over: Partial<LootHereLookups> & { gains?: Record<string, number> } = {}): LootHereLookups {
  const gains = over.gains ?? {}
  return { ...NONE, ...over, upgrade: (key) => (gains[key] === undefined ? undefined : { gain: gains[key], slot: 'Chest' }) }
}

const ZONE: ZoneLootMob[] = [
  mob('Trakanon', 'raid', [drop('Trakanon Tooth', { magic: true }), drop('Velium Bar')], 65),
  mob('Lord Gimblax', 'rare', [drop('Shiny Brass Idol', { magic: true }), drop('Sarnak Cloak', { magic: true, slot: 'BACK' }), drop('Cracked Bone')], 55),
  mob('a sarnak crusader', 'trash', [drop('Sarnak Cloak', { magic: true, slot: 'BACK' }), drop('Rusty Sword', { magic: true }), drop('Cracked Bone')], 48),
  mob('Old Ghost', 'rare', [drop('Ghostly Shroud', { magic: true, slot: 'CHEST' })], 40)
]

test('an upgrade leads, the biggest gain first, with every mob that drops it, named before trash', () => {
  const lh = buildLootHere(ZONE, () => true, lookups({ gains: { 'sarnak cloak': 4.2, 'ghostly shroud': 9.5 } }))
  assert.deepEqual(lh.upgrades.map((r) => r.name), ['Ghostly Shroud', 'Sarnak Cloak'])
  assert.deepEqual(lh.upgrades[1].mobs.map((m) => m.name), ['Lord Gimblax', 'a sarnak crusader'])
  assert.equal(lh.upgrades[1].slot, 'BACK')
})

test('an item is in the first section it qualifies for, with all its marks on its row', () => {
  const lh = buildLootHere(ZONE, () => true, lookups({ gains: { 'sarnak cloak': 4.2 }, wished: new Set(['sarnak cloak', 'cracked bone']) }))
  assert.deepEqual(lh.upgrades.map((r) => r.name), ['Sarnak Cloak'])
  assert.equal(lh.upgrades[0].marks.wish, true, 'the wish mark rides on the upgrade row')
  assert.deepEqual(lh.lists.map((r) => r.name), ['Cracked Bone'], 'not repeated under On your lists')
  assert.ok(!lh.notable.some((r) => r.name === 'Sarnak Cloak'), 'nor under Notable')
})

test('On your lists: the wish list, then quest, then collection, by name within each', () => {
  const lh = buildLootHere(ZONE, () => true, lookups({ wished: new Set(['velium bar']), quest: new Set(['cracked bone', 'trakanon tooth']), collection: new Set(['rusty sword']) }))
  assert.deepEqual(lh.lists.map((r) => r.name), ['Velium Bar', 'Cracked Bone', 'Trakanon Tooth', 'Rusty Sword'])
})

test('Notable is the stated rule: a magic item of a raid or named mob; raid first, then the highest dropper', () => {
  const lh = buildLootHere(ZONE, () => true, NONE)
  assert.deepEqual(lh.notable.map((r) => [r.name, r.notable]), [
    ['Trakanon Tooth', 'raid'],
    ['Sarnak Cloak', 'named'],
    ['Shiny Brass Idol', 'named'],
    ['Ghostly Shroud', 'named']
  ])
  assert.ok(!lh.notable.some((r) => r.name === 'Rusty Sword'), 'a magic item only trash drops is not notable')
  assert.ok(!lh.notable.some((r) => r.name === 'Velium Bar'), 'a plain raid drop is not notable')
  assert.equal(notableOf({ magic: true }, [{ section: 'ph' }]), undefined)
})

test('a drop only hidden mobs carry is off the list and counted once; one an in-era mob carries stays', () => {
  const lh = buildLootHere(ZONE, (m) => m.name !== 'a sarnak crusader' && m.name !== 'Trakanon', NONE)
  assert.equal(lh.hidden, 3, 'Rusty Sword, Trakanon Tooth, Velium Bar')
  assert.ok(lh.notable.some((r) => r.name === 'Sarnak Cloak'), 'Lord Gimblax still drops it')
  assert.deepEqual(lh.notable.find((r) => r.name === 'Sarnak Cloak')?.mobs.map((m) => m.name), ['Lord Gimblax'])
})

test('each mob knows the best upgrade it drops (the mob list marker), and marks are kept by item key', () => {
  const lh = buildLootHere(ZONE, () => true, lookups({ gains: { 'sarnak cloak': 4.2, 'rusty sword': 7 }, wished: new Set(['velium bar']) }))
  assert.deepEqual(lh.mobUpgrade.get('a sarnak crusader'), { item: 'Rusty Sword', upgrade: { gain: 7, slot: 'Chest' } })
  assert.equal(lh.mobUpgrade.get('lord gimblax')?.item, 'Sarnak Cloak')
  assert.equal(lh.mobUpgrade.get('old ghost'), undefined)
  assert.equal(lh.marks.get('velium bar')?.wish, true)
  assert.equal(lh.marks.get('cracked bone'), undefined, 'an item with no mark has no entry')
})

test('marksOf asks each lookup by key; an empty answer has no fields', () => {
  assert.deepEqual(marksOf('x', 'X', NONE), {})
  const up: LootUpgrade = { gain: 2, slot: 'Back', worn: 'Old Cloak' }
  assert.deepEqual(marksOf('x', 'X', { upgrade: () => up, wished: new Set(['x']), quest: new Set(['x']), collection: new Set(['x']) }), { upgrade: up, wish: true, quest: true, collection: true })
  assert.equal(upgradeText(up), '+2.0 Back')
  assert.match(upgradeTitle('X', up), /2\.0 more than your Old Cloak \(Back\)/)
  assert.match(upgradeTitle('X', { gain: 1, slot: 'Back' }), /your empty Back slot/)
})

// ---- the upgrade: Best in slot's worn compare ------------------------------------------------------

function row(name: string, over: Partial<GearRow> = {}): GearRow {
  return { key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots: ['CHEST'], classes: [], races: ['ALL'], flags: [], quest: false, playerCrafted: false, stats: {}, effects: [], ...over }
}

function flatModel(): TierModel {
  const conv = conversionsFor([], 60)
  return { conv, melee: { level: 60, classes: [], ambidexterity: false }, units: Object.fromEntries(BOARD_STATS.map((c) => [c, 1])) as TierModel['units'], typicalBudget: new Map(), valuesOf: (it) => deriveChips(it, conv, 60) }
}

const SETUP: TierSetup = { board: { ...uniformBoard('Off'), STR: 'S' }, step: 4, split: false, caps: {} }

function askWith(worn: Partial<Record<PlanSlotId, GearRow>>, rows: GearRow[] = [], setup: TierSetup = SETUP): UpgradeAsk {
  const model = flatModel()
  const sheet = buildBisSheet({ rows, setup, model, classes: [] })
  return { cells: sheet.cells, wornIn: (c) => worn[c], opts: { setup, model, classes: [] } }
}

test('an item beats what is worn by its score in the cell less the worn score there', () => {
  const plate = row('Plate', { stats: { STR: 10 } })
  const rags = row('Rags', { stats: { STR: 4 } })
  const up = wornUpgrade(plate, askWith({ CHEST: rags }))
  assert.equal(up?.cell, 'CHEST')
  assert.equal(up?.worn, 'Rags')
  assert.ok(up !== undefined && up.gain > 0 && Math.abs(up.gain - (up.score - up.wornScore)) < 1e-6)
  assert.equal(wornUpgrade(rags, askWith({ CHEST: plate })), undefined, 'worse than worn: no upgrade')
  assert.equal(wornUpgrade(plate, askWith({ CHEST: plate })), undefined, 'the item worn there is no upgrade there')
})

test('a bare cell is an upgrade for anything that scores in it; a zero gain is not', () => {
  const up = wornUpgrade(row('Plate', { stats: { STR: 10 } }), askWith({}))
  assert.equal(up?.worn, undefined)
  assert.equal(up?.wornScore, 0)
  assert.equal(wornUpgrade(row('Paper', { stats: { INT: 50 } }), askWith({})), undefined, 'scores nothing on this board')
  assert.ok(MIN_GAIN > 0)
})

test('the best of the cells an item fits wins; Any cells and Ammo are never compared', () => {
  const ring = row('Ring', { slots: ['FINGER'], stats: { STR: 10 } })
  const up = wornUpgrade(ring, askWith({ FINGER: row('Good Ring', { slots: ['FINGER'], stats: { STR: 8 } }), FINGER2: row('Bad Ring', { slots: ['FINGER'], stats: { STR: 1 } }) }))
  assert.equal(up?.cell, 'FINGER2')
  assert.equal(up?.worn, 'Bad Ring')
  const arrow = row('Arrow', { slots: ['AMMO'], stats: { STR: 10 } })
  assert.equal(wornUpgrade(arrow, askWith({})), undefined, 'an Ammo item scores nothing (no worn stats count there)')
})

test('a two-hander in Primary is weighed against both hands worn', () => {
  const axe = row('Greataxe', { slots: ['PRIMARY'], skill: '2H Slashing', stats: { STR: 10 } })
  const main = row('Sword', { slots: ['PRIMARY'], skill: '1H Slashing', stats: { STR: 6 } })
  const off = row('Shield', { slots: ['SECONDARY'], stats: { STR: 6 } })
  assert.equal(wornUpgrade(axe, askWith({ PRIMARY: main, SECONDARY: off })), undefined, '10 against 6 + 6')
  assert.equal(wornUpgrade(axe, askWith({ PRIMARY: main }))?.cell, 'PRIMARY', '10 against 6 with a bare off hand')
})

test('an upgrade follows the sheet\'s own row gate: Obtainable, Owned only, classes and the excluded list hide it (coordinator, 2026-12-15)', () => {
  const plate = row('Plate', { stats: { STR: 10 } })
  const ask = askWith({})
  const open: SheetGate = { classes: [], deity: null }
  assert.equal(sheetUpgrade(plate, open, ask)?.cell, 'CHEST', 'nothing hides it: an upgrade')
  const beyond: SheetGate = { ...open, admit: (r) => r.key !== 'plate' }
  assert.equal(sheetUpgrade(plate, beyond, ask), undefined, 'Obtainable (the admit gate) refuses it: no upgrade')
  assert.equal(sheetUpgrade(plate, { ...beyond, held: new Map([['plate', 1]]) }, ask)?.cell, 'CHEST', 'a held copy passes the reach gate, as on the sheet')
  assert.equal(sheetUpgrade(plate, { ...open, owned: new Map() }, ask), undefined, 'Owned only and not held: no upgrade')
  assert.equal(sheetUpgrade(plate, { ...open, excluded: new Set(['plate']) }, ask), undefined, 'excluded: no upgrade')
  assert.equal(sheetUpgrade(row('Robe', { classes: ['WIZ'], stats: { STR: 10 } }), { ...open, classes: ['WAR'] }, ask), undefined, 'another class\'s item: no upgrade')
  assert.equal(sheetUpgrade(plate, { ...open, listed: () => false }, ask), undefined, 'a release the Era menu leaves out: no upgrade')
})

// ---- damage first (owner, 2026-12-15: "why is this saying this item is better than my fists?!") --------------------

/** His board's weapon lanes: the 1H ratio and the resists both on S. */
const RATIO_AND_RESISTS: TierSetup = { board: { ...uniformBoard('Off'), RATIO_1H: 'S', RATIO_2H: 'S', RESISTS: 'S' }, step: 4, split: false, caps: {} }
const HANDS: GearRow['slots'] = ['PRIMARY', 'SECONDARY']
// Both at +11 amplified as the slider scaled them on his sheet.
const WU = row("Wu's Fist of Mastery", { slots: HANDS, skill: 'Hand to Hand', classes: ['MNK'], stats: { DMG: 36, DELAY: 22, SV_VOID: 2 } })
const SKULL = row('Sarnak Skullsplitter', { slots: HANDS, skill: '1H Slashing', classes: ['WAR', 'RNG', 'SHD', 'BRD'], stats: { DMG: 27, DELAY: 26, SV_DISEASE: 19, SV_POISON: 19, SV_VOID: 13 } })

test('damage first: a lower-ratio weapon is no upgrade over the worn one, whatever its resists score (Skullsplitter against Wu)', () => {
  const ask = askWith({ PRIMARY: WU, SECONDARY: WU }, [], RATIO_AND_RESISTS)
  const off = ask.cells.find((c) => c.cell === 'SECONDARY')
  assert.ok(off !== undefined)
  // The case as reported: on points alone the Skullsplitter's resists outscore the Wu's off-hand ratio by a mile.
  assert.ok(cellScore(SKULL, 'SECONDARY', off, ask.opts).score > cellScore(WU, 'SECONDARY', off, ask.opts).score + 100)
  assert.equal(wornUpgrade(SKULL, ask), undefined, 'ratio 1.04 against 1.64 in either hand: the sheet ranks it below, so no upgrade')
  // The sheet itself, given both, keeps the Wu (his two, worn in both hands) in both hands: the hint and the sheet agree.
  const sheet = buildBisSheet({ rows: [WU, SKULL], setup: RATIO_AND_RESISTS, model: flatModel(), classes: [], held: new Map([[WU.key, 2]]) })
  assert.equal(sheet.cells.find((c) => c.cell === 'SECONDARY')?.pick?.row.name, "Wu's Fist of Mastery")
})

test('damage first: a better ratio is still an upgrade, and an empty hand takes anything that scores', () => {
  const ask = askWith({ PRIMARY: SKULL, SECONDARY: SKULL }, [], RATIO_AND_RESISTS)
  assert.equal(wornUpgrade(WU, ask), undefined, 'a better ratio with fewer points says no gain it cannot back (left out)')
  const plain = row('Plain Sword', { slots: HANDS, skill: '1H Slashing', stats: { DMG: 20, DELAY: 26 } })
  const up = wornUpgrade(WU, askWith({ PRIMARY: plain, SECONDARY: plain }, [], RATIO_AND_RESISTS))
  assert.ok(up !== undefined && up.gain > 0, 'better ratio and more points: an upgrade')
  assert.equal(wornUpgrade(SKULL, askWith({ PRIMARY: WU }, [], RATIO_AND_RESISTS))?.cell, 'SECONDARY', 'a bare off hand is an upgrade for any weapon')
})

test('damage first, two-hander: its ratio is weighed against the main hand plus the weighted off hand worn', () => {
  const ask = askWith({ PRIMARY: WU, SECONDARY: WU }, [], RATIO_AND_RESISTS)
  const resistAxe = row('Resist Axe', { slots: ['PRIMARY'], skill: '2H Slashing', stats: { DMG: 30, DELAY: 40, SV_FIRE: 50, SV_COLD: 50 } })
  assert.equal(wornUpgrade(resistAxe, ask), undefined, 'a slow two-hander does not beat two fists on ratio')
  const bigAxe = row('Big Axe', { slots: ['PRIMARY'], skill: '2H Slashing', stats: { DMG: 140, DELAY: 40 } })
  assert.equal(wornUpgrade(bigAxe, ask)?.cell, 'PRIMARY', 'one that does beats both hands')
})
