// THE LOG BETWEEN EXPORTS (owner, 2026-12-08: "analyze all the stuff from my log, anything else we need to address?"):
// the `ownedLog` module's scribe, key ring and personal depot lines move the spellbook, the ownership payload and the
// per-storage counts, each only when the line is newer than the export it would change (src/shared/ownedLog.ts).
// The engine side is engine/crates/fold/src/modules/owned_log.rs (and its tests, with the owner's real lines).
// Run: `node --import tsx --test tests/ownedLog.test.mts`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bookWithScribed, scribedSince, withLoggedKeys, withLoggedStorages, type OwnedLogSnap } from '../src/shared/ownedLog'
import { mergeOwnedLog } from '../src/shared/logArchive/mergeOwnedLog'
import { hasMergeRule } from '../src/shared/logArchive/mergeRules'
import { CAPTURED_MODULES } from '../src/shared/logArchive/modules'
import { knownSpells, isKnown } from '../src/shared/spellSetKnown'
import { heldWhereIndex, heldWhereLine } from '../src/shared/outputs/heldWhere'
import { NO_OWNERSHIP, type OwnershipPayload, type OwnershipRow } from '../src/shared/planner/ownership'
import type { StorageSnapshots } from '../src/shared/outputs/storageSnapshots'

const EXPORT = Date.parse('2026-12-08T09:00:00Z')
const BEFORE = EXPORT - 60_000
const AFTER = EXPORT + 60_000

const SNAP: OwnedLogSnap = {
  scribed: [
    { ts: BEFORE, name: 'Regrowth' },
    { ts: AFTER, name: 'Eradicate Disease' }
  ],
  keyRing: [{ ts: AFTER, name: 'Trakanon Idol' }],
  depot: [
    { ts: BEFORE, item: 'Fresh Fish', n: -385 },
    { ts: AFTER, item: 'Bat Wing', n: 300 },
    { ts: AFTER + 1, item: 'Fresh Fish', n: 367 }
  ]
}

test('a spell scribed after the spellbook dump joins the book; one scribed before it is the dump\'s to say', () => {
  const book = { names: ['Gate'], at: new Date(EXPORT).toISOString() }
  assert.deepEqual(bookWithScribed(book, SNAP)?.names, ['Gate', 'Eradicate Disease'])
  assert.equal(bookWithScribed(null, SNAP), null, 'no dump: the classes played answer, as before')
  const same = { names: ['Gate', 'eradicate disease'], at: book.at }
  assert.equal(bookWithScribed(same, SNAP), same, 'already in the dump: the same object')
  assert.deepEqual(scribedSince(SNAP), ['Regrowth', 'Eradicate Disease'])
})

test('the suggested set counts a scribed spell as in your spellbook', () => {
  const known = knownSpells({ scribed: scribedSince(SNAP) })
  assert.ok(known !== null && isKnown('Eradicate Disease', known) && isKnown('regrowth', known))
})

test('a deposit after the export moves copies from the bags to the depot; a take before it is the export\'s', () => {
  const storages: StorageSnapshots = {
    carried: { at: EXPORT, counts: { 'bat wing': 300, 'fresh fish': 367 } },
    personalDepot: { at: EXPORT, counts: { 'fresh fish': 18 } }
  }
  const out = withLoggedStorages(storages, SNAP, EXPORT)
  assert.deepEqual(out?.carried?.counts, {})
  assert.deepEqual(out?.personalDepot?.counts, { 'fresh fish': 385, 'bat wing': 300 })
  assert.deepEqual(out?.keyring?.counts, { 'trakanon idol': 1 })
  assert.deepEqual(storages.carried?.counts, { 'bat wing': 300, 'fresh fish': 367 }, 'the stored snapshots are not changed')
  const line = heldWhereLine(heldWhereIndex(out, (n) => n.toLowerCase()), 'fresh fish', { time: () => 't', newest: EXPORT })
  assert.equal(line, 'Where: Tradeskill Depot 385')
  const newer: StorageSnapshots = { carried: { at: AFTER + 10, counts: {} }, personalDepot: { at: AFTER + 10, counts: { 'bat wing': 300 } }, keyring: { at: AFTER + 10, counts: {} } }
  assert.equal(withLoggedStorages(newer, SNAP, AFTER + 10), newer, 'an export newer than every line stays the authority')
})

function row(over: Partial<OwnershipRow> & { name: string }): OwnershipRow {
  return { key: over.name.toLowerCase(), rawName: over.name, place: 'inventory', location: 'General 1', count: 1, section: 'Item', exaltation: false, containment: 'top', itemId: 0, line: 1, ...over }
}

test('a key put on the key ring after the inventory export is on the key ring', () => {
  const payload: OwnershipPayload = { ...NO_OWNERSHIP, path: 'x', loadedAt: new Date(EXPORT).toISOString(), entries: [['trakanon idol', [row({ name: 'Trakanon Idol' })]]] }
  const out = withLoggedKeys(payload, SNAP)
  assert.deepEqual(out.entries[0][1].map((r) => r.place), ['keyring'], 'the bag row moved')
  const none = withLoggedKeys({ ...payload, entries: [] }, SNAP)
  assert.deepEqual(none.entries.map(([k, rows]) => [k, rows[0].place]), [['trakanon idol', 'keyring']])
  const newer = { ...payload, loadedAt: new Date(AFTER + 10).toISOString() }
  assert.equal(withLoggedKeys(newer, SNAP), newer, 'a newer export stays the authority')
})

test('the archive joins the lists older first, and the module is captured with a merge rule', () => {
  const older: OwnedLogSnap = { scribed: [{ ts: 1, name: 'Regrowth' }], keyRing: [], depot: [{ ts: 1, item: 'Ivory', n: 5 }] }
  const newer: OwnedLogSnap = { scribed: [{ ts: 9, name: 'regrowth' }], keyRing: [{ ts: 9, name: 'A Stone Key' }], depot: [{ ts: 9, item: 'Ivory', n: -2 }] }
  assert.deepEqual(mergeOwnedLog(older, newer), {
    scribed: [{ ts: 9, name: 'regrowth' }],
    keyRing: [{ ts: 9, name: 'A Stone Key' }],
    depot: [{ ts: 1, item: 'Ivory', n: 5 }, { ts: 9, item: 'Ivory', n: -2 }]
  })
  assert.equal(mergeOwnedLog([], newer), null)
  assert.ok(CAPTURED_MODULES.includes('ownedLog') && hasMergeRule('ownedLog'))
})
