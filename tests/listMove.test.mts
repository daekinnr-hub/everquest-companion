// ONE ENTRY OF AN ORDERED LIST MOVED (src/shared/listMove.ts), the pure half of
// lib/useChipReorder.ts: the wanted focus picks reorder by drag and by arrow keys (owner,
// 2026-12-17: "drag").

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { keyMoveTarget, moveItem } from '../src/shared/listMove'

test('a drop puts the entry at the index it was dropped on, the rest keep their order', () => {
  assert.deepEqual(moveItem(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd'])
  assert.deepEqual(moveItem(['a', 'b', 'c', 'd'], 3, 0), ['d', 'a', 'b', 'c'])
  assert.deepEqual(moveItem(['a', 'b', 'c'], 1, 1), ['a', 'b', 'c'])
})

test('out-of-range indexes clamp or change nothing, and the input is never mutated', () => {
  const list = ['a', 'b', 'c']
  assert.deepEqual(moveItem(list, 0, 99), ['b', 'c', 'a'])
  assert.deepEqual(moveItem(list, 5, 0), ['a', 'b', 'c'])
  assert.deepEqual(list, ['a', 'b', 'c'])
})

test('arrow keys move one place, Home and End to either end, nothing past an end', () => {
  assert.equal(keyMoveTarget('ArrowLeft', 2, 4), 1)
  assert.equal(keyMoveTarget('ArrowUp', 2, 4), 1)
  assert.equal(keyMoveTarget('ArrowRight', 2, 4), 3)
  assert.equal(keyMoveTarget('ArrowDown', 2, 4), 3)
  assert.equal(keyMoveTarget('Home', 2, 4), 0)
  assert.equal(keyMoveTarget('End', 1, 4), 3)
  assert.equal(keyMoveTarget('ArrowLeft', 0, 4), null)
  assert.equal(keyMoveTarget('ArrowRight', 3, 4), null)
  assert.equal(keyMoveTarget('Enter', 1, 4), null)
})
