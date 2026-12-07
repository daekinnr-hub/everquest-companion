// The item window's drop chance (owner, 2026-12-06: "not just times seen, but also drop chance (times killed vs
// times seen) ... for motes of major potential ... it's not fair to count kills from [+0]"): shared/moteDropTiers.ts.
// The difficulty table is measured (docs/community/audits/2026-12-06-mote-drop-rates.md); these pin its use.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DROP_CHANCE_MIN_KILLS,
  dropChance,
  dropChanceText,
  dropKindOfZone,
  potentialDropKinds,
  potentialTierKey
} from '../src/shared/moteDropTiers'

test('zone lines map to a difficulty, crawls apart', () => {
  assert.equal(dropKindOfZone('Befallen'), 'D0')
  assert.equal(dropKindOfZone('Befallen 4 (Refined)'), 'D4')
  assert.equal(dropKindOfZone('Lake Nerius 3 (Fused)'), 'D3')
  assert.equal(dropKindOfZone('The Plane of Hate - Group 4 (Refined)'), 'DC-D4')
  assert.equal(dropKindOfZone('The Plane of Hate - Group'), 'DC-D0')
})

test('mote and fragment tiers key by family and tier, ordinary items have none', () => {
  assert.equal(potentialTierKey('Mote of Major Potential'), 'Mote:Major')
  assert.equal(potentialTierKey('Fragment of Potential'), 'Fragment:plain')
  assert.equal(potentialTierKey('Bone Chips'), undefined)
  assert.equal(potentialDropKinds('Bone Chips'), undefined)
  // Major: D3 and D4 and the crawls, never D0 (the owner's ask, and the measurement)
  assert.deepEqual(potentialDropKinds('Mote of Major Potential'), ['D3', 'D4', 'DC-D2', 'DC-D3', 'DC-D4'])
  // a tier never seen (Infinite) drops where Superior does
  assert.deepEqual(potentialDropKinds('Mote of Infinite Potential'), ['D4', 'DC-D4'])
})

test('an ordinary item counts every kill of the mob', () => {
  const drops = Array.from({ length: 47 }, () => ({ zone: 'Befallen' }))
  const c = dropChance('Bone Chips', drops, { count: 100, zones: { Befallen: 60, 'Befallen 4 (Refined)': 40 } })
  assert.deepEqual(c, { n: 47, k: 100, p: 0.47 })
  assert.equal(dropChanceText(c!), '47 of 100 kills (47%)')
})

test('a Major mote leaves the D0 kills out', () => {
  // a spite golem: 900 kills in the open world, 100 in the Refined instance, 10 Major drops all in Refined
  const drops = Array.from({ length: 10 }, () => ({ zone: 'The Plane of Hate 4 (Refined)' }))
  const kill = { count: 1000, zones: { 'The Plane of Hate': 900, 'The Plane of Hate 4 (Refined)': 100 } }
  const c = dropChance('Mote of Major Potential', drops, kill)
  assert.deepEqual(c, { n: 10, k: 100, p: 0.1 })
  assert.equal(dropChanceText(c!), '10 of 100 kills (10%)')
})

test("a mob's own drop adds its difficulty, so a drop is never divided by kills that leave it out", () => {
  // the one D0 Major in the logs (an undine spirit, The Plane of Sky)
  const c = dropChance('Mote of Major Potential', [{ zone: 'The Plane of Sky' }], { count: 40, zones: { 'The Plane of Sky': 40 } })
  assert.deepEqual(c, { n: 1, k: 40, p: 1 / 40 })
})

test('D3 kills count for Major (it drops there at a tenth of D4)', () => {
  const c = dropChance('Mote of Major Potential', [{ zone: 'Lake Nerius 4 (Refined)' }], {
    count: 30,
    zones: { 'Lake Nerius 4 (Refined)': 20, 'Lake Nerius 3 (Fused)': 10 }
  })
  assert.equal(c?.k, 30)
})

test('few kills give no percent, and the kills must be able to answer', () => {
  const few = dropChance('Bone Chips', [{ zone: 'Befallen' }], { count: DROP_CHANCE_MIN_KILLS - 1 })
  assert.deepEqual(few, { n: 1, k: DROP_CHANCE_MIN_KILLS - 1 })
  assert.equal(dropChanceText(few!), `1 of ${String(DROP_CHANCE_MIN_KILLS - 1)} kills`)
  assert.equal(dropChance('Bone Chips', [{}], undefined), undefined)
  // more drops than kills: kills are missing from the log, so no chance
  assert.equal(dropChance('Bone Chips', [{}, {}, {}], { count: 2 }), undefined)
  // a mote needs every kill placed in a zone to judge the difficulty (killsInZone's rule)
  assert.equal(dropChance('Mote of Major Potential', [{ zone: 'Befallen 4 (Refined)' }], { count: 50, zones: { 'Befallen 4 (Refined)': 20 } }), undefined)
  assert.equal(dropChance('Mote of Major Potential', [{ zone: 'Befallen 4 (Refined)' }], { count: 50 }), undefined)
})

test('the percent keeps a useful number of digits', () => {
  assert.equal(dropChanceText({ n: 1, k: 400, p: 1 / 400 }), '1 of 400 kills (0.25%)')
  assert.equal(dropChanceText({ n: 3, k: 100, p: 0.03 }), '3 of 100 kills (3.0%)')
})
