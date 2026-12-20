// A hovered box's own lines (owner, 2026-12-16: "hovering over an item should show incoming and outgoing connections
// highlighted, incoming maybe yellow or orange and outgoing green?"): questLinks.ts, which line is which and where the hover
// words go. What lights up on screen is tests/e2e/quest-earlier.e2e.mts.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { layoutQuestGraph } from '../src/shared/quests/questLayout'
import { questLinks, questTipPlace } from '../src/shared/quests/questLinks'

// a -> b -> d, c -> b, and the next quest after d
const G = { nodes: [{ key: 'd', kids: ['b'], col: 2 }, { key: 'b', kids: ['a', 'c'], col: 1 }, { key: 'a', kids: [], col: 0 }, { key: 'c', kids: [], col: 0 }], roots: ['d'], maxDepth: 2 }
const lay = layoutQuestGraph(G, { next: [{ page: 'N', from: ['d'], via: ['Q'] }] })
const links = questLinks(lay.edges)

test('lines into a box come from what it needs, lines out go to what it is for; direct ones only', () => {
  const b = links.get('b')
  assert.deepEqual([b?.into.map((e) => e.from), b?.out.map((e) => e.to)], [['a', 'c'], ['d']])
  assert.deepEqual(links.get('a')?.into, [])
  assert.deepEqual(links.get('d')?.out.map((e) => [e.to, e.kind]), [['used:N', 'usedBy']], 'the dashed line to a next quest counts')
  assert.deepEqual(links.get('used:N')?.into.map((e) => e.from), ['d'])
})

test('the hover words go to the side fewer of the box\'s lines head to, never over the box, inside the window', () => {
  const box = { left: 400, top: 300, right: 576, bottom: 366 }
  const tip = { w: 300, h: 80 }
  const win = { w: 1000, h: 800 }
  const line = (dy: number) => ({ from: 'x', to: 'y', x1: 0, y1: 0, x2: 10, y2: dy, kind: 'need' as const })
  const down = { into: [], out: [line(50)] }
  const up = { into: [], out: [line(-50)] }
  assert.deepEqual(questTipPlace(box, tip, down, win), { left: 338, top: 206, side: 'above' })
  assert.deepEqual(questTipPlace(box, tip, up, win), { left: 338, top: 380, side: 'below' })
  assert.equal(questTipPlace(box, tip, { into: [line(-50)], out: [] }, win).side, 'above', 'a line coming in from below')
  assert.equal(questTipPlace({ ...box, top: 40, bottom: 106 }, tip, down, win).side, 'below', 'no room above')
  assert.equal(questTipPlace({ ...box, left: 0, right: 176 }, tip, undefined, win).left, 4)
})
