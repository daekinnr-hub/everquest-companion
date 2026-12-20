// What an effect DOES, from its spell page's effect lines (2026-12-17, a player relayed by the owner:
// search exalts "based on the focus type/thing"). `effectSummary` reads the lines, `buildSpellFacts`
// carries it as `spellDoes`, `effectOneLiner` leads with it, the Exaltations search box matches it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { effectOneLiner, effectSummary } from '../src/shared/planner/effectText'
import { buildSpellFacts } from '../src/main/planner/effectIndex'
import type { SpellEntry } from '../src/shared/types'

const spells = (JSON.parse(readFileSync(new URL('../src/main/data/spells.json', import.meta.url), 'utf8')) as { spells: SpellEntry[] }).spells
const linesOf = (name: string): string[] => spells.find((s) => s.name === name)?.effects ?? []

test('a damage-over-time focus says spell damage, DoTs only, and its level cap', () => {
  assert.equal(effectSummary(linesOf('Burning Affliction III')), 'Spell damage +20%, DoTs only (24s+), spells to L60')
})

test('mana cost, haste, healing, pet and resist focuses read in a player\'s words', () => {
  assert.equal(effectSummary(linesOf('Mana Preservation II')), 'Mana cost -10%, spells to L44')
  assert.equal(effectSummary(linesOf('Enhancement Haste II')), 'Spell haste +30%, buffs only (72s+), casts of 2s+, spells to L44')
  assert.equal(effectSummary(linesOf('Improved Healing III')), 'Healing +20%, instant only, spells to L60')
  assert.equal(effectSummary(linesOf('Summoning Haste III')), 'Spell haste +30%, pet summons only, spells to L60')
  assert.equal(effectSummary(linesOf('Cold Awareness IV')), 'Mana cost -5%, cold spells only, spells to L65')
})

test('a proc reads its own lines; an unread shape is kept; long dashes never reach the copy', () => {
  assert.equal(effectSummary(linesOf('Lifebite')), 'Hitpoints -42; Hitpoints +42 (Self)')
  assert.equal(effectSummary(['Pet Power Increase (10)']), 'Pet Power Increase (10)')
  assert.ok(!/[\u2013\u2014]/.test(effectSummary(['Focus \u2014 Spell Dmg: +1% to +15%'])))
  assert.equal(effectSummary(['A', 'B', 'C', 'D', 'E']), 'A; B; C, +2 more')
})

test('no lines, or limits alone, say nothing (law 1)', () => {
  assert.equal(effectSummary(undefined), '')
  assert.equal(effectSummary([]), '')
  assert.equal(effectSummary(['Limit Type: Detrimental']), '')
})

test('the spell facts carry the summary; a focus row leads with it alone, other kinds keep the header after it', () => {
  const facts = buildSpellFacts(spells)
  const burning = facts.get('burning affliction iii')
  assert.equal(burning?.spellDoes, 'Spell damage +20%, DoTs only (24s+), spells to L60')
  assert.equal(effectOneLiner({ ...burning, socket: 'focus' }), 'Spell damage +20%, DoTs only (24s+), spells to L60')
  const life = facts.get('lifebite')
  assert.equal(effectOneLiner({ ...life, socket: 'proc' }), 'Hitpoints -42; Hitpoints +42 (Self) · Detrimental · Lifetap · Instant')
  // A row with no summary reads exactly as before.
  assert.equal(effectOneLiner({ spellType: 'Beneficial', spellTarget: 'Self', spellDuration: '2:24:00' }), 'Beneficial · Self · 2:24:00')
})
