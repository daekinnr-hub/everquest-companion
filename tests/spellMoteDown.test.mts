// MOTE UP HIGHER SPELLS on the Suggested set (src/shared/spellMoteDown.ts, src/shared/spellSetSuggest.ts).
//
// The owner (2026-12-08, Rulers of Kunark): "fix the spells, it needs to look at spells that we could
// potentially mote up to upgrade (with a checkbox for 'include higher level spells moted down' said in a
// shorter more friendly way)".
//
// THE CLAIM UNDER TEST: with the box on, a spell above the level that an upgrade within today's cap makes
// usable now competes as if upgraded to that rank, through the same solvers and the same Lines rule, so
// at 50 a monk / shaman / warrior's Talisman gem goes to Talisman of Kragg (L55 at +10) instead of
// Talisman of Altuna (L40), labelled with the rank and motes. Nothing stated past level + 5 is ever
// offered. Off, the set is exactly today's.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildLevelUnlocks } from '../src/main/data/levelUnlocks'
import { moteDownInputs } from '../src/shared/spellMoteDown'
import { knownSpells, moteDownText, suggestSpellSet, suggestedSetText, type SuggestPaneKind } from '../src/shared/spellSetSuggest'

const REAL = buildLevelUnlocks()
const MSW = ['MNK', 'SHM', 'WAR'] as never
const KINDS: readonly SuggestPaneKind[] = ['buff', 'permanent', 'heal', 'damage']

test('on, at 50: Talisman of Kragg takes the Talisman gem at +10, Altuna is gone, the row says what it takes', () => {
  const s = suggestSpellSet(REAL, MSW, 50, { kind: 'buff', moteDown: true })
  const kragg = s.gems.find((g) => g.name === 'Talisman of Kragg')
  assert.ok(kragg, 'Kragg is suggested')
  assert.equal(kragg.needs?.rank, 10)
  assert.equal(kragg.level, 55, 'its stated level')
  assert.equal(kragg.loweredAt, 50, 'the level +10 brings it to')
  assert.ok(kragg.needs.motes > 0)
  assert.ok(!s.gems.some((g) => g.name === 'Talisman of Altuna'), 'the newer rung of the line replaces it')
  assert.ok(!kragg.why.includes('seen'), 'the needed rank is not called a rank the log saw')
  assert.equal(kragg.rank, undefined)
  assert.match(moteDownText(kragg.needs, 50), /^needs \+10 to use at 50 · \d+ mote points$/)
  const line = suggestedSetText(s, MSW, 50).split('\n').find((l) => l.includes('Talisman of Kragg')) ?? ''
  assert.ok(line.includes('Talisman of Kragg (L55 (50))') && line.includes('(needs +10 to use at 50 · '), line)
  const off = suggestSpellSet(REAL, MSW, 50, { kind: 'buff' })
  assert.ok(off.gems.some((g) => g.name === 'Talisman of Altuna'), 'off, Altuna as today')
  assert.ok(!off.gems.some((g) => g.name === 'Talisman of Kragg'))
})

test('Kragg is scored at +10: more HP than its stated 365', () => {
  const s = suggestSpellSet(REAL, MSW, 50, { kind: 'buff', moteDown: true })
  const hp = /HP \+(\d+)/.exec(s.gems.find((g) => g.name === 'Talisman of Kragg')?.why ?? '')
  assert.ok(hp !== null && Number(hp[1]) > 365, `read at its rank: ${hp?.[1] ?? 'none'}`)
})

test('nothing stated above level + 5 is ever a candidate, and only spells above the level need a rank', () => {
  for (const level of [30, 45, 50]) {
    const { needs, data } = moteDownInputs({ data: REAL, ranks: null, classes: MSW, level })
    assert.ok(needs.size > 0, `something in reach at ${String(level)}`)
    for (const [name, need] of needs) {
      const stated = Math.min(...(REAL.spells.find((s) => s.name === name)?.at ?? []).filter((p) => ['MNK', 'SHM', 'WAR'].includes(p.cls)).map((p) => p.level))
      assert.ok(stated > level && stated <= level + 5, `${name} stated ${String(stated)} at ${String(level)}`)
      assert.ok(need.rank >= 2 && need.rank <= 10 && need.level <= level)
    }
    for (const kind of KINDS) {
      for (const g of suggestSpellSet(REAL, MSW, level, { kind, moteDown: true }).gems) {
        assert.ok(g.level <= level + 5, `${g.name} (L${String(g.level)}) at ${String(level)}`)
        assert.equal(g.needs !== undefined, g.level > level, `${g.name}: a rank is needed only above the level`)
      }
    }
    assert.ok(data.spells.length === REAL.spells.length)
  }
})

test('off is exactly today', () => {
  for (const kind of KINDS) {
    const today = suggestSpellSet(REAL, MSW, 50, { kind })
    assert.deepEqual(suggestSpellSet(REAL, MSW, 50, { kind, moteDown: false }), today, `${kind}: off`)
  }
})

test('a seen rank counts: the motes run from it, and the spellbook mark is the usual one', () => {
  const ranks = { 'talisman of kragg': { key: 'talisman of kragg', name: 'Talisman of Kragg', rank: 4, merges: 1, firstAt: 1, lastAt: 1 } }
  const fresh = moteDownInputs({ data: REAL, ranks: null, classes: MSW, level: 50 }).needs.get('Talisman of Kragg')
  const held = moteDownInputs({ data: REAL, ranks, classes: MSW, level: 50 }).needs.get('Talisman of Kragg')
  assert.ok(fresh && held && held.rank === 10 && held.motes < fresh.motes)
  // Known spells come from the real evidence: a Kragg the log never saw is marked like any other gem.
  const known = knownSpells({ log: { memorized: ['Talisman of Altuna'], sets: {} } as never })
  const kragg = suggestSpellSet(REAL, MSW, 50, { kind: 'buff', moteDown: true, known }).gems.find((g) => g.name === 'Talisman of Kragg')
  assert.equal(kragg?.seen, false)
})
