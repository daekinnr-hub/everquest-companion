// THE RESIST LABEL THROUGH THE PROFILE BUILDER (owner, 2026-12-13, review queue section 2,
// options A, B and D; docs/community/plans/2026-12-13-review-queue.md).
//
// The estimator's own suites pin the arithmetic (tests/resistModel.test.mts) and the copy
// (tests/resistRow.test.mts). This one drives `mobResistProfile`, the one builder the mob page and
// the con card both read, to pin what the two surfaces are handed: the hysteresis memory it keeps
// per cell (D), the count beside the word (B), and the `level unknown` cell (A).

import test from 'node:test'
import assert from 'node:assert/strict'
import { mobResistProfile, type ProfileDeps } from '../src/main/resist/profile'
import { conCardChips } from '../src/shared/conCard'
import { notableChips } from '../src/renderer/src/overlay/conCardRows'
import { provisional } from '../src/shared/resistModel'
import type { ResistRow } from '../src/shared/resistTypes'
import { SPELLS, blank } from './resistFixtures.mts'

function deps(rows: readonly ResistRow[], lastWord?: Map<string, boolean>, mobLevel: number | null = 50): ProfileDeps {
  return {
    rowsFor: () => [...rows],
    spells: () => SPELLS,
    levelOf: () => (mobLevel === null ? null : { level: mobLevel, lo: mobLevel, hi: mobLevel, from: 'con' }),
    viewerLevel: () => 50,
    unobservable: () => new Set<string>(),
    damageModes: () => new Map(),
    frozenAt: () => null,
    includeNpcCasters: () => true,
    spellStatus: () => ({ state: 'ok', path: '' }),
    newestWeek: () => undefined,
    lastWord,
  }
}

/** A thousand plain all-or-nothing casts at an even level: the plain spell lands about `lands`. */
function cell(lands: number, mobKey = 'a test mob'): ResistRow[] {
  const land = Math.round(1000 * lands)
  return [blank({ mobKey, spellKey: 'test hold', family: 'cast', resist: 1000 - land, land })]
}

function magic(rows: readonly ResistRow[], lastWord?: Map<string, boolean>): { tag: string | null; pPlain: number } {
  const axis = mobResistProfile('a test mob', deps(rows, lastWord)).axes.find((a) => a.axis === 'magic')
  assert.ok(axis)
  return { tag: axis.tag, pPlain: axis.benchmark?.pPlain ?? Number.NaN }
}

test('D: the builder remembers each cell\'s word, so a mob near the line stops flipping', () => {
  const memory = new Map<string, boolean>()
  // Lands about 45%: under the 50% line, so it becomes resistant.
  const first = magic(cell(0.45), memory)
  assert.ok(first.pPlain < 0.5, String(first.pPlain))
  assert.equal(first.tag, 'resistant')
  assert.equal(memory.get('a test mob|magic'), true, 'the word is remembered per mob and axis')
  // Lands about 60%: the old single line called this `normal`; already resistant, it stays.
  const middle = magic(cell(0.6), memory)
  assert.ok(middle.pPlain > 0.5 && middle.pPlain < 0.7, String(middle.pPlain))
  assert.equal(middle.tag, 'resistant')
  // Lands about 75%: over 70%, so it stops being resistant…
  assert.equal(magic(cell(0.75), memory).tag, 'normal')
  assert.equal(memory.get('a test mob|magic'), false)
  // …and dropping back to 60% does not turn it again: it takes under 50%.
  assert.equal(magic(cell(0.6), memory).tag, 'normal')
  assert.equal(magic(cell(0.45), memory).tag, 'resistant')
})

test('D: with no memory every read is a first sight, at the 50% line', () => {
  assert.equal(magic(cell(0.45)).tag, 'resistant')
  assert.equal(magic(cell(0.6)).tag, 'normal', 'a mob landing 60% is not resistant at first sight')
  // Another mob's memory is its own.
  const memory = new Map<string, boolean>([['another mob|magic', true]])
  assert.equal(magic(cell(0.6), memory).tag, 'normal')
})

test('B: the profile hands the surfaces the count and the provisional mark', () => {
  const rows = [blank({ spellKey: 'test hold', family: 'cast', resist: 5, land: 1 })]
  const axis = mobResistProfile('a test mob', deps(rows)).axes.find((a) => a.axis === 'magic')
  assert.ok(axis?.estimate)
  assert.deepEqual(axis.estimate.empirical, { total: 6, resisted: 5 }, '`5 of 6 resisted`')
  assert.equal(provisional(axis.nInformative), true, '`likely`: six casts is under eight')
  assert.ok(axis.tag === 'resistant' || axis.tag === 'very resistant', String(axis.tag))
  // The con card keeps it, from the first cast.
  const kept = notableChips(conCardChips(mobResistProfile('a test mob', deps(rows))))
  assert.deepEqual(kept.map((c) => [c.axis, c.from]), [['magic', 'benchmark']])
  assert.deepEqual(kept[0].empirical, { total: 6, resisted: 5 })
})

test('A: casts with no level known make a `level unknown` cell, on the page and on the card', () => {
  // Lord of Loathing: 19 resists in a row before anything stated its level.
  const rows = [blank({ mobKey: 'a test mob', spellKey: 'test hold', family: 'cast', mobLevel: null, resist: 19, land: 0 })]
  const profile = mobResistProfile('a test mob', deps(rows, undefined, null))
  const axis = profile.axes.find((a) => a.axis === 'magic')
  assert.ok(axis?.estimate)
  assert.equal(axis.tag, null, 'no band: nothing reached the fit')
  assert.equal(axis.estimate.n, 0)
  assert.deepEqual(axis.estimate.levelUnknown, { total: 19, resisted: 19 })
  const kept = notableChips(conCardChips(profile))
  assert.deepEqual(kept.map((c) => [c.axis, c.from]), [['magic', 'levelUnknown']])
  assert.deepEqual(kept[0].levelUnknown, { total: 19, resisted: 19 })
  // An axis with nothing at all is still empty, and still off the card.
  const fire = profile.axes.find((a) => a.axis === 'fire')
  assert.equal(fire?.estimate?.levelUnknown.total, 0)
})
