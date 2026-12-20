// heldWhere: where a held item's copies are, said on its count's hover (owner 2026-12-07: "can we say on hover where
// they are please?", after his 385 Fresh Fish turned out to be in `Personal-Depot57`).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { heldWhereIndex, heldWhereLine, withWhere } from '../src/shared/outputs/heldWhere.ts'
import type { StorageSnapshots } from '../src/shared/outputs/storageSnapshots.ts'

const lower = (n: string): string => n.toLowerCase().replace(/ \+\d+$/, '')
const EXPORT = Date.UTC(2026, 11, 7, 8, 20)
const OLDER = Date.UTC(2026, 11, 6, 9, 6)
const time = (ms: number): string => (ms === OLDER ? 'Dec 6, 1:06 AM' : 'Dec 7, 12:20 AM')

const snaps: StorageSnapshots = {
  carried: { at: EXPORT, counts: { 'fresh fish': 1, 'heart of frost': 1 } },
  bank: { at: EXPORT, counts: { 'fresh fish': 2 } },
  personalDepot: { at: EXPORT, counts: { 'fresh fish': 385 } },
  hoard: { at: OLDER, counts: { 'red dragon scales': 3 } }
}

test('the owner case: the depot first, then by count, one line', () => {
  const idx = heldWhereIndex(snaps, lower)
  assert.equal(heldWhereLine(idx, 'fresh fish', { newest: EXPORT, time }), 'Where: Tradeskill Depot 385 · Bank 2 · Bags and worn 1')
})

test('a storage carried over from an older export says that export', () => {
  const idx = heldWhereIndex(snaps, lower)
  assert.equal(heldWhereLine(idx, 'red dragon scales', { newest: EXPORT, time }), "Where: Dragon's Hoard 3 (from the Dec 6, 1:06 AM export)")
})

test('probably-moved copies and what came after the export are named', () => {
  const idx = heldWhereIndex({ ...snaps, movedUnseen: { at: OLDER, counts: { 'red dragon scales': 2 } } }, lower)
  assert.equal(
    heldWhereLine(idx, 'red dragon scales', { newest: EXPORT, time, sinceExport: 1 }),
    "Where: Dragon's Hoard 3 (from the Dec 6, 1:06 AM export) · probably moved to Hoard or Depot 2 · since your export +1"
  )
})

test('copies under one counting key are summed per storage (a +N variant folds into its item)', () => {
  const idx = heldWhereIndex({ carried: { at: EXPORT, counts: { 'minotaur horn': 1, 'minotaur horn +4': 1 } } }, lower)
  assert.equal(heldWhereLine(idx, 'minotaur horn', { newest: EXPORT, time }), 'Where: Bags and worn 2')
})

test('nothing held and nothing since says nothing; no export at all is an empty index', () => {
  assert.equal(heldWhereLine(heldWhereIndex(snaps, lower), 'keg of vox tail ale', { newest: EXPORT, time }), '')
  assert.equal(heldWhereIndex(undefined, lower).size, 0)
  assert.equal(heldWhereLine(heldWhereIndex(undefined, lower), 'x', { time, sinceExport: 2 }), 'Where: since your export +2')
})

test('withWhere appends to an existing hover, keeping either alone', () => {
  assert.equal(withWhere('inventory export, Dec 7.', 'Where: Bank 2'), 'inventory export, Dec 7. Where: Bank 2')
  assert.equal(withWhere(undefined, 'Where: Bank 2'), 'Where: Bank 2')
  assert.equal(withWhere('inventory export', ''), 'inventory export')
})
