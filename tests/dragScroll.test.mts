// Grab-the-background panning over a scroller (`lib/dragScroll.ts`, wired by `lib/useDragScroll.ts`; the Quests
// graph wears it, owner 2026-12-10): which presses are background, how far is a drag, where the scroll goes.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DRAG_SCROLL_SLOP_PX, DRAG_SCROLL_STOP, isBackgroundPress, pannedScroll, pastDragSlop, pressOnScrollbar, scrollsOn, stopsDragScroll, type PressNode } from '../src/renderer/src/lib/dragScroll'

/** A stand-in element: a tag, its attributes and its parent. */
function el(tagName: string, attrs: Record<string, string> = {}, parentElement: PressNode | null = null): PressNode {
  return { tagName, parentElement, getAttribute: (name) => attrs[name] ?? null }
}

// the Quests graph's shape: the pane, its sized canvas, a step box holding its button and Done box
const body = el('BODY')
const pane = el('DIV', { 'data-testid': 'quest-graph' }, body)
const canvas = el('DIV', {}, pane)
const stepBox = el('DIV', { ...DRAG_SCROLL_STOP }, canvas)
const stepButton = el('BUTTON', {}, stepBox)
const stepText = el('SPAN', {}, stepButton)
const doneCheck = el('INPUT', { type: 'checkbox' }, stepBox)
const nextBox = el('DIV', { ...DRAG_SCROLL_STOP }, canvas)
const nextLine = el('DIV', {}, nextBox)

test('a press on the pane itself or its empty canvas is background', () => {
  assert.equal(isBackgroundPress(pane, pane), true)
  assert.equal(isBackgroundPress(canvas, pane), true)
})

test('a press on a step box, its button, the text inside the button or its Done box never pans', () => {
  assert.equal(isBackgroundPress(stepBox, pane), false)
  assert.equal(isBackgroundPress(stepButton, pane), false)
  assert.equal(isBackgroundPress(stepText, pane), false)
  assert.equal(isBackgroundPress(doneCheck, pane), false)
})

test('a press on the plain text of a box marked as a stop never pans', () => {
  assert.equal(isBackgroundPress(nextLine, pane), false)
})

test('a press outside the surface (a hover card portaled to the body, the step panel) is not background', () => {
  const card = el('DIV', {}, body)
  assert.equal(isBackgroundPress(card, pane), false)
  assert.equal(isBackgroundPress(body, pane), false)
  assert.equal(isBackgroundPress(null, pane), false)
})

test('a control inside the canvas stops the pan, whatever its tag case (SVG tags are lower case)', () => {
  assert.equal(isBackgroundPress(el('a', {}, canvas), pane), false)
  assert.equal(isBackgroundPress(el('LABEL', {}, canvas), pane), false)
  assert.equal(isBackgroundPress(el('TEXTAREA', {}, canvas), pane), false)
})

test('an interactive role, editable text or a draggable element stops the pan; other attributes do not', () => {
  assert.equal(stopsDragScroll(el('DIV', { role: 'button' })), true)
  assert.equal(stopsDragScroll(el('SPAN', { role: 'checkbox' })), true)
  assert.equal(stopsDragScroll(el('DIV', { contenteditable: 'true' })), true)
  assert.equal(stopsDragScroll(el('DIV', { contenteditable: '' })), true)
  assert.equal(stopsDragScroll(el('DIV', { contenteditable: 'false' })), false)
  assert.equal(stopsDragScroll(el('DIV', { draggable: 'true' })), true)
  assert.equal(stopsDragScroll(el('DIV', { role: 'presentation' })), false)
  assert.equal(stopsDragScroll(el('svg', { 'aria-hidden': 'true' })), false)
})

test('a press on the surface scrollbar (below or right of the client box) is not a pan', () => {
  // a 600 x 300 pane with a 1 px border and a 15 px horizontal scrollbar: client box 598 x 283 at (1, 1)
  const box = { clientLeft: 1, clientTop: 1, clientWidth: 598, clientHeight: 283 }
  assert.equal(pressOnScrollbar(300, 150, box), false)
  assert.equal(pressOnScrollbar(300, 283, box), false)
  assert.equal(pressOnScrollbar(300, 284, box), true)
  assert.equal(pressOnScrollbar(300, 298, box), true)
  assert.equal(pressOnScrollbar(599, 150, box), true)
})

test('a press that travels under 4 px is a click; 4 px or more, in any direction, is a drag', () => {
  assert.equal(DRAG_SCROLL_SLOP_PX, 4)
  assert.equal(pastDragSlop(0, 0), false)
  assert.equal(pastDragSlop(3, 0), false)
  assert.equal(pastDragSlop(2, 2), false) // 2.83 px
  assert.equal(pastDragSlop(0, -3.9), false)
  assert.equal(pastDragSlop(4, 0), true)
  assert.equal(pastDragSlop(-3, 3), true) // 4.24 px
  assert.equal(pastDragSlop(0, 40), true)
})

test('the content follows the hand: dragging right or down scrolls back, left or up scrolls on', () => {
  assert.equal(pannedScroll(200, 50, 1000), 150)
  assert.equal(pannedScroll(200, -50, 1000), 250)
})

test('the scroll is held between 0 and the scroller maximum', () => {
  assert.equal(pannedScroll(20, 50, 1000), 0)
  assert.equal(pannedScroll(980, -50, 1000), 1000)
  // a scroller with nothing to scroll stays at 0
  assert.equal(pannedScroll(0, -50, 0), 0)
  assert.equal(pannedScroll(0, -50, -3), 0)
})

test('only auto, scroll or overlay overflow with more content than room scrolls on that axis', () => {
  assert.equal(scrollsOn('auto', 1200, 600), true)
  assert.equal(scrollsOn('scroll', 1200, 600), true)
  assert.equal(scrollsOn('overlay', 1200, 600), true)
  assert.equal(scrollsOn('auto', 600, 600), false)
  assert.equal(scrollsOn('hidden', 1200, 600), false)
  assert.equal(scrollsOn('visible', 1200, 600), false)
})
