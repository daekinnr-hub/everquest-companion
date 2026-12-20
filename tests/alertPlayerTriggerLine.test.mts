import test from 'node:test'
import assert from 'node:assert/strict'
import { playerTriggerLine, APP_SIGNAL_LABEL } from '../src/renderer/src/features/alerts/conditionDraft'

// UI review 2026-12-11: alert rows printed internal ids (`event:uncharm`, `app:bossDefeat`) under the name.
test('a bare event trigger shows no internal id', () => {
  assert.equal(playerTriggerLine({ type: 'event', kind: 'uncharm' } as never), null)
})
test('an app trigger shows its player label', () => {
  assert.equal(playerTriggerLine({ type: 'app', signal: 'bossDefeat' } as never), APP_SIGNAL_LABEL.bossDefeat)
})
test('an event filter shows the filter alone; a regex shows itself', () => {
  assert.equal(playerTriggerLine({ type: 'event', kind: 'buffExpired', where: { spell: 'Reckless Strength' } } as never), '{spell=Reckless Strength}')
  assert.equal(playerTriggerLine({ type: 'raw', regex: 'xyz' } as never), 'raw:/xyz/i')
})
test('a composite uses the same labels, not raw ids', () => {
  const t = { type: 'any', conditions: [{ type: 'app', signal: 'questComplete' }, { type: 'event', kind: 'uncharm' }] }
  assert.equal(playerTriggerLine(t as never), 'any(Quest completed, uncharm)')
})
