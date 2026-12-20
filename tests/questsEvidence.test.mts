// The Quests tab's evidence folds (shared/quests/questEvidence.ts).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildQuestEvidence,
  handInsFrom,
  heldFromRows,
  lootedFrom,
  standingsFrom
} from '../src/shared/quests/questEvidence'
import { itemCountKey } from '../src/renderer/src/lib/itemName'
import type { LootEvent, TurnInEvent } from '../src/shared/types'

test('hand-ins: given minus back, one entry per item, npc lower-cased', () => {
  const t: TurnInEvent = {
    ts: 10,
    npc: 'Guard Alwin',
    items: ['Bone Chips', 'Silver Ring'],
    given: [
      { item: 'Bone Chips', count: 4 },
      { item: 'Silver Ring', count: 1 }
    ],
    back: [{ item: 'Silver Ring', count: 1 }]
  }
  assert.deepEqual(handInsFrom([t], itemCountKey), [{ ts: 10, npc: 'guard alwin', item: 'Bone Chips', count: 4 }])
})

test('hand-ins: partial give-back leaves the remainder', () => {
  const t: TurnInEvent = {
    ts: 1,
    npc: 'X',
    items: [],
    given: [{ item: 'Sphinx Claw +1', count: 3 }],
    back: [{ item: 'Sphinx Claw', count: 1 }]
  }
  assert.deepEqual(handInsFrom([t], itemCountKey), [{ ts: 1, npc: 'x', item: 'Sphinx Claw +1', count: 2 }])
})

test('hand-ins: old rows without given fall back to items, one each', () => {
  const t: TurnInEvent = { ts: 5, npc: 'Y', items: ['A', 'B'] }
  assert.deepEqual(handInsFrom([t], itemCountKey), [
    { ts: 5, npc: 'y', item: 'A', count: 1 },
    { ts: 5, npc: 'y', item: 'B', count: 1 }
  ])
})

test('looted: newest loot per item key, +N variants fold onto the base, with the all-time count (stacks counted)', () => {
  const loot: LootEvent[] = [
    { ts: 1, item: 'Sphinx Claw', source: 'a sphinx', zone: 'Sky' },
    { ts: 9, item: 'Sphinx Claw +1', source: 'a gargoyle' },
    { ts: 5, item: 'Bone Chips', count: 2 }
  ]
  assert.deepEqual(lootedFrom(loot, itemCountKey), {
    'sphinx claw': { ts: 9, count: 2, source: 'a gargoyle' },
    'bone chips': { ts: 5, count: 2 }
  })
})

test('held rows: net counts (stacks included), source by witness', () => {
  const rows = [
    { key: 'bone chips', log: 6, inv: 0, net: 6 },
    { key: 'ring', log: 0, inv: 2, net: 2 },
    { key: 'gone', log: 1, inv: 0, net: 0 }
  ]
  const r = heldFromRows(rows, true)
  assert.deepEqual(r.held, { 'bone chips': 6, ring: 2 })
  assert.deepEqual(r.heldFrom, { 'bone chips': 'loot', ring: 'inventory' })
  assert.deepEqual(heldFromRows(rows, false).heldFrom, { 'bone chips': 'loot', ring: 'loot' })
})

test('standings: rung to the gate word, keyed by faction name key', () => {
  assert.deepEqual(
    standingsFrom([
      { name: 'Guards of Qeynos', tier: 'amiably' },
      { name: 'Kobold Raiders', tier: 'scowls' }
    ]),
    { 'guards of qeynos': 'Amiable', 'kobold raiders': 'Scowls' }
  )
})

test('buildQuestEvidence passes standings and held through', () => {
  const ev = buildQuestEvidence({
    held: { a: 1 },
    heldFrom: { a: 'loot' },
    turnIns: [],
    loot: [],
    standings: { f: 'Ally' },
    itemKey: itemCountKey
  })
  assert.deepEqual(ev, { held: { a: 1 }, heldFrom: { a: 'loot' }, handIns: [], looted: {}, corpses: {}, standings: { f: 'Ally' } })
})

test('held: a hand-in the Sky ledger did not see comes off a log count; a newer dump stands', () => {
  const handIns = [{ ts: 100, npc: 'merko', item: 'Glowing Sword Hilt', count: 1 }]
  const hand = { handIns, itemKey: itemCountKey }
  // looted once, handed in once: no longer held
  const looted = [{ key: 'glowing sword hilt', log: 1, inv: 0, net: 1, consumed: 0 }]
  assert.deepEqual(heldFromRows(looted, false, hand).held, {})
  // a Sky turn-in the reconcile already took is not taken twice
  const sky = [{ key: 'glowing sword hilt', log: 2, inv: 0, net: 1, consumed: 1 }]
  assert.deepEqual(heldFromRows(sky, false, hand).held, { 'glowing sword hilt': 1 })
  // the handins count source already subtracts every hand-over
  assert.deepEqual(heldFromRows(looted, false, { ...hand, counted: true }).held, { 'glowing sword hilt': 1 })
  // a dump written after the hand-in stands as it is; one written before owes it
  const dumped = [{ key: 'glowing sword hilt', log: 1, inv: 1, net: 1, consumed: 0 }]
  assert.deepEqual(heldFromRows(dumped, true, { ...hand, dumpAt: 200 }).held, { 'glowing sword hilt': 1 })
  assert.deepEqual(heldFromRows(dumped, true, { ...hand, dumpAt: 50 }).held, {})
  assert.deepEqual(heldFromRows(dumped, true, { ...hand, dumpAt: 200 }).heldFrom, { 'glowing sword hilt': 'inventory' })
  // a second quest needing it reads not held, so its parent is not ready
  const r = heldFromRows([{ key: 'bone chips', log: 6, inv: 0, net: 6 }], false, { handIns: [{ ts: 1, npc: 'x', item: 'Bone Chips', count: 4 }], itemKey: itemCountKey })
  assert.deepEqual(r.held, { 'bone chips': 2 })
})
