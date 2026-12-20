// A Zone & loot lens counts every picked class's mana stat (both when none is picked), as the BiS
// sheet's conversionsFor does.
import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultBoard } from '../src/shared/planner/tierDefaults'
import { statChip, tierLens } from '../src/shared/zoneLootStats'

test('tierLens counts every picked class mana stat, both when none is picked', () => {
  const m = (cl: ('CLR' | 'WIZ' | 'WAR')[], k: string) => statChip(k, tierLens(defaultBoard('classes', cl), cl, false))
  assert.deepEqual([m(['CLR', 'WIZ'], 'INT'), m(['CLR', 'WIZ'], 'WIS')], ['MANA_INT', 'MANA_WIS'])
  assert.deepEqual([m([], 'INT'), m([], 'WIS')], ['MANA_INT', 'MANA_WIS'])
  assert.deepEqual([m(['WIZ'], 'WIS'), m(['WAR'], 'INT')], [null, null], 'one class ignores the other stat')
})
