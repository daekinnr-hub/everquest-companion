import test from 'node:test'
import assert from 'node:assert/strict'
import { needsCaption } from '../src/renderer/src/features/factions/factionBestWays'

test('a race with no listed factions is not "0 of 0"', () => {
  assert.equal(needsCaption(0, 0), 'no factions listed yet')
  assert.equal(needsCaption(2, 3), 'needs 2 of 3 factions')
})
