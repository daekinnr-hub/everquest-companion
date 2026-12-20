import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseInventoryDump } from '../src/main/outputs/inventoryParse.ts'
import { carryAll } from '../src/shared/carryAll.ts'
import { carriedSpells, isSpellCopytextFilters, spellCopytextRows } from '../src/shared/spellCopytext.ts'

// Synthetic inventory rows use the graduated output format to exercise storage boundaries.
const dump = parseInventoryDump([
  'Location\tName\tID\tCount\tSlots',
  'General 1\tBackpack\t1\t1\t8',
  'General 1-Slot1\tSpell: Rune I\t2\t2\t0',
  'General 1-Slot2\tSpell: Rune II\t3\t1\t0',
  'General 2\tSpell: Rune I\t2\t1\t0',
  'Held\tSpell: Alpha\t4\t1\t0',
  'General 3\tSpell: Unknown\t5\t1\t0',
  'General 4\tSong: Melody\t6\t1\t0',
  'Bank1-Slot1\tSpell: Banked\t7\t1\t0',
  'SharedBank1\tSpell: Shared\t8\t1\t0',
  'Personal-Depot1\tSpell: Depot\t9\t1\t0',
  'Unclassified\tSpell: Elsewhere\t10\t1\t0',
  '',
  'OtherStorage\tName\tID\tCount\tSlots',
  'General 1\tSpell: Stored\t11\t1\t0',
  '',
  'KeyRing\tName\tID',
  'Equipment\tSpell: Keyring\t12'
].join('\n'))
const carried = carryAll(dump).rows
const spells = [
  { name: 'Alpha', classes: '* Cleric - Level 10 * Druid - Level 30' },
  { name: 'Rune I', classes: '* Enchanter - Level 4' },
  { name: 'Rune II', classes: '* Enchanter - Level 12' }
]

test('carried Spell scrolls are deduplicated and sorted; banks, depot, songs and other storage stay out', () => {
  const rows = spellCopytextRows(carried, spells, {})
  assert.deepEqual(rows.map(({ name, count }) => ({ name, count })), [
    { name: 'Alpha', count: 1 }, { name: 'Rune I', count: 3 },
    { name: 'Rune II', count: 1 }, { name: 'Unknown', count: 1 }
  ])
})

test('class and inclusive levels must match the same class row', () => {
  assert.equal(spellCopytextRows(carried, spells, { classes: ['CLR'], minLevel: 20 }).length, 0)
  assert.deepEqual(spellCopytextRows(carried, spells, { minLevel: 30, maxLevel: 30 }).map((r) => r.name), ['Alpha'])
  assert.deepEqual(spellCopytextRows(carried, spells, { classes: ['CLR'], maxLevel: 10 }).map((r) => r.name), ['Alpha'])
})

test('exact names preserve spell numerals and unknown class levels never satisfy a filter', () => {
  assert.deepEqual(spellCopytextRows(carried, spells, { classes: ['ENC'], minLevel: 12 }).map((r) => r.name), ['Rune II'])
  assert.deepEqual(spellCopytextRows(carried, [{ name: 'Rune', classes: '* Enchanter - Level 1' }], { classes: ['ENC'] }), [])
  assert.equal(spellCopytextRows(carried, spells, { minLevel: 1 }).some((r) => r.name === 'Unknown'), false)
  assert.equal(spellCopytextRows(carried, spells, {})[0].classLevels, 'CLR 10, DRU 30')
  assert.deepEqual(spellCopytextRows(carried, spells, { classes: ['CLR', 'ENC'] }).map((r) => r.name), ['Alpha', 'Rune I', 'Rune II'], 'several classes at once')
})

test("a spell the wiki lacks takes its classes from the player's own spell file; the wiki's come first", () => {
  assert.deepEqual(carriedSpells(carried).sort(), ['Alpha', 'Rune I', 'Rune II', 'Unknown'])
  const client = [{ name: 'Unknown', classes: 'SHM 44, ENC 60' }, { name: 'Alpha', classes: 'WIZ 1' }]
  const rows = spellCopytextRows(carried, spells, {}, client)
  assert.equal(rows.find((r) => r.name === 'Unknown')?.classLevels, 'ENC 60, SHM 44')
  assert.equal(rows.find((r) => r.name === 'Alpha')?.classLevels, 'CLR 10, DRU 30')
  assert.deepEqual(spellCopytextRows(carried, spells, { classes: ['ENC'], minLevel: 60 }, client).map((r) => r.name), ['Unknown'])
  assert.equal(spellCopytextRows(carried, [...spells, { name: 'Unknown', classes: 'No eligible class' }], {}, client).find((r) => r.name === 'Unknown')?.classLevels, 'ENC 60, SHM 44', 'a wiki page with no class')
})

test('IPC filters reject invalid shapes, classes and level ranges', () => {
  for (const value of [null, undefined, [], 'CLR', { classes: ['invalid'] }, { classes: 'CLR' }, { minLevel: '10' },
    { minLevel: 0 }, { minLevel: 1.5 }, { maxLevel: NaN }, { maxLevel: Infinity }, { minLevel: 20, maxLevel: 10 }]) {
    assert.equal(isSpellCopytextFilters(value), false)
  }
  for (const value of [{}, { classes: ['CLR', 'MAG'] }, { classes: [] }, { minLevel: 1 }, { minLevel: 10, maxLevel: 10 }]) {
    assert.equal(isSpellCopytextFilters(value), true)
  }
})

test('a scroll the game renamed keeps its classes, so the class filter finds it', () => {
  const scroll = carryAll(parseInventoryDump('Location\tName\tID\tCount\tSlots\nGeneral 1\tSpell: Circle of Skyfire Mountains\t1\t1\t0')).rows
  const rows = spellCopytextRows(scroll, [{ name: 'Wind of the North', classes: '* Druid - Level 39' }], { classes: ['DRU'] })
  assert.deepEqual(rows.map((r) => [r.name, r.classLevels]), [['Circle of Skyfire Mountains', 'DRU 39']])
})
