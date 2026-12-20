// What the app pushes the engine of the player's own spells_us.txt for the buff timers (2026-12-05):
// `[formula, cap]` per catalog spell, nothing for a song, nothing without the file.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clientBuffDurations, durationsForPush } from '../src/main/buffClientDurations'
import type { SpellResistInfo, SpellResistTable } from '../src/shared/resistTypes'

/** A table row with only the fields this reads; the rest of the shape is the resist estimator's. */
function row(extra: Partial<SpellResistInfo>): SpellResistInfo {
  return extra as SpellResistInfo
}

const TABLE: SpellResistTable = {
  'shield of lava': row({ durationFormula: 10, durationValue: 150 }),
  'kilvas skin of flame': row({ durationFormula: 9, durationValue: 140 }),
  'chords of dissonance': row({ durationFormula: 5, durationValue: 2, song: true }),
  'lava bolt': row({}),
  'a spell only the client has': row({ durationFormula: 3, durationValue: 270 })
}

test('every catalog spell the file states a formula for, as [formula, cap]', () => {
  const keys = ['shield of lava', 'kilvas skin of flame', 'lava bolt', 'not in the file']
  assert.deepEqual(clientBuffDurations(TABLE, keys), {
    'shield of lava': [10, 150],
    'kilvas skin of flame': [9, 140]
  })
})

test('a bard song keeps its page figure, so it is left out', () => {
  assert.deepEqual(clientBuffDurations(TABLE, ['chords of dissonance']), {})
})

test('only the catalog decides what is sent: a row the catalog lacks stays home', () => {
  assert.deepEqual(clientBuffDurations(TABLE, ['shield of lava']), { 'shield of lava': [10, 150] })
})

test('no file, or no table yet, sends nothing and the engine keeps the wiki durations', () => {
  assert.deepEqual(clientBuffDurations(null, ['shield of lava']), {})
})

// The push before an attach carries no formulas whether or not the table has loaded yet, so two
// launches with nothing changed key the engine's fold checkpoint the same (2026-12-15: the dev
// app's consecutive launches keyed differently when the table landed before one attach and after
// the other). The formulas go in every later push.
test('the push before an attach is the same with the table loaded or not', () => {
  const keys = ['shield of lava', 'kilvas skin of flame']
  assert.deepEqual(durationsForPush(TABLE, keys, true), durationsForPush(null, keys, true))
  assert.deepEqual(durationsForPush(TABLE, keys, true), {})
  assert.deepEqual(durationsForPush(TABLE, keys, false), clientBuffDurations(TABLE, keys))
})
