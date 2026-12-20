import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_HIDDEN_COLUMNS, hiddenColumnsOrDefault } from '../src/renderer/src/features/gear/gearPrefs'

test('never chose (nothing stored): the lighter default columns', () => {
  assert.deepEqual(hiddenColumnsOrDefault(null), DEFAULT_HIDDEN_COLUMNS)
  assert.ok(DEFAULT_HIDDEN_COLUMNS.length > 0)
})

test('a saved choice is kept exactly, including "nothing hidden"', () => {
  assert.deepEqual(hiddenColumnsOrDefault([]), [])
  assert.deepEqual(hiddenColumnsOrDefault(['slot']), ['slot'])
  assert.deepEqual(hiddenColumnsOrDefault(['classes', 'slot']), ['slot', 'classes'])
})

test('the stored form round-trips: setHidden writes the list as is (explicit [] = show all), an absent key = defaults', () => {
  // useGearPrefs.setHidden does writeJson(HIDDEN_KEY, next) and reads back through hiddenColumnsOrDefault(JSON.parse(raw)).
  const stored = JSON.parse(JSON.stringify([])) as unknown
  assert.deepEqual(hiddenColumnsOrDefault(stored), [])
  assert.deepEqual(hiddenColumnsOrDefault(JSON.parse(JSON.stringify(['source'])) as unknown), ['source'])
  assert.deepEqual(hiddenColumnsOrDefault(undefined), [...DEFAULT_HIDDEN_COLUMNS])
})

import { moreLabel } from '../src/renderer/src/components/chipTags'
test('moreLabel names the count and the folded items', () => {
  assert.equal(moreLabel(2, ['a', 'b']), '2 more: a, b')
})
