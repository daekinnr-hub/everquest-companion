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
  // the owner's rule: each tier at its own difficulty only, "MAJOR = D4, infinitesimal = D0, etc"
  assert.deepEqual(potentialDropKinds('Mote of Major Potential'), ['D4', 'DC-D4'])
  assert.deepEqual(potentialDropKinds('Mote of Infinitesimal Potential'), ['D0', 'DC-D0'])
  assert.deepEqual(potentialDropKinds('Mote of Minor Potential'), ['D1', 'DC-D1'])
  assert.deepEqual(potentialDropKinds('Mote of Lesser Potential'), ['D2', 'DC-D2'])
  assert.deepEqual(potentialDropKinds('Mote of Potential'), ['D3', 'DC-D3'])
  assert.deepEqual(potentialDropKinds('Fragment of Major Potential'), ['D4', 'DC-D4'])
  // a tier never seen (Infinite) drops where Superior does
  assert.deepEqual(potentialDropKinds('Mote of Infinite Potential'), ['D4', 'DC-D4'])
})

test('an ordinary item counts every kill of the mob', () => {
  const drops = Array.from({ length: 47 }, () => ({ zone: 'Befallen' }))
  const c = dropChance('Bone Chips', drops, { count: 100, zones: { Befallen: 60, 'Befallen 4 (Refined)': 40 } })
  assert.deepEqual(c, { n: 47, k: 100, p: 0.47 })
  assert.equal(dropChanceText(c!), '47% of 100 kills')
})

test('a Major mote leaves the D0 kills out', () => {
  // a spite golem: 900 kills in the open world, 100 in the Refined instance, 10 Major drops all in Refined
  const drops = Array.from({ length: 10 }, () => ({ zone: 'The Plane of Hate 4 (Refined)' }))
  const kill = { count: 1000, zones: { 'The Plane of Hate': 900, 'The Plane of Hate 4 (Refined)': 100 } }
  const c = dropChance('Mote of Major Potential', drops, kill)
  assert.deepEqual(c, { n: 10, k: 100, p: 0.1 })
  assert.equal(dropChanceText(c!), '10% of 100 kills')
})

test("a stray drop outside the tier's difficulty is left out with its kills", () => {
  // the one D0 Major in the logs (an undine spirit, The Plane of Sky): no D4 kills, so no chance at all
  assert.equal(dropChance('Mote of Major Potential', [{ zone: 'The Plane of Sky' }], { count: 40, zones: { 'The Plane of Sky': 40 } }), undefined)
})

test('D3 kills and drops do not count for Major (owner: "leave D2 out, and focus in same level")', () => {
  const c = dropChance('Mote of Major Potential', [{ zone: 'Lake Nerius 4 (Refined)' }, { zone: 'Lake Nerius 3 (Fused)' }], {
    count: 30,
    zones: { 'Lake Nerius 4 (Refined)': 20, 'Lake Nerius 3 (Fused)': 10 }
  })
  assert.deepEqual(c, { n: 1, k: 20, p: 0.05 })
})

test('a crawl at the same difficulty counts with the open world', () => {
  const c = dropChance('Mote of Major Potential', [{ zone: 'The Plane of Hate - Group 4 (Refined)' }], {
    count: 30,
    zones: { 'The Plane of Hate 4 (Refined)': 20, 'The Plane of Hate - Group 4 (Refined)': 10 }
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
  assert.equal(dropChanceText({ n: 1, k: 400, p: 1 / 400 }), '0.25% of 400 kills')
  assert.equal(dropChanceText({ n: 3, k: 100, p: 0.03 }), '3.0% of 100 kills')
})

test('corpses, not lines: two copies off one corpse count once, on both the ordinary and the tier path', () => {
  // the 2026-12-13 review's case: 10 kills, 3 corpses with two copies, 2 with one: 5 of 10, not 8 of 10
  const ts = [1, 1, 2, 2, 3, 3, 4, 5]
  const c = dropChance('Rusty Dagger', ts.map((t) => ({ ts: t, zone: 'Befallen' })), { count: 10 })
  assert.deepEqual(c, { n: 5, k: 10, p: 0.5 })
  // more lines than kills, but no more corpses than kills: the chance still answers
  const twice = dropChance('Rusty Dagger', [1, 1, 2, 2].map((t) => ({ ts: t })), { count: 3 })
  assert.deepEqual(twice, { n: 2, k: 3 })
  const major = dropChance('Mote of Major Potential', [7, 7].map((t) => ({ ts: t, zone: 'Befallen 4 (Refined)' })), {
    count: 20,
    zones: { 'Befallen 4 (Refined)': 20 }
  })
  assert.deepEqual(major, { n: 1, k: 20, p: 0.05 })
})
