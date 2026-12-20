// An archive keeps the exports and the per-storage counts (owner, 2026-12-06: "when we archive a log, it needs to save
// off the last inventory export, and, the last hoard/tradeskill depot info"). src/main/logArchive/exportKeep.ts and
// src/shared/outputs/archivedStorages.ts. Every file is written into a fresh temp folder, never a real archive.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseInventoryDump } from '../src/main/outputs/inventoryParse'
import { flattenStorageSnapshots, mergeStorageSnapshots } from '../src/shared/outputs/storageSnapshots'
import { fillMissingStorages, parseArchivedStorages, type ArchivedStorages } from '../src/shared/outputs/archivedStorages'
import { archivedStoragesFor, keepArchiveExports, keptExportPath, keptStoragesPath, withArchivedStorages } from '../src/main/logArchive/exportKeep'

const HEAD = 'Location\tName\tID\tCount\tSlots'
const row = (loc: string, name: string, count = 1): string => `${loc}\t${name}\t1\t${String(count)}\t0`
// an export with the Dragon's Hoard and the Tradeskill Depot open
const WITH_HOARD = [HEAD, row('General 1', 'Bat Wing'), row('Bank1', 'Ivory Sky Diamond'), row('Personal-Depot1', 'Spider Silk', 40), row('Hoard 1', 'Red Dragon Scales', 3)].join('\n')
// a later export with both closed: the scales moved out of the bags into the hoard in between
const WITHOUT_HOARD = [HEAD, row('General 1', 'Bat Wing'), row('Bank1', 'Ivory Sky Diamond')].join('\n')

const tmp = (): string => mkdtempSync(join(tmpdir(), 'eqc-archive-exports-'))
const NOV_20 = Date.parse('2026-11-20T20:25:00Z')
const DEC_6 = Date.parse('2026-12-06T19:51:00Z')

test('archiving keeps a byte copy of each export, with its time, and the storages', () => {
  const dir = tmp()
  const inv = join(dir, 'Drywrought_oggok-Inventory.txt')
  writeFileSync(inv, WITH_HOARD)
  utimesSync(inv, new Date(NOV_20), new Date(NOV_20))
  const storages = mergeStorageSnapshots(undefined, parseInventoryDump(WITH_HOARD), NOV_20)
  const r = keepArchiveExports(dir, 'drywrought_oggok-1', { character: 'drywrought_oggok', files: { inventory: inv, spellbook: null }, storages, now: DEC_6 })
  assert.deepEqual(r.copied, ['inventory'])
  const copy = keptExportPath(dir, 'drywrought_oggok-1', 'inventory')
  assert.equal(readFileSync(copy, 'utf8'), WITH_HOARD)
  assert.equal(Math.round(statSync(copy).mtimeMs / 1000), Math.round(NOV_20 / 1000), 'the copy keeps the export\'s own time')
  assert.equal(existsSync(keptExportPath(dir, 'drywrought_oggok-1', 'spellbook')), false)
  const kept = parseArchivedStorages(readFileSync(keptStoragesPath(dir, 'drywrought_oggok-1'), 'utf8'))
  assert.ok(kept)
  assert.equal(kept.inventoryFile?.name, 'Drywrought_oggok-Inventory.txt')
  assert.deepEqual(kept.storages.hoard, { at: NOV_20, counts: { 'red dragon scales': 3 } })
})

test('a later export without the hoard gets the hoard back from the archive, at its own time', () => {
  const dir = tmp()
  const before = mergeStorageSnapshots(undefined, parseInventoryDump(WITH_HOARD), NOV_20)
  keepArchiveExports(dir, 'drywrought_oggok-1', { character: 'drywrought_oggok', files: {}, storages: before, now: NOV_20 })
  // the live state never saw the hoard (say the store was reset, or the earlier read predates field exports)
  const live = mergeStorageSnapshots(undefined, parseInventoryDump(WITHOUT_HOARD), DEC_6)
  const { storages, restored } = withArchivedStorages(dir, 'drywrought_oggok', live)
  assert.deepEqual(restored, ['personalDepot', 'hoard'])
  const after = mergeStorageSnapshots(storages, parseInventoryDump(WITHOUT_HOARD), DEC_6)
  assert.equal(flattenStorageSnapshots(after)['red dragon scales'], 3)
  assert.equal(after.hoard?.at, NOV_20, 'the Exports menu can say the hoard is from the Nov 20 export')
  assert.equal(after.carried?.at, DEC_6)
})

test('a storage the live state has, even empty, is never overwritten by an archive', () => {
  const archived: ArchivedStorages = { v: 1, character: 'c', segmentId: 's', keptAt: 1, inventoryFile: null, storages: { hoard: { at: 10, counts: { tusk: 1 } } } }
  const live = { carried: { at: 50, counts: {} }, hoard: { at: 50, counts: {} } }
  const r = fillMissingStorages(live, [archived])
  assert.deepEqual(r.restored, [])
  assert.equal(r.storages, live)
})

test('the newest archived snapshot of a storage wins, and another character\'s is never read', () => {
  const dir = tmp()
  const hoardAt = (at: number, n: number) => ({ hoard: { at, counts: { tusk: n } } })
  keepArchiveExports(dir, 'me-1', { character: 'me', files: {}, storages: hoardAt(100, 1), now: 100 })
  keepArchiveExports(dir, 'me-2', { character: 'me', files: {}, storages: hoardAt(300, 3), now: 300 })
  keepArchiveExports(dir, 'other-1', { character: 'other', files: {}, storages: hoardAt(900, 9), now: 900 })
  writeFileSync(join(dir, 'broken.storages.json'), '{not json')
  assert.equal(archivedStoragesFor(dir, 'me').length, 2)
  const { storages } = withArchivedStorages(dir, 'me', undefined)
  assert.deepEqual(storages?.hoard, { at: 300, counts: { tusk: 3 } })
})

test('no archive folder is no archive: nothing restored, no throw', () => {
  const r = withArchivedStorages(join(tmpdir(), 'eqc-no-such-folder-' + String(Date.now())), 'me', undefined)
  assert.deepEqual(r.restored, [])
  assert.equal(r.storages, undefined)
})
