// Best in slot's aligned card grid (lib/gridHang.ts, lib/AlignedGrid.tsx): how far the open card hangs below
// its row, and which cards under it move down by that much.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { heldHang, trackCount } from '../src/renderer/src/lib/gridHang'

test('the open card hangs by what its open part needs past its row', () => {
  // Row 1: 90, 120 (open: 100 closed + 200 open part), 110, 95. Row height closed: 110 (card 2).
  const natural = [90, 300, 110, 95, 80, 85, 90, 70, 60]
  assert.deepEqual(heldHang(natural, 1, 200, 4), { hang: 190, below: [5] })
})

test('a row taller than the open card takes its open part first', () => {
  // Card 0 is 80 closed, opens to 130; the row is 150 tall (card 3): nothing hangs, nothing moves.
  assert.deepEqual(heldHang([130, 100, 90, 150, 70], 0, 50, 4), { hang: 0, below: [] })
  // …and opens to 180: it hangs 30 px, its column's cards under it move.
  assert.deepEqual(heldHang([180, 100, 90, 150, 70, 60, 50, 40, 30], 0, 100, 4), { hang: 30, below: [4, 8] })
})

test("the open card's own closed height counts for its row", () => {
  // The open card is the tallest closed (140): the row stays 140, and it hangs by its open part.
  assert.deepEqual(heldHang([240, 100, 90, 100, 70], 0, 100, 4), { hang: 100, below: [4] })
})

test('the last row and one column', () => {
  assert.deepEqual(heldHang([90, 90, 90, 90, 200], 4, 110, 4), { hang: 110, below: [] })
  assert.deepEqual(heldHang([50, 160, 70], 1, 100, 1), { hang: 100, below: [2] })
})

test('nothing open, or a key not in the list', () => {
  assert.deepEqual(heldHang([90, 90], -1, 0, 2), { hang: 0, below: [] })
  assert.deepEqual(heldHang([90, 90], 5, 0, 2), { hang: 0, below: [] })
})

test("the column count is the computed template's tracks", () => {
  assert.equal(trackCount('222px 222px 222px'), 3)
  assert.equal(trackCount('219.594px'), 1)
  assert.equal(trackCount('none'), 1)
  assert.equal(trackCount(''), 1)
})
