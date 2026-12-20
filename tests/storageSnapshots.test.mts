// Field exports (owner, 2026-12-06): "if someone does outputfile inventory without their bank open, we should not
// penalize them and REMOVE items from their possession that are in their bank. That way they can do 'field' exports
// whenever, and a full bank one later." shared/outputs/storageSnapshots.ts.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseInventoryDump } from '../src/main/outputs/inventoryParse'
import { carriedStorages, countsByStorage, flattenStorageSnapshots, mergeStorageSnapshots } from '../src/shared/outputs/storageSnapshots'

const HEAD = 'Location\tName\tID\tCount\tSlots'
const row = (loc: string, name: string, count = 1): string => `${loc}\t${name}\t1\t${String(count)}\t0`

// a full export: bags, the bank, the depot and the hoard all open
const FULL = [
  HEAD,
  row('General 1', 'Bat Wing', 2),
  row('Bank1', 'Ivory Sky Diamond', 3),
  row('Bank2', 'Empty', 0),
  row('Personal-Depot1', 'Spider Silk', 40),
  row('Hoard 1', 'Small Mammoth Tusks')
].join('\n')

// a field export later: bags only (no Bank, depot or hoard rows)
const FIELD = [HEAD, row('General 1', 'Bat Wing', 1), row('General 2', 'Heart of Frost')].join('\n')

test('a dump splits by storage; the hoard is read by its row name', () => {
  const { counts, seen } = countsByStorage(parseInventoryDump(FULL))
  assert.deepEqual(seen, ['carried', 'keyring', 'bank', 'personalDepot', 'hoard'], 'the key ring table is in every dump: always seen')
  assert.deepEqual(counts.bank, { 'ivory sky diamond': 3 })
  assert.deepEqual(counts.hoard, { 'small mammoth tusks': 1 })
})

test('a field export after a full one loses no bank, depot or hoard item', () => {
  const full = mergeStorageSnapshots(undefined, parseInventoryDump(FULL), 1000)
  const field = mergeStorageSnapshots(full, parseInventoryDump(FIELD), 5000)
  assert.deepEqual(flattenStorageSnapshots(field), {
    'bat wing': 1,
    'heart of frost': 1,
    'ivory sky diamond': 3,
    'spider silk': 40,
    'small mammoth tusks': 1
  })
  assert.equal(field.bank?.at, 1000, 'the bank is the full export\'s, with its time')
  assert.equal(field.carried?.at, 5000)
  assert.deepEqual(carriedStorages(field, 5000).map((c) => c.storage), ['bank', 'personalDepot', 'hoard'])
})

test('an export that shows the bank empty empties it: an Empty row is a row', () => {
  const full = mergeStorageSnapshots(undefined, parseInventoryDump(FULL), 1000)
  const emptied = mergeStorageSnapshots(full, parseInventoryDump([HEAD, row('General 1', 'Bat Wing'), row('Bank1', 'Empty', 0)].join('\n')), 2000)
  assert.equal(flattenStorageSnapshots(emptied)['ivory sky diamond'], undefined)
  assert.deepEqual(emptied.bank, { at: 2000, counts: {} })
})

test('the same file read again changes nothing', () => {
  const once = mergeStorageSnapshots(undefined, parseInventoryDump(FULL), 1000)
  assert.deepEqual(mergeStorageSnapshots(once, parseInventoryDump(FULL), 1000), once)
  assert.deepEqual(carriedStorages(once, 1000), [])
})

// PROBABLY MOVED (AO1, owner 2026-12-07: "do what you think"): the owner's 3 Red Dragon Scales went from the bags into
// the Dragon's Hoard; the next export had no Hoard rows and no log line said they left.
const BAGS_A = [HEAD, row('General 1', 'Red Dragon Scales', 3), row('General 2', 'Bat Wing', 2), row('Bank1', 'Ivory Sky Diamond')].join('\n')
const FIELD_B = [HEAD, row('General 2', 'Bat Wing', 1), row('Bank1', 'Ivory Sky Diamond')].join('\n')
const quest = (k: string): boolean => k === 'red dragon scales'
const none = (): number => 0

test('AO1: quest items gone with no log line, while the export has no Hoard or Depot rows, stay as probably moved', () => {
  const a = mergeStorageSnapshots(undefined, parseInventoryDump(BAGS_A), 1000)
  const b = mergeStorageSnapshots(a, parseInventoryDump(FIELD_B), 5000, { outflow: none, eligible: quest })
  assert.deepEqual(b.movedUnseen, { at: 1000, counts: { 'red dragon scales': 3 } })
  assert.equal(flattenStorageSnapshots(b)['red dragon scales'], 3)
  // a non-quest item that fell (a combine eats materials silently) is not kept
  assert.equal(flattenStorageSnapshots(b)['bat wing'], 1)
})

test('AO1: a copy the log shows leaving (sold, destroyed, handed in) does not stay', () => {
  const a = mergeStorageSnapshots(undefined, parseInventoryDump(BAGS_A), 1000)
  const sold = (k: string): number => (k === 'red dragon scales' ? 1 : 0)
  const b = mergeStorageSnapshots(a, parseInventoryDump(FIELD_B), 5000, { outflow: sold, eligible: quest })
  assert.deepEqual(b.movedUnseen?.counts, { 'red dragon scales': 2 })
  const allGone = (k: string): number => (k === 'red dragon scales' ? 3 : 0)
  const c = mergeStorageSnapshots(a, parseInventoryDump(FIELD_B), 5000, { outflow: allGone, eligible: quest })
  assert.equal(c.movedUnseen, undefined)
  assert.equal(flattenStorageSnapshots(c)['red dragon scales'], undefined)
})

test('AO1: an export with Hoard rows clears the guess; without a rule nothing new is guessed', () => {
  const a = mergeStorageSnapshots(undefined, parseInventoryDump(BAGS_A), 1000)
  const b = mergeStorageSnapshots(a, parseInventoryDump(FIELD_B), 5000, { outflow: none, eligible: quest })
  const withHoard = [HEAD, row('General 2', 'Bat Wing', 1), row('Hoard 1', 'Red Dragon Scales', 3)].join('\n')
  const c = mergeStorageSnapshots(b, parseInventoryDump(withHoard), 9000, { outflow: none, eligible: quest })
  assert.equal(c.movedUnseen, undefined)
  assert.equal(flattenStorageSnapshots(c)['red dragon scales'], 3) // from the hoard now, not twice
  assert.equal(mergeStorageSnapshots(a, parseInventoryDump(FIELD_B), 5000).movedUnseen, undefined)
})

test('AO1: the same export read again with no usable log window keeps the probably-moved copies (review of 0.1.66)', () => {
  const a = mergeStorageSnapshots(undefined, parseInventoryDump(BAGS_A), 1000)
  const b = mergeStorageSnapshots(a, parseInventoryDump(FIELD_B), 5000, { outflow: none, eligible: quest })
  // the launch or the reload button reads FIELD_B again; the log is unreadable or >32 MB past the export: no rule
  const again = mergeStorageSnapshots(b, parseInventoryDump(FIELD_B), 5000)
  assert.deepEqual(again.movedUnseen, b.movedUnseen)
  assert.equal(flattenStorageSnapshots(again)['red dragon scales'], 3)
  // a later export with no rule, where 2 of them are back in the bags: those 2 leave the guess, not counted twice
  const back = [HEAD, row('General 1', 'Red Dragon Scales', 2), row('General 2', 'Bat Wing', 1), row('Bank1', 'Ivory Sky Diamond')].join('\n')
  const later = mergeStorageSnapshots(b, parseInventoryDump(back), 9000)
  assert.deepEqual(later.movedUnseen, { at: 1000, counts: { 'red dragon scales': 1 } })
  assert.equal(flattenStorageSnapshots(later)['red dragon scales'], 3)
})

test('the Equipment key ring is its own storage, and a snapshot stored with it inside Bags and worn is never counted twice (2026-12-08)', async () => {
  const { fillMissingStorages } = await import('../src/shared/outputs/archivedStorages.ts')
  const KEYS = [HEAD, row('General 1', 'Bat Wing', 2), '', 'KeyRing\tName\tID', 'Equipment\tBoots of the Long Road +1\t5'].join('\n')
  const now = mergeStorageSnapshots(undefined, parseInventoryDump(KEYS), 1000)
  assert.deepEqual(now.keyring?.counts, { 'boots of the long road +1': 1 })
  assert.deepEqual(now.carried?.counts, { 'bat wing': 2 })
  // An old stored shape: the boots inside `carried`, no `keyring`. The next read writes both apart.
  const old = { carried: { at: 500, counts: { 'bat wing': 2, 'boots of the long road +1': 1 } } }
  assert.deepEqual(flattenStorageSnapshots(old), { 'bat wing': 2, 'boots of the long road +1': 1 }, 'the old shape still reads')
  const next = mergeStorageSnapshots(old, parseInventoryDump(KEYS), 1000)
  assert.deepEqual(flattenStorageSnapshots(next), { 'bat wing': 2, 'boots of the long road +1': 1 }, 'not twice after the split')
  // An archive with the new shape never fills `keyring` beside a live old-shape `carried`.
  const filled = fillMissingStorages(old, [{ storages: { keyring: { at: 400, counts: { 'boots of the long road +1': 1 } } } } as never])
  assert.deepEqual(filled.restored, [])
})
