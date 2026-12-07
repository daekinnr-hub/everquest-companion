// levelingGuidePrefs.test.mts — a pick keeps the settings it did not change the same objects
// (src/shared/levelingGuidePrefs.ts), so the guide's memos hold and the log is not folded again on a
// view switch (owner, 2026-11-29: "VERY SLOW to change between level, gold, and motes").

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_GUIDE_PREFS } from '../src/shared/levelingGuide'
import { sanitizeGuidePrefs, sharePrefParts } from '../src/shared/levelingGuidePrefs'

const read = (o: object) => sanitizeGuidePrefs(JSON.parse(JSON.stringify({ ...DEFAULT_GUIDE_PREFS, ...o })))

test('a view switch keeps climbRanks, next and hidden the same objects', () => {
  const prev = read({ climbRanks: { pre: 2 }, hidden: ['Befallen'] })
  const next = sharePrefParts(prev, read({ climbRanks: { pre: 2 }, hidden: ['Befallen'], view: 'gold' }))
  assert.equal(next.view, 'gold')
  assert.equal(next.climbRanks, prev.climbRanks)
  assert.equal(next.next, prev.next)
  assert.equal(next.hidden, prev.hidden)
})

test('nothing changed: the previous settings themselves', () => {
  const prev = read({ climbRanks: { pre: 2 } })
  assert.equal(sharePrefParts(prev, read({ climbRanks: { pre: 2 } })), prev)
})

test('a changed part is the new one; the first read is taken as it is', () => {
  const prev = read({ climbRanks: { pre: 2 }, hidden: ['Befallen'] })
  const next = sharePrefParts(prev, read({ climbRanks: { pre: 3 }, hidden: ['Befallen', 'Lower Guk'] }))
  assert.deepEqual(next.climbRanks, { pre: 3 })
  assert.deepEqual(next.hidden, ['Befallen', 'Lower Guk'])
  assert.equal(next.next, prev.next)
  const first = read({})
  assert.equal(sharePrefParts(null, first), first)
})
