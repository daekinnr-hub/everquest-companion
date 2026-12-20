// parseDurationMs, the one reader of a wiki duration string (src/shared/spellDuration.ts).
//
// A trailing parenthetical restates the duration in other units. The reader used to collect it
// as a second component and sum it, so three committed spells read twice their length and their
// buff timers ran twice as long as the spell (project review, 2026-12-07). The engine's port
// (eqlog spelldb passes.rs, parse_duration_ms) carries the same cases in its own unit test.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseDurationMs } from '../src/shared/spellDuration'
import spellsJson from '../src/main/data/spells.json' with { type: 'json' }

const RESTATED: [spell: string, text: string, ms: number][] = [
  ['Death Pact', '60 minutes (1 hour)', 3_600_000],
  ['Trepidation', '6 ticks (36 seconds)', 36_000],
  ["Elnerick's Entombment of Ice", '24 seconds (4 ticks)', 24_000]
]

test('a trailing parenthetical restates the duration and is not added to it', () => {
  for (const [, text, ms] of RESTATED) assert.equal(parseDurationMs(text), ms, text)
})

test('the forms around it read as before', () => {
  assert.equal(parseDurationMs('2 Min 30 Sec'), 150_000)
  assert.equal(parseDurationMs('27 minutes'), 1_620_000)
  assert.equal(parseDurationMs('2:24:00 (3:36:00)'), 8_640_000)
  assert.equal(parseDurationMs('4.4 minutes @L44 to 6.0 minutes @L60'), 360_000)
  assert.equal(parseDurationMs('Instant'), null)
})

test('the committed catalog rows carry the reader\'s number for the three restated durations', () => {
  const rows = (spellsJson as { spells: { name: string; durationText?: string; durationMs: number | null }[] }).spells
  for (const [spell, text, ms] of RESTATED) {
    const row = rows.find((s) => s.name === spell)
    assert.ok(row, spell)
    assert.equal(row.durationText, text, spell)
    assert.equal(row.durationMs, ms, spell)
  }
})
