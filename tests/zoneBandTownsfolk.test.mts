// Unit tests for the zone level band's two cleanups (owner, 2026-12-09): townsfolk (vendors, bankers,
// guildmasters) count for nothing, and outliers outside Tukey's fences leave the band but stay as the
// worst-case extremes (src/shared/zoneLevels.ts, src/renderer/src/features/maps/zoneBands.ts).

import test from 'node:test'
import assert from 'node:assert/strict'
import { levelFences, mobCountsInBand, mobIsTownsfolk, zoneLevelBand } from '../src/shared/zoneLevels'
import { zoneBandsOf } from '../src/renderer/src/features/maps/zoneBands'
import type { MobEntry } from '../src/shared/types'

test('the catalog`s non-combat classes are townsfolk; combat classes, guards and monsters are not', () => {
  for (const cls of ['Merchant', 'Parcels Merchant', '[Merchant]', 'Merchant[https://web.archive.org/x]', 'Banker', 'Cleric Shopkeeper', 'Shopkeepr', 'GM Warrior', 'GM Shadow Knight', 'Necromancer GM', 'GM Wizard OR GM Necromancer', 'Rogue Guildmaster', 'Rogue Trainer', 'Quest NPC', 'NPC', 'NPC Non-quest', 'Beggar']) {
    assert.equal(mobIsTownsfolk({ class: cls }), true, cls)
  }
  for (const cls of ['Warrior', 'Shadow Knight', 'Guard', 'Monster', 'Summoned', 'Multiple', 'Warrior, Shaman', 'Magician', undefined]) {
    assert.equal(mobIsTownsfolk({ class: cls }), false, String(cls))
  }
  assert.equal(mobCountsInBand({ name: 'Klok Rento', class: 'Merchant' }, true), false)
  assert.equal(mobCountsInBand({ name: 'Trooper Axyl', class: 'Warrior' }, true), true)
})

test('a level 1 fish and five level 60 nameds among level 30-40s leave the band, and stay as the extremes', () => {
  const thirties = Array.from({ length: 30 }, (_, i) => 30 + (i % 11))
  const band = zoneLevelBand([1, ...thirties, 60, 60, 60, 60, 60])
  assert.ok(band !== null)
  assert.equal(band.n, 36)
  assert.equal(band.outliers, 6)
  assert.ok(band.typical[0] >= 30 && band.typical[1] <= 40, `band ${band.typical.join('-')}`)
  assert.equal(band.min, 1)
  assert.equal(band.max, 60)
})

test('too few levels for quartiles: no fences, the percentiles alone', () => {
  assert.equal(levelFences([5, 50, 50]), null)
  const band = zoneLevelBand([5, 50, 50])
  assert.ok(band !== null)
  assert.equal(band.outliers, 0)
  assert.deepEqual(band.typical, [5, 50])
})

test('a zone of nearly one level keeps its near neighbours (the spread floor)', () => {
  const band = zoneLevelBand([20, 20, 20, 20, 20, 20, 22, 23])
  assert.ok(band !== null)
  assert.equal(band.outliers, 0)
  assert.deepEqual(band.typical, [20, 22])
  assert.equal(band.max, 23)
})

const mob = (name: string, level: string, cls?: string): MobEntry => ({ name, level, zones: ['Test Zone'], ...(cls === undefined ? {} : { class: cls }) }) as MobEntry

test('a zone`s band leaves out its vendors and guildmasters and counts one name at one level once', () => {
  const catalog = [
    mob('a skeleton', '5'),
    mob('a skeleton', '5'),
    mob('a spiderling', '6'),
    mob('a ghost', '11'),
    mob('a sarnak ghost', '13'),
    mob('Klok Rento', '50', 'Merchant'),
    mob('Quartermaster', '30', 'Banker'),
    mob('Master Xalg', '70', 'GM Monk')
  ]
  const band = zoneBandsOf(catalog, true).get('Test Zone')
  assert.ok(band !== undefined)
  assert.equal(band.n, 4)
  assert.equal(band.max, 13)
  assert.deepEqual(band.typical, [5, 13])
})
