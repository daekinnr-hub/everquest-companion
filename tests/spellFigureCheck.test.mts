// WHERE A WIKI PAGE'S HITPOINT FIGURES DISAGREE WITH THE GAME'S FILE (src/shared/spellFigureCheck.ts;
// fork #13, owner 2026-11-30: "we need incorrect spell information to be in the wiki gaps tab also").
//
// THE CLAIM UNDER TEST: one row per field (per tick, once, duration; damage and heal apart) where
// the page and the client disagree at EVERY level from the gain level up, reported at the gain
// level; a page stating a curved spell at one level agrees; what the slots cannot state is left out.
// Rows are invented in the shapes of the spells they are named after: nothing from the game's file.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { SpellResistInfo, SpellResistTable } from '../src/shared/resistTypes'
import { spellFigureDisagreements, type FigureCheckSpell } from '../src/shared/spellFigureCheck'

const row = (id: number, extra: Partial<SpellResistInfo>): SpellResistInfo => ({
  id,
  axis: null,
  resistAdj: 0,
  castMs: 3000,
  targetType: 5,
  ...extra
})

const TABLE: SpellResistTable = {
  // Plague's shape: 97 + level a tick (cap 156) for 13 ticks, 144 once.
  'test pox': row(32, {
    hp: [
      { base: -97, max: 156, calc: 102, perTick: true },
      { base: -144, max: 144, calc: 100, perTick: false }
    ],
    hpDuration: { formula: 10, value: 13 }
  }),
  // Scourge's shape: 73 + level/2 a tick (cap 98) for 12 ticks, 58 once.
  'test scourge': row(31, {
    hp: [
      { base: -73, max: 98, calc: 101, perTick: true },
      { base: -58, max: 58, calc: 100, perTick: false }
    ],
    hpDuration: { formula: 10, value: 12 }
  }),
  // Odium's shape: a per-tick slot the page has no line for.
  'test odium': row(4093, { hp: [{ base: -217, max: 325, calc: 103, perTick: true }], hpDuration: { formula: 7, value: 5 } }),
  // A group heal: 1218 + 10 a level, cap 1818, once.
  'test word': row(1521, { targetType: 3, hp: [{ base: 1218, max: 1818, calc: 10, perTick: false }] }),
  // A DoT whose client duration is far shorter than the page's (Pyrocruor's shape).
  'test pyre': row(1617, { hp: [{ base: -40, max: 166, calc: 103, perTick: true }], hpDuration: { formula: 1, value: 8 } }),
  // A calc the reader does not model.
  'test splurt': row(1620, { hp: [{ base: 1, max: 0, calc: 4012, perTick: true }], hpDuration: { formula: 1, value: 16 } }),
  // A delayed heal the slots do not spell.
  'test bloom': row(74077, { targetType: 51, hp: [{ base: 90, max: 90, calc: 103, perTick: true }], hpDuration: { formula: 7, value: 4 } }),
  // A bard song: magnitudes agree, the durations are 2 against 3 ticks.
  'test chord': row(703, { song: true, hp: [{ base: -2, max: 0, calc: 100, perTick: true }], hpDuration: { formula: 5, value: 2 } }),
  // A lifetap: the page states the transfer from both ends, the client once.
  'test tap': row(1500, { targetType: 13, hp: [{ base: -80, max: 80, calc: 100, perTick: false }] })
}

const spell = (name: string, level: number, effects: string[], more: { durationMs?: number; targetType?: string } = {}): FigureCheckSpell => ({
  name,
  level,
  effects,
  ...more
})

const SPELLS: FigureCheckSpell[] = [
  spell('Test Pox', 49, ['Increase Disease Counter by 9', 'Decrease Hitpoints by 55 per tick', 'Decrease HP when cast by 60'], { durationMs: 78_000 }),
  spell('Test Scourge', 31, ['Decrease Hitpoints by 98 per tick', 'Decrease HP when cast by 58'], { durationMs: 72_000 }),
  spell('Test Odium', 43, ['Increase Curse Counter by 8'], { durationMs: 30_000 }),
  spell('Test Word', 57, ['Increase Hitpoints by 720 (L57) to 750 (L60)']),
  spell('Test Pyre', 58, ['Decrease Hitpoints by 156 per tick'], { durationMs: 114_000 }),
  spell('Test Splurt', 51, ['Decrease Hitpoints by 11 to 203 per tick for 17 ticks, increasing by 12 each tick.'], { durationMs: 102_000 }),
  spell('Test Bloom', 30, ['Increase Hitpoints by 90 per tick', 'Increase Hitpoints by 300 after 4 ticks'], { durationMs: 24_000 }),
  spell('Test Chord', 2, ['Decrease Hitpoints by 2 per tick'], { durationMs: 18_000 }),
  spell('Test Tap', 20, ['Decrease Hitpoints by 80', 'Increase Hitpoints by 80 (Self)'], { targetType: 'Lifetap' }),
  spell('Test Missing', 10, ['Decrease Hitpoints by 100'])
]

const ROWS = spellFigureDisagreements(SPELLS, TABLE)
const of = (name: string): string[] => ROWS.filter((r) => r.name === name).map((r) => `${r.field} ${String(r.wiki)}->${String(r.client)}`)

test('THE REPORT: Plague-shaped page, both lines wrong, reported at the gain level with the client id', () => {
  assert.deepEqual(
    ROWS.filter((r) => r.name === 'Test Pox'),
    [
      { name: 'Test Pox', field: 'damagePerTick', wiki: 55, client: 146, clientId: 32, level: 49 },
      { name: 'Test Pox', field: 'damageOnce', wiki: 60, client: 144, clientId: 32, level: 49 }
    ]
  )
})

test('a page stating a curved spell at one level agrees: Scourge says 98, the client reaches 98 at 50', () => {
  assert.deepEqual(of('Test Scourge'), [])
})

test('a field the client states and the page does not is listed with wiki null', () => {
  assert.deepEqual(of('Test Odium'), ['damagePerTick null->303'])
})

test('a heal ramp that misses the client at every level, and a duration far off', () => {
  assert.deepEqual(of('Test Word'), ['healOnce 720->1788'])
  // 40 + 2 x 58 = 156 a tick agrees; 19 ticks against the client's 8 does not.
  assert.deepEqual(of('Test Pyre'), ['durationSec 114->48'])
})

test('left out: an unread calc, a line that counts its own ticks, a song duration, a lifetap increase, no client row', () => {
  assert.deepEqual(of('Test Splurt'), [])
  assert.deepEqual(of('Test Bloom'), [])
  assert.deepEqual(of('Test Chord'), [])
  assert.deepEqual(of('Test Tap'), [])
  assert.deepEqual(of('Test Missing'), [])
})

test('sorted by name, then field in a fixed order', () => {
  assert.deepEqual(
    ROWS.map((r) => `${r.name}:${r.field}`),
    ['Test Odium:damagePerTick', 'Test Pox:damagePerTick', 'Test Pox:damageOnce', 'Test Pyre:durationSec', 'Test Word:healOnce']
  )
})

test('a max-HP buff fill on the page is not compared as a heal', () => {
  const table: SpellResistTable = { 'test aegis': row(1, { targetType: 51, hp: [{ base: 4, max: 0, calc: 100, perTick: true }], hpDuration: { formula: 3, value: 720 } }) }
  const aegis = spell('Test Aegis', 46, ['Increase Max Hitpoints by 225', 'Increase HP when cast by 225', 'Increase Hitpoints by 4 per tick'], { durationMs: 4_320_000 })
  assert.deepEqual(spellFigureDisagreements([aegis], table), [])
})

test('2026-12-11: a spell whose own name ends in a numeral is checked against its own row, not the family row', () => {
  const table: SpellResistTable = {
    cannibalize: row(265, { targetType: 6, hp: [{ base: -50, max: 50, calc: 100, perTick: false }] }),
    'cannibalize ii': row(754, { targetType: 6, hp: [{ base: -67, max: 67, calc: 100, perTick: false }] })
  }
  const two = spell('Cannibalize II', 38, ['Decrease Hitpoints by 67', 'Increase Mana by 50'])
  assert.deepEqual(spellFigureDisagreements([two], table), [])
  // A table with no row of its own (an older cache) still answers from the family row.
  const old: SpellResistTable = { cannibalize: table.cannibalize }
  assert.deepEqual(
    spellFigureDisagreements([two], old).map((r) => `${r.field} ${String(r.wiki)}->${String(r.client)}`),
    ['damageOnce 67->50']
  )
})
