// The title bar's Exports button (owner, 2026-12-06: "maybe a button to some sort of 'extraction commands' up top?"):
// its dot, its hover, and the storages a field export left out. shared/outputs/exportsSummary.ts.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { exportsDotKey, exportsDotShown, exportsSummary, INVENTORY_EXPORT_OLD_MS } from '../src/shared/outputs/exportsSummary'

const NOW = 10_000_000_000
const age = (ms: number): string => `${String(Math.round((NOW - ms) / 60_000))} min ago`

test('items since the export light the dot and are named in the hover', () => {
  const s = exportsSummary({ at: NOW - 75 * 60_000, since: ['Heart of Frost', 'Block of Permafrost'], storages: undefined, now: NOW, age })
  assert.equal(s.stale, true)
  assert.equal(s.hover, '2 items since your inventory export: Heart of Frost and Block of Permafrost')
})

test('nothing since and recent: no dot; old: a dot; never run: a dot', () => {
  assert.deepEqual(exportsSummary({ at: NOW - 60_000, since: [], storages: undefined, now: NOW, age }), { stale: false, hover: '', storages: [] })
  assert.equal(exportsSummary({ at: NOW - INVENTORY_EXPORT_OLD_MS - 1, since: [], storages: undefined, now: NOW, age }).stale, true)
  assert.match(exportsSummary({ at: undefined, since: [], storages: undefined, now: NOW, age }).hover, /No inventory export yet/)
})

test('a field export: the bank says when it was last seen; a storage no export showed says so', () => {
  const at = NOW - 10 * 60_000
  const storages = { carried: { at, counts: {} }, bank: { at: NOW - 120 * 60_000, counts: { 'ivory sky diamond': 3 } } }
  assert.deepEqual(exportsSummary({ at, since: [], storages, now: NOW, age }).storages, [
    'Bank last seen 120 min ago',
    'Tradeskill Depot: not in an export yet (open it first)',
    "Dragon's Hoard: not in an export yet (open it first)"
  ])
})

test('the dot has a per-character off switch (owner: "an ignore option ... like that one guy that does not like the exclamation mark")', () => {
  assert.equal(exportsDotKey('Drywrought'), 'eq.exports.staleDot.Drywrought')
  assert.notEqual(exportsDotKey('Drywrought'), exportsDotKey('Malkil'))
  assert.equal(exportsDotShown(true, true), true)
  assert.equal(exportsDotShown(true, false), false, 'switched off: no dot even when stale')
  assert.equal(exportsDotShown(false, true), false)
})
