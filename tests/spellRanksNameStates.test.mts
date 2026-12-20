import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nameStatesRank, type ObservedSpellRankRow } from '../src/shared/spellRanks'

const row = (rank: number) => ({ key: 'x', name: 'x', rank, merges: 0, firstAt: 0, lastAt: 0 }) as ObservedSpellRankRow

test('nameStatesRank: a numeral that belongs to the spell name states no rank', () => {
  assert.equal(nameStatesRank('Burnout III', row(3)), false)
})

test('nameStatesRank: a genuinely ranked name still states its rank', () => {
  assert.equal(nameStatesRank('Burnout III X', row(10)), true)
  assert.equal(nameStatesRank('Burnout III X', row(11)), false)
})
