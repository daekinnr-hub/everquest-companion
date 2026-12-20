// THE SPELLBOOK'S COLUMNS PICKER (owner, 2026-12-17: "sure", to the Inventory tab's picker on the Spellbook). Pure
// model only (`spellbookColumns.ts`): the default set, the stored choice read back, Spell always drawn, the column that
// takes the room left. The picker on screen, its storage across a reload and the 1100 px fit are the e2e's
// (tests/e2e/spellbook-ownership.e2e.mts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_SPELLBOOK_COLUMNS,
  SPELLBOOK_COLUMNS,
  SPELLBOOK_COLUMNS_RESET,
  SPELLBOOK_COLUMN_LABEL,
  readSpellbookColumns,
  shownSpellbookColumns,
  spellbookFlexColumn
} from '../src/renderer/src/features/spells/spellbookColumns'

test('the default draws Spell, Classes, Kind, Line and Grants; the figures, Upgrade and Source wait in the picker', () => {
  assert.deepEqual(shownSpellbookColumns(null).map((c) => SPELLBOOK_COLUMN_LABEL[c]), ['Spell', 'Classes', 'Kind', 'Line', 'Grants'])
  const offered = SPELLBOOK_COLUMNS.filter((c) => !DEFAULT_SPELLBOOK_COLUMNS.includes(c)).map((c) => SPELLBOOK_COLUMN_LABEL[c])
  assert.deepEqual(offered, ['Dmg / heal', 'Mana', 'Cast', 'Lasts', 'Upgrade', 'Source'])
  assert.equal(SPELLBOOK_COLUMNS_RESET, 'Back to Classes, Kind, Line and Grants')
})

test('nothing stored, or nothing readable, is the default (null)', () => {
  assert.equal(readSpellbookColumns(null), null)
  assert.equal(readSpellbookColumns('not json'), null)
  assert.equal(readSpellbookColumns('{"level":true}'), null)
})

test('a stored choice comes back in table order, unknown ids dropped; an empty one is a choice', () => {
  assert.deepEqual(readSpellbookColumns(JSON.stringify(['source', 'mana', 'name', 'gone', 'level'])), ['level', 'mana', 'source'])
  assert.deepEqual(readSpellbookColumns('[]'), [])
  assert.deepEqual(shownSpellbookColumns([]), ['name'])
})

test('Spell is always drawn first, whatever is picked', () => {
  assert.deepEqual(shownSpellbookColumns(['source', 'mana']), ['name', 'mana', 'source'])
})

test('Grants takes the room left, else the next text column drawn, else Spell', () => {
  assert.equal(spellbookFlexColumn(shownSpellbookColumns(null)), 'grants')
  assert.equal(spellbookFlexColumn(shownSpellbookColumns(['line', 'mana'])), 'line')
  assert.equal(spellbookFlexColumn(shownSpellbookColumns(['level'])), 'level')
  assert.equal(spellbookFlexColumn(shownSpellbookColumns(['mana'])), 'name')
})
