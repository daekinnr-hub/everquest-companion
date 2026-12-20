// WHAT THE SPELL SETS TAB REMEMBERS (src/renderer/src/features/spells/spellSetsViewPicks.ts; fork #13).
// Owner, 2026-12-01: "also when i swtch tabs i'm losing my selections on the Suggested set". The
// picks are one value for the window, read from storage on first use and kept on every change, so a
// pane or tab that mounts again reads them back.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mountHook } from './hookHost.mjs'
import {
  DEFAULT_SPELL_SETS_VIEW,
  SPELL_SETS_VIEW_KEY,
  parseSpellSetsView,
  resetSpellSetsViewForTest,
  setSpellSetsView,
  spellSetsViewNow,
  useSpellSetsView
} from '../src/renderer/src/features/spells/spellSetsViewPicks'

test('stored picks: read back field by field; anything wrong is the default, never an error', () => {
  assert.deepEqual(parseSpellSetsView(null), DEFAULT_SPELL_SETS_VIEW)
  assert.deepEqual(parseSpellSetsView('not json'), DEFAULT_SPELL_SETS_VIEW)
  assert.deepEqual(parseSpellSetsView('[1,2]').pane, 'lines')
  const good = { pane: 'sets', kind: 'damage', tier: 4, moteDown: true, compare: 'a.ini|3', leftOut: true, sameOpen: true, file: 'a.ini', linesOnly: true, palette: 'all' }
  assert.deepEqual(parseSpellSetsView(JSON.stringify(good)), good)
  const bad = parseSpellSetsView(JSON.stringify({ pane: 'loadout', kind: 'nukes', tier: 12, moteDown: 'yes', compare: 3, leftOut: 'yes', sameOpen: 'yes', file: '', linesOnly: 1, palette: 'everything' }))
  assert.deepEqual(bad, DEFAULT_SPELL_SETS_VIEW)
  assert.equal(parseSpellSetsView(JSON.stringify({ tier: 2.5 })).tier, 0, 'a tier is a whole rank')
  assert.equal(parseSpellSetsView(JSON.stringify({ kind: 'pet' })).kind, 'pet')
  assert.equal(parseSpellSetsView(JSON.stringify({ palette: 'pet' })).palette, 'pet', 'the workbench palette chip (2026-12-01)')
  assert.equal(DEFAULT_SPELL_SETS_VIEW.palette, 'buff', 'the palette opens on Suggested Buffs')
  assert.equal(DEFAULT_SPELL_SETS_VIEW.moteDown, false, 'Mote up higher spells starts off (owner, 2026-12-08)')
})

test('the picks outlive the pane: a reader mounted later gets them, and they are kept', () => {
  const store = new Map<string, string>([[SPELL_SETS_VIEW_KEY, JSON.stringify({ kind: 'heal' })]])
  ;(globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v)
  }
  resetSpellSetsViewForTest()
  const pane = mountHook(() => useSpellSetsView())
  assert.equal(pane.value.kind, 'heal', 'the stored kind is read')
  pane.act(() => setSpellSetsView({ kind: 'damage', tier: 3, compare: 'b.ini|2', pane: 'sets' }))
  assert.equal(pane.value.tier, 3)
  pane.unmount()
  // The pane and the tab are gone; the next mount reads the same picks.
  const again = mountHook(() => useSpellSetsView())
  assert.deepEqual(again.value, { ...DEFAULT_SPELL_SETS_VIEW, kind: 'damage', tier: 3, compare: 'b.ini|2', pane: 'sets' })
  assert.deepEqual(JSON.parse(store.get(SPELL_SETS_VIEW_KEY) ?? '{}').compare, 'b.ini|2', 'and is kept in storage')
  again.unmount()
  // A restart (the held value dropped) reads storage again.
  resetSpellSetsViewForTest()
  assert.equal(spellSetsViewNow().kind, 'damage')
  // The same picks again change nothing.
  const before = spellSetsViewNow()
  setSpellSetsView({ kind: 'damage' })
  assert.equal(spellSetsViewNow(), before)
})
