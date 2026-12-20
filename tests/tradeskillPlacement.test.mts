// Where the workbench's recipe table opens (shared/tradeskillPlacement.ts): the next recipe whole in view
// with up to two context lines above it, and placed again when the scroller shrinks before the player
// scrolls. The 2026-12-08 measures: placed on a 166 px scroller (head 39), then left 142 px by the panel
// above, which put the next recipe 4 px under the bottom edge.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CONTEXT_LINES, anchorScrollTop, contextLinesThatFit, reanchorTop } from '../src/shared/tradeskillPlacement'

const ROW = 36
const TALL = { clientHeight: 166, head: 39 }
const SHORT = { clientHeight: 142, head: 39 }

/** Is line `line` whole inside the scroller at `top` (under the sticky head)? */
function wholeInView(line: number, top: number, box: { clientHeight: number; head: number }): boolean {
  const y = box.head + line * ROW - top
  return y >= box.head && y + ROW <= box.clientHeight
}

test('the context above the anchor is what fits: two on a tall scroller, one on a short one, none on the floor', () => {
  assert.equal(contextLinesThatFit({ clientHeight: 600, head: 39 }, ROW), CONTEXT_LINES)
  assert.equal(contextLinesThatFit(TALL, ROW), 2)
  assert.equal(contextLinesThatFit(SHORT, ROW), 1)
  assert.equal(contextLinesThatFit({ clientHeight: 60, head: 39 }, ROW), 0)
})

test('the table opens with the anchor whole in view, never above the top', () => {
  for (const box of [TALL, SHORT]) assert.ok(wholeInView(80, anchorScrollTop(80, box, ROW), box))
  assert.equal(anchorScrollTop(1, TALL, ROW), 0)
})

test('THE REPORT: a placement on the tall scroller hides the anchor once the scroller shrinks, and the re-placement shows it', () => {
  const top = anchorScrollTop(80, TALL, ROW)
  assert.equal(wholeInView(80, top, SHORT), false)
  const again = reanchorTop({ line: 80, top }, top, SHORT, ROW)
  assert.notEqual(again, null)
  assert.ok(wholeInView(80, again ?? -1, SHORT))
})

test('no re-placement once the player scrolled, or after Back put the table where it was left', () => {
  const top = anchorScrollTop(80, TALL, ROW)
  assert.equal(reanchorTop({ line: 80, top }, top + 10, SHORT, ROW), null)
  assert.equal(reanchorTop(null, top, SHORT, ROW), null)
})

test("the re-placement keeps the placement's own line, so a level that rose since moves the marks, not the scroll", () => {
  const top = anchorScrollTop(80, TALL, ROW)
  assert.equal(reanchorTop({ line: 80, top }, top, SHORT, ROW), anchorScrollTop(80, SHORT, ROW))
})
