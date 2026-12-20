// itemIconBox — the item icon's box (lib/ItemIcon.tsx): every list that names an item draws one
// (owner, 2026-12-15; requirements/item-icons-pack.md), sized to the row.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ITEM_ICON_DENSE_PX, ITEM_ICON_PX, itemIconSx } from '../src/renderer/src/lib/itemIconBox'

test('the default box is the Gear tab 22 px; a dense list draws a smaller one', () => {
  assert.equal(ITEM_ICON_PX, 22)
  assert.ok(ITEM_ICON_DENSE_PX < ITEM_ICON_PX)
})

test('a box is a square of its size that never shrinks', () => {
  assert.deepEqual(itemIconSx(18), { width: 18, height: 18, flexShrink: 0 })
})

test('an inline box sits centred on a line of text, not on its baseline', () => {
  const sx = itemIconSx(16, true)
  assert.equal(sx.width, 16)
  assert.equal(sx.height, 16)
  assert.equal(sx.display, 'inline-block')
  assert.equal(sx.verticalAlign, 'middle')
  assert.equal(sx.alignSelf, 'center')
})
