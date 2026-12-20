// NOTHING IS HIDDEN WITHOUT A WAY BACK, on the Best spells catalogue (owner, 2026-12-15, AGENTS.md "UI conventions").
//
// The catalogue is scoped to your classes by default. `otherClassesHidden` reads two engine answers to one question,
// every class and yours, and the catalogue says the difference as "N hidden: other classes · Show", Show being the
// scope toggle it already has. (The catalogue body itself does not load under node: SpellCard pulls the app shell.)

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { otherClassesHidden } from '../src/renderer/src/features/leveling/catalogueHidden'

const ok = (total: number): { total: number; spellTable: string } => ({ total, spellTable: 'ok' })

test('the count is what every class matches and your classes do not', () => {
  assert.equal(otherClassesHidden(true, ok(12), ok(40)), 28)
  // Switched to every class (Show), the list holds them all and the scope hides nothing.
  assert.equal(otherClassesHidden(false, ok(40), ok(40)), 0)
})

test('no answer yet, an unreadable table or a stale larger scoped total counts nothing', () => {
  assert.equal(otherClassesHidden(true, ok(12), null), 0)
  assert.equal(otherClassesHidden(true, null, ok(40)), 0)
  assert.equal(otherClassesHidden(true, { total: 0, spellTable: 'missing' }, { total: 0, spellTable: 'missing' }), 0)
  assert.equal(otherClassesHidden(true, ok(41), ok(40)), 0)
})
