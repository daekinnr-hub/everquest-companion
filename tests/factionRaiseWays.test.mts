// The ways to raise a faction and the switch over them (src/shared/factionRaiseWays.ts). Owner, 2026-12-04:
// "B with a BOTH or ALL option (if we end up with a 3rd way to raise factions in the future? perhaps
// purchasable things in the shop?)". Each way a button with its count; All draws every way in order. Since
// 2026-12-07 "Best ways" (the quests and kills on one list) leads the switch and is the default (owner: "ways to max
// was confusing me because it was above the ALL | QUEST | KILL"); a stored choice the tab no longer has reads as it.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_RAISE_VIEW, RAISE_WAYS, raiseSegments, sanitizeRaiseView, waysIn } from '../src/shared/factionRaiseWays'

test('the switch: Best ways first, then All, then each way with its count (none while a list loads)', () => {
  assert.deepEqual(raiseSegments({ quests: 8, kills: 89 }), [
    { view: 'best', label: 'Best ways', count: null },
    { view: 'all', label: 'All', count: null },
    { view: 'quests', label: 'Quests', count: 8 },
    { view: 'kills', label: 'Kills', count: 89 }
  ])
  assert.equal(raiseSegments({ quests: 0, kills: null })[3]?.count, null)
})

test('All draws every way, in the list\'s order; one way draws itself', () => {
  assert.deepEqual(waysIn('all'), RAISE_WAYS)
  assert.deepEqual(waysIn('kills'), ['kills'])
  assert.deepEqual(waysIn('quests'), ['quests'])
  assert.deepEqual(waysIn('best'), [], 'Best ways draws its own list, no section')
})

test('the default is Best ways, and a stored choice the tab no longer has reads as it', () => {
  assert.equal(DEFAULT_RAISE_VIEW, 'best')
  assert.equal(sanitizeRaiseView('best'), 'best')
  assert.equal(sanitizeRaiseView('kills'), 'kills')
  assert.equal(sanitizeRaiseView('quests'), 'quests')
  assert.equal(sanitizeRaiseView('all'), 'all')
  for (const raw of ['shop', '', null, undefined, 3, { view: 'kills' }]) assert.equal(sanitizeRaiseView(raw), 'best', String(raw))
})

test('a new way is one more entry: the switch and All pick it up with no other change', () => {
  // The list is what both read: every way in RAISE_WAYS has a button after All and a section under All.
  const segs = raiseSegments(Object.fromEntries(RAISE_WAYS.map((w) => [w, 1])) as Record<(typeof RAISE_WAYS)[number], number>)
  assert.deepEqual(segs.slice(2).map((s) => s.view), [...RAISE_WAYS])
  assert.equal(segs.length, RAISE_WAYS.length + 2)
})
