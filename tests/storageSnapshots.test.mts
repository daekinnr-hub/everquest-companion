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
  assert.deepEqual(seen, ['carried', 'bank', 'personalDepot', 'hoard'])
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
