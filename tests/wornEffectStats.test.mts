// WORN-EFFECT STATS COUNT (owner, 2026-12-14: "yes" to counting a worn effect's stats, e.g. Golem
// Plating's +12 AC, on the Character tab, Best in slot and the Plan, for gear and for worn exaltations).
// The reading is src/shared/planner/wornEffect.ts; the build is main's gearIndex.ts, the Character tab's
// is main's planner/wornSheet.ts.
//
// WHAT IS PINNED HERE:
//   1. The reader: a worn effect's stat lines become gear stats; the block's own copy of the same number
//      (Ragebringer's ATK 40 and haste 40%) is not counted twice; real items read from the committed data.
//   2. The Character tab: a worn AC effect adds its AC to the totals; two items with one effect count it
//      once; an exaltation in the Worn socket counts on that item (whole), an emptied socket gives none;
//      a spell the list lacks counts nothing and says so; Ammo counts nothing.
//   3. Best in slot and the Gear tab's BEST: the worn AC adds to the score; two picks with one effect
//      count it once in the total; a missing spell adds nothing.
//   4. The Plan: the worn stats count in a candidate's score, and not where an owned item elsewhere
//      already gives the same effect.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ClassAbbr } from '../src/shared/classCombo'
import type { ConBand } from '../src/shared/conBands'
import type { ItemStatBlock } from '../src/shared/itemStats'
import type { GearRow } from '../src/shared/planner/gear'
import { sumGear } from '../src/shared/characterSheet'
import { buildBisSheet, cellScore } from '../src/shared/planner/bisSheet'
import { BOARD_STATS, uniformBoard, type Tier, type TierChip, type TierSetup } from '../src/shared/planner/tierChips'
import { conversionsFor, deriveChips, tierScore, type TierModel } from '../src/shared/planner/tierWeights'
import { candidatePool, ownedWornOf, wornHeldOutside, type PlanCorpora } from '../src/shared/planner/progressionPlan'
import { gearWornOf, statsWithWorn, withWornSocket, wornLine, wornRepeats, wornSource, wornStats } from '../src/shared/planner/wornEffect'
import { zoneLevelKey } from '../src/shared/planner/zoneLevels'
import { buildGearIndex } from '../src/main/planner/gearIndex'
import { committedSpellLines } from '../src/main/planner/spellLines'
import { sheetWornEffect } from '../src/main/planner/wornSheet'
import itemsJson from '../src/main/data/items.json' with { type: 'json' }
import type { ItemDbFile } from '../src/main/itemsDb'

// The owner's example (Salvaged Golem Plating's "Golem Plating") is not on the wiki's spell list yet, so it
// is a fixture here; the rest are the committed spell lines.
const GOLEM = ['Increase AC by 12']
const LINES: Record<string, readonly string[]> = {
  'Golem Plating': GOLEM,
  'Aura of Battle': ['Increase Hitpoints by 2 per tick', 'Increase ATK by 10'],
  'Seething Fury': ['Increase Attack Speed by 40%', 'Increase AC by 9', 'Increase ATK by 40']
}
const linesOf = (name: string): readonly string[] | undefined => LINES[name]

function row(name: string, over: Partial<GearRow> = {}): GearRow {
  return { key: name.toLowerCase(), name, searchKey: name.toLowerCase(), slots: ['CHEST'], classes: [], races: ['ALL'], flags: [], quest: false, playerCrafted: false, stats: { STR: 5 }, effects: [], ...over }
}

function block(over: Partial<ItemStatBlock> = {}): ItemStatBlock {
  return { flags: [], stats: [{ key: 'STR', value: '+5' }], saves: [], effects: [], exaltationSlots: [], extras: [], ac: 10, ...over }
}

// ---- 1. the reader -----------------------------------------------------------------------------

test('a worn effect reads as gear stats; the block showing the same number is not counted twice', () => {
  assert.deepEqual(wornStats(GOLEM, 1), { AC: 12 })
  // Ragebringer states ATTACK +40 and HASTE 40% in its block: Seething Fury's own ATK and haste.
  const rage = gearWornOf('Seething Fury', LINES['Seething Fury'], { ATTACK: 40, HASTE: 40, STR: 20 }, 1)
  assert.deepEqual(rage.stats, { AC: 9 })
  assert.deepEqual(rage.same, ['HASTE', 'ATTACK'])
  assert.equal(wornLine(rage), "Worn: Seething Fury +9 AC; +40% haste, +40 ATK already in the item's stats")
  // A spell the list does not have counts nothing and says so.
  const keras = gearWornOf('Rage of Keras', undefined, {}, 1)
  assert.equal(keras.stats, undefined)
  assert.deepEqual(statsWithWorn({ stats: { STR: 5 }, worn: keras }), { STR: 5 })
  assert.equal(wornLine(keras), 'Worn: Rage of Keras (effect not known, counts nothing)')
  // A sight effect is known and adds nothing: no line.
  assert.equal(wornLine(gearWornOf('Serpent Sight', ['Infravision(1)'], {}, 1)), undefined)
})

test('haste: the higher of the item and its worn effect, never added', () => {
  const r = row('Hasty', { stats: { HASTE: 21, AC: 5 }, worn: { name: 'Blessing of the Grove', stats: { HASTE: 40, AC: 30 } } })
  assert.deepEqual(statsWithWorn(r), { HASTE: 40, AC: 35 })
})

test('one effect, once: the highest rank of a family counts, then the larger', () => {
  const s = (name: string, n: number): ReturnType<typeof wornSource> => wornSource({ name, stats: { MANA_REGEN: n } })
  assert.deepEqual([...wornRepeats([s('Flowing Thought I', 1), s('Flowing Thought II', 2), undefined, s('Aura of Battle', 10)])], [0])
  assert.deepEqual([...wornRepeats([s('Endure Poison', 16), s('Endure Poison', 20)])], [0])
})

test('the committed data: real items carry their worn effect read off the committed spell list', () => {
  const index = buildGearIndex(itemsJson as unknown as ItemDbFile)
  const by = (name: string): GearRow | undefined => index.rows.find((r) => r.name === name)
  // Seething Fury's AC in the game window's numbers (spellAcUnits.json: client 30 / 4 = 7; the wiki writes 9).
  assert.deepEqual(by('Ragebringer')?.worn, { name: 'Seething Fury', stats: { AC: 7 }, all: { HASTE: 40, AC: 7, ATTACK: 40 }, same: ['HASTE', 'ATTACK'] })
  assert.deepEqual(by('Silver Mask of the Slayer')?.worn, { name: 'Aura of Battle', stats: { ATTACK: 10, HP_REGEN: 2 } })
  assert.deepEqual(by('Blade of Tactics')?.worn?.stats, { DEX: 40, AC: 10 })
  // Swamp Leather Leggings state the effect's level (18): the ramp's top; the sleeves state none: its low end.
  assert.deepEqual(by('Swamp Leather Leggings')?.worn?.stats, { SV_POISON: 20 })
  assert.deepEqual(by('Swamp Leather Sleeves')?.worn?.stats, { SV_POISON: 16 })
  assert.deepEqual(by('Kerasian Axe of Ire')?.worn, { name: 'Rage of Keras' }, 'not on the spell list: counts nothing')
  assert.equal(index.stats.wornStatRows, index.rows.filter((r) => Object.keys(r.worn?.stats ?? {}).length > 0).length)
  assert.ok(index.stats.wornStatRows >= 20, `only ${String(index.stats.wornStatRows)} rows with worn stats`)
  assert.equal(committedSpellLines('Golem Plating'), undefined, "the owner's example is not on the wiki spell list yet")
})

// ---- 2. the Character tab ----------------------------------------------------------------------

const PLATING_ITEM = block({ effects: [{ kind: 'worn', name: 'Golem Plating' }] })

test('Character tab: a worn AC effect adds its AC to the totals, and the panel lists it', () => {
  const effect = sheetWornEffect(PLATING_ITEM, undefined, () => undefined, linesOf)
  assert.deepEqual(effect, { name: 'Golem Plating', stats: { AC: 12 } })
  const totals = sumGear([{ block: PLATING_ITEM, item: 'Plated Vest', wornEffect: effect }])
  assert.equal(totals.ac, 22, 'the vest AC 10 and its worn effect 12')
  assert.deepEqual(totals.worn, [{ item: 'Plated Vest', name: 'Golem Plating', text: '+12 AC', state: 'counted' }])
})

test('Character tab: two items with the same worn effect count it once', () => {
  const aura = block({ ac: 0, stats: [], effects: [{ kind: 'worn', name: 'Aura of Battle' }] })
  const e = sheetWornEffect(aura, undefined, () => undefined, linesOf)
  const totals = sumGear([
    { block: aura, item: 'Silver Mask of the Slayer', wornEffect: e },
    { block: aura, item: 'Belt of Dwarf Slaying', wornEffect: e }
  ])
  assert.equal(totals.stats.find((s) => s.label === 'Attack')?.total, 10)
  assert.deepEqual(totals.worn.map((w) => w.state), ['counted', 'repeat'])
})

test('Character tab: a worn exaltation counts on the item it is socketed in; an emptied socket gives none', () => {
  const host = block({ ac: 5, effects: [] })
  const exaltationBlock = (name: string): ItemStatBlock | undefined => (name === 'Salvaged Golem Plating' ? PLATING_ITEM : undefined)
  const socketed = sheetWornEffect(host, { name: 'Salvaged Golem Plating' }, exaltationBlock, linesOf)
  assert.deepEqual(socketed, { name: 'Golem Plating', stats: { AC: 12 }, exaltation: 'Salvaged Golem Plating' })
  assert.equal(sumGear([{ block: host, item: 'Breastplate', wornEffect: socketed }]).ac, 17)
  // The socket stated Empty: the item's own effect was taken out.
  assert.equal(sheetWornEffect(PLATING_ITEM, { name: null }, exaltationBlock, linesOf), undefined)
  // Ragebringer's own effect on another item counts whole: that item's block does not show ATK 40 and haste.
  const rage = block({ stats: [{ key: 'ATTACK', value: '+40' }, { key: 'HASTE', value: '40%' }], effects: [{ kind: 'worn', name: 'Seething Fury' }] })
  assert.deepEqual(sheetWornEffect(rage, undefined, () => undefined, linesOf)?.stats, { AC: 9 })
  assert.deepEqual(sheetWornEffect(host, { name: 'Ragebringer' }, () => rage, linesOf)?.stats, { HASTE: 40, AC: 9, ATTACK: 40 })
})

test('Character tab: a spell the list lacks counts nothing and says so; Ammo counts nothing', () => {
  const keras = block({ ac: 0, effects: [{ kind: 'worn', name: 'Rage of Keras' }] })
  const e = sheetWornEffect(keras, undefined, () => undefined, linesOf)
  const totals = sumGear([{ block: keras, item: 'Kerasian Axe of Ire', wornEffect: e }])
  assert.equal(totals.ac, 0)
  assert.deepEqual(totals.worn, [{ item: 'Kerasian Axe of Ire', name: 'Rage of Keras', text: '', state: 'unknown' }])
  const ammo = sumGear([{ block: PLATING_ITEM, item: 'Plated Arrow', ammo: true, wornEffect: { name: 'Golem Plating', stats: { AC: 12 } } }])
  assert.equal(ammo.ac, 0)
  assert.deepEqual(ammo.worn, [])
})

// ---- 3. Best in slot and the Gear tab's BEST -----------------------------------------------------

function setup(lanes: Partial<Record<TierChip, Tier>>): TierSetup {
  return { board: { ...uniformBoard('Off'), ...lanes }, step: 4, split: false, caps: {} }
}

/** Units of 1, so points read as lane weight x value (B 4). */
function flatModel(classes: readonly ClassAbbr[] = []): TierModel {
  const conv = conversionsFor(classes, 60)
  return { conv, melee: { level: 60, classes, ambidexterity: false }, units: Object.fromEntries(BOARD_STATS.map((c) => [c, 1])) as TierModel['units'], typicalBudget: new Map(), valuesOf: (it) => deriveChips(it, conv, 60) }
}

// Lore Item, so each is worn once (the Any slots host any item: without it a copy would fill them too).
const LORE = ['Lore Item']
const PLATED = row('Plated Vest', { flags: LORE, stats: { AC: 10 }, worn: { name: 'Golem Plating', stats: { AC: 12 } } })
const PLAIN = row('Plain Vest', { flags: LORE, stats: { AC: 10 } })

test('Best in slot and BEST: a worn AC effect adds its AC to the score', () => {
  const s = setup({ AC: 'B' })
  const model = flatModel()
  assert.equal(tierScore(PLAIN, { model, setup: s }), 40)
  assert.equal(tierScore(PLATED, { model, setup: s }), 88, 'AC 10 + 12 at B (4 a point)')
  assert.equal(cellScore(PLATED, 'CHEST', { otherHaste: 0 }, { model, setup: s, classes: [] }).score, 88)
  const sheet = buildBisSheet({ rows: [PLAIN, PLATED], setup: s, model, classes: [] })
  assert.equal(sheet.cells.find((c) => c.pick?.row.name === 'Plated Vest')?.pick?.score, 88)
  assert.equal(sheet.totals.AC, 32, 'the plain vest fills an Any slot: 10 + 22')
  // A spell the list lacks adds nothing.
  const unknown = row('Odd Vest', { stats: { AC: 10 }, worn: { name: 'Rage of Keras' } })
  assert.equal(tierScore(unknown, { model, setup: s }), 40)
})

const AURA = { name: 'Aura of Battle', stats: { ATTACK: 10, HP_REGEN: 2 } }
const MASK = row('Silver Mask of the Slayer', { flags: LORE, slots: ['FACE'], stats: { AC: 5 }, worn: AURA })
const BELT = row('Belt of Dwarf Slaying', { flags: LORE, slots: ['WAIST'], stats: { AC: 4 }, worn: AURA })

test('Best in slot: two picks with the same worn effect count it once, and the second pick is read without it', () => {
  const s = setup({ AC: 'B', ATTACK: 'B' })
  const model = flatModel()
  const sheet = buildBisSheet({ rows: [MASK, BELT], setup: s, model, classes: [] })
  const picks = sheet.cells.flatMap((c) => (c.pick === undefined ? [] : [c.pick]))
  assert.deepEqual(picks.map((p) => p.row.name).sort(), ['Belt of Dwarf Slaying', 'Silver Mask of the Slayer'], 'nothing else fits: both are worn')
  assert.equal(sheet.total, (5 + 4 + 10) * 4, 'AC 9 and the aura ATK 10 once, at B')
  assert.equal(sheet.totals.ATTACK, 10)
  assert.equal(picks.filter((p) => p.wornElsewhere === true).length, 1)
  // The repeat's card score is its own stats alone.
  const repeat = picks.find((p) => p.wornElsewhere === true)
  assert.equal(repeat?.score, (repeat?.row.stats.AC ?? 0) * 4)
})

test('Best in slot: a better item without the repeat wins the second cell over one whose effect is already counted', () => {
  const s = setup({ AC: 'B', ATTACK: 'B' })
  const sash = row('Plain Sash', { flags: LORE, slots: ['WAIST'], stats: { AC: 9 } })
  // Two big charms fill both Any slots, so the belt and the sash compete for Waist alone.
  const charms = [1, 2].map((n) => row(`Charm ${String(n)}`, { flags: LORE, slots: ['CHARM'], stats: { AC: 50 } }))
  const sheet = buildBisSheet({ rows: [MASK, BELT, sash, ...charms], setup: s, model: flatModel(), classes: [] })
  // Counted twice the belt would be 14 to the sash's 9; counted once it is 4.
  assert.equal(sheet.cells.find((c) => c.cell === 'WAIST')?.pick?.row.name, 'Plain Sash')
  assert.equal(sheet.total, (5 + 10 + 9 + 100) * 4)
})

test('a worn exaltation counts when it is in the item: the socket replaces the own effect, an empty one removes it', () => {
  const exaltation = row('Salvaged Golem Plating', { worn: { name: 'Golem Plating', stats: { AC: 12 } } })
  const host = row('Ragebringer', { stats: { ATTACK: 40, HASTE: 40 }, worn: { name: 'Seething Fury', stats: { AC: 9 }, all: { HASTE: 40, AC: 9, ATTACK: 40 }, same: ['HASTE', 'ATTACK'] } })
  assert.deepEqual(withWornSocket(host, exaltation).worn, { name: 'Golem Plating', stats: { AC: 12 } })
  assert.equal(withWornSocket(host, null).worn, undefined)
  assert.equal(withWornSocket(host, undefined), host)
  assert.deepEqual(withWornSocket(row('Host'), host).worn, { name: 'Seething Fury', stats: { HASTE: 40, AC: 9, ATTACK: 40 } }, 'moved, the whole effect counts')
})

// ---- 4. the Plan -------------------------------------------------------------------------------

const con = (me: number, mob: number): ConBand => (mob - me <= -6 ? 'trivial' : mob - me <= -1 ? 'safe' : mob - me <= 1 ? 'even' : 'risky')

function corpora(gear: GearRow[], over: Partial<PlanCorpora> = {}): PlanCorpora {
  return {
    gear,
    profiles: new Map([[zoneLevelKey('Crushbone'), { zone: 'Crushbone', low: 8, median: 12, sampled: 40 }]]),
    mobLevel: () => 14,
    con,
    owned: new Set(),
    ownedBestBySlot: new Map(),
    ...over
  }
}

const SCOPE = { classes: ['WAR'] as ClassAbbr[], role: 'tank' as const, eraOnly: false }
const dropped = (name: string, over: Partial<GearRow>): GearRow => row(name, { classes: ['WAR'], wikiSources: [{ mob: 'a young kobold', zone: 'Crushbone' }], ...over })

test('the Plan: the worn stats count in the score, and not where an owned item elsewhere gives the same effect', () => {
  const aura = { name: 'Aura of Battle', stats: { ATTACK: 10, HP_REGEN: 2 } }
  const belt = dropped('Belt of Dwarf Slaying', { slots: ['WAIST'], stats: { AC: 4 }, worn: aura })
  const bare = dropped('Bare Belt', { slots: ['WAIST'], stats: { AC: 4 } })
  const score = (c: PlanCorpora, name: string): number | undefined => candidatePool(SCOPE, c).find((p) => p.row.name === name)?.score
  const alone = corpora([belt, bare])
  assert.ok((score(alone, 'Belt of Dwarf Slaying') ?? 0) > (score(alone, 'Bare Belt') ?? 0), 'the aura counts')
  // The owner already wears the Silver Mask (FACE) with the same aura: in WAIST the belt's aura counts nothing.
  const mask = row('Silver Mask of the Slayer', { slots: ['FACE'], worn: aura })
  const owned = ownedWornOf([mask])
  assert.equal(wornHeldOutside(owned, belt, 'WAIST'), true)
  assert.equal(wornHeldOutside(owned, belt, 'FACE'), false, 'the mask\'s own slot: swapping it out loses the aura')
  const withMask = corpora([belt, bare], { ownedWorn: owned })
  assert.equal(score(withMask, 'Belt of Dwarf Slaying'), score(withMask, 'Bare Belt'))
})
