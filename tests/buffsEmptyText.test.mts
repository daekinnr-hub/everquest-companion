import test from 'node:test'
import assert from 'node:assert/strict'
import { noBuffsText } from '../src/renderer/src/features/buffs/buffsEmptyText'

test('hidden permanent buffs are named, not denied', () => {
  assert.match(noBuffsText(3, 3, false), /3 permanent buffs are hidden/)
  assert.match(noBuffsText(1, 1, false), /1 permanent buff is hidden/)
})
test('it points at the permanent chip', () => {
  assert.match(noBuffsText(3, 3, false), /click "3 permanent" above/)
})
test('truly nothing up says no active buffs', () => {
  assert.equal(noBuffsText(0, 0, false), 'No active buffs.')
  assert.equal(noBuffsText(0, 0, true), 'No active buffs.')
})
