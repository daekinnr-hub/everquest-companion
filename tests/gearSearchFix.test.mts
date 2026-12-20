// THE TYPO-FORGIVING GEAR SEARCH (owner, 2026-12-08: "sure, with a 'searched for <> instead'"):
// `shared/fuzzy.ts correctWords` swaps a typed word no item name holds for the nearest name word,
// and `gearFilter.ts gearSearchFix` re-runs the same filters with the corrected text. The view asks
// only when the typed text matched nothing, so exact results always win.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { GearRow } from '../src/shared/planner/gear'
import { MIN_CORRECT_LEN, correctWords, wordCounts } from '../src/shared/fuzzy'
import { DEFAULT_GEAR_FILTERS, correctedGearText, filterGearRows, gearSearchFix, type GearFilters } from '../src/renderer/src/features/gear/gearFilter'

function row(name: string, extra = ''): GearRow {
  return {
    key: name.toLowerCase(),
    name,
    searchKey: `${name} ${extra}`.toLowerCase(),
    slots: ['PRIMARY'],
    classes: [],
    races: ['ALL'],
    flags: [],
    quest: false,
    playerCrafted: false,
    stats: { AC: 5 },
    effects: []
  }
}

const ROWS: GearRow[] = [
  row('Imbued Fighters Staff', 'old sebilis a frenzied pox scarab'),
  row('Fighters Staff'),
  row('Cloak of Flames'),
  row('Bronze Short Sword'),
  row('Rusty Short Sword'),
  row('Bone Ring', 'lower guk')
]
const VOCAB = wordCounts(ROWS.map((r) => r.name))

function filters(text: string, over: Partial<GearFilters> = {}): GearFilters {
  return { ...DEFAULT_GEAR_FILTERS, eraOnly: false, text, ...over }
}

test("the owner's typo: \"imbured fighter\" finds Imbued Fighters Staff, saying what it searched for", () => {
  assert.equal(filterGearRows(ROWS, filters('imbured fighter')).length, 0, 'the typed text matches nothing')
  const fix = gearSearchFix(ROWS, filters('imbured fighter'))
  assert.ok(fix)
  assert.equal(fix.typed, 'imbured fighter')
  assert.equal(fix.text, 'imbued fighter')
  assert.deepEqual(
    fix.rows.map((r) => r.name),
    ['Imbued Fighters Staff']
  )
})

test('multi-word: each misspelt word is corrected, a known word is kept, the case is folded', () => {
  assert.deepEqual(correctWords(['clok', 'of', 'flmes'], VOCAB), ['cloak', 'of', 'flames'])
  assert.equal(gearSearchFix(ROWS, filters('Clok of Flmes'))?.text, 'cloak of flames')
  assert.deepEqual(correctWords(['rusty', 'shrot'], VOCAB), ['rusty', 'short'], 'a transposition is one edit')
})

test('exact results always win: a text that matches is never corrected', () => {
  assert.equal(correctWords(['imbued', 'fighter'], VOCAB), null, 'a prefix of a name word is known')
  assert.equal(gearSearchFix(ROWS, filters('sebilis')), null, 'a zone word in the search key is known, never swapped for a name word')
  assert.equal(correctedGearText('sebilis', VOCAB, (w) => ROWS.some((r) => r.searchKey.includes(w))), null)
})

test('no false positives on short words, odd tokens or far-off words', () => {
  assert.equal(MIN_CORRECT_LEN, 4)
  assert.equal(correctWords(['bon'], VOCAB), null, 'three letters: never corrected (bon is one edit from bone)')
  assert.equal(correctWords(['ofx'], VOCAB), null)
  assert.equal(correctWords(['zzzzzz'], VOCAB), null, 'nothing within the budget')
  assert.equal(correctWords(['v`zher'], VOCAB), null, 'a word with punctuation is left as typed')
  assert.equal(correctWords(['brick'], VOCAB), null, 'two edits on five letters is past the budget')
  assert.equal(gearSearchFix(ROWS, filters('')), null, 'no words, nothing to correct')
})

test('thresholds ride along as typed; the other filters still apply to the corrected text', () => {
  assert.equal(gearSearchFix(ROWS, filters('ac>=5 imbured'))?.text, 'ac>=5 imbued')
  assert.equal(gearSearchFix(ROWS, filters('ac>=50 imbured')), null, 'the corrected text matches nothing under the threshold: no suggestion')
  assert.equal(gearSearchFix(ROWS, filters('imbured', { slots: ['HEAD'] })), null, 'a slot pick still narrows')
})
