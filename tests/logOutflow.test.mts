// AO1 (owner 2026-12-07): the log lines that show copies leaving between two inventory exports. main/inventory/logOutflow.ts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { outflowFromText } from '../src/main/inventory/logOutflow'
import { parseEqTimestamp } from '../src/shared/spellKey'

const T = (s: string): number => parseEqTimestamp(s)
const LOG = [
  '[Sun Dec 06 20:00:00 2026] You have entered Ak\'Anon.',
  '[Sun Dec 06 20:01:00 2026] You successfully destroyed 2 Minotaur Horn.',
  '[Sun Dec 06 20:02:00 2026] You offered 1 Red Dragon Scales to Tenal Redblade.',
  '[Sun Dec 06 20:03:00 2026] You receive 13 platinum 6 gold from Klok Esrek for the Opal(s).',
  '[Sun Dec 06 23:00:00 2026] You successfully destroyed 1 Opal.'
].join('\n')

test('destroys, offers and merchant sales inside the window count; outside it they do not', () => {
  const m = outflowFromText(LOG, false, T('Sun Dec 06 20:00:30 2026'), T('Sun Dec 06 21:00:00 2026'))
  assert.ok(m)
  assert.equal(m.get('minotaur horn'), 2)
  assert.equal(m.get('red dragon scales'), 1)
  assert.equal(m.get('opal'), 1)
})

test('a window starting before the oldest line read is not judged (null), unless the whole file was read', () => {
  assert.equal(outflowFromText(LOG, false, T('Sun Dec 06 19:00:00 2026'), T('Sun Dec 06 21:00:00 2026')), null)
  assert.ok(outflowFromText(LOG, true, T('Sun Dec 06 19:00:00 2026'), T('Sun Dec 06 21:00:00 2026')))
})
