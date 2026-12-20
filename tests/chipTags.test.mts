import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pickerPlaceholder, splitTags } from '../src/renderer/src/components/chipTags'

test('splitTags: up to the limit all show, beyond it the rest roll into +N', () => {
  assert.deepEqual(splitTags(0), { shown: 0, hidden: 0 })
  assert.deepEqual(splitTags(2), { shown: 2, hidden: 0 })
  assert.deepEqual(splitTags(5), { shown: 2, hidden: 3 })
  assert.deepEqual(splitTags(5, 1), { shown: 1, hidden: 4 })
})

test('pickerPlaceholder: hidden once something is picked', () => {
  assert.equal(pickerPlaceholder(0, 'every class'), 'every class')
  assert.equal(pickerPlaceholder(1, 'every class'), undefined)
})
