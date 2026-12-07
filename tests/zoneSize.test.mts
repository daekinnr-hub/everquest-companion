// The Maps tab's zone size and crossing times (shared/zoneSize.ts; owner, 2026-12-06, AC1: "Sure (mount speed,
// walk speed, run speed)").

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crossingTime, keptSpeedsKey, lastPairSpeed, mergeSpeeds, readKeptSpeeds, zoneExtent } from '../src/shared/zoneSize'

// South Karana's drawn extent from the game's maps\southkarana.txt (2026-12-06): 7,213 x 11,506
const SK = { minX: -3606.5, maxX: 3606.5, minY: -5753, maxY: 5753, minZ: -50, maxZ: 300 }

test('the extent is the map bounds; the long side is the crossing', () => {
  assert.deepEqual(zoneExtent(SK), { width: 7213, length: 11506, long: 11506 })
  assert.equal(zoneExtent({ ...SK, maxX: SK.minX }), null, 'a map with no width')
})

test('a crossing time: 11,506 units at the owner\'s 63 a second is about 3:03; no speed, no time', () => {
  assert.equal(crossingTime(11506, 63), '3:03')
  assert.equal(crossingTime(11506, undefined), null)
  assert.equal(crossingTime(11506, 0), null)
})

test('the engine\'s faster band is kept; a slower one does not replace the kept best; walk is untouched', () => {
  const kept = { walk: { ups: 12, ts: 1 }, mount: { ups: 64, ts: 2 } }
  const merged = mergeSpeeds(kept, { run: { ups: 31, ts: 3 }, mount: { ups: 57, ts: 4 } })
  assert.deepEqual(merged, { walk: { ups: 12, ts: 1 }, mount: { ups: 64, ts: 2 }, run: { ups: 31, ts: 3 } })
  assert.equal(mergeSpeeds(kept, { mount: { ups: 50, ts: 9 } }), kept, 'nothing moved: the same object, so nothing is written')
})

test('the last /loc pair: the owner\'s run through South Karana, 64 a second; too close or too far apart, none', () => {
  const pair = lastPairSpeed([
    { ns: 2049.85, ew: 907.5, z: 44.91, ts: 0 },
    { ns: -2056.33, ew: 907.5, z: -0.33, ts: 64_000 }
  ])
  assert.ok(pair !== null && Math.abs(pair.ups - 64.16) < 0.01)
  assert.equal(lastPairSpeed([{ ns: 0, ew: 0, z: 0, ts: 0 }, { ns: 10, ew: 0, z: 0, ts: 1_000 }]), null)
  assert.equal(lastPairSpeed([{ ns: 0, ew: 0, z: 0, ts: 0 }, { ns: 9000, ew: 0, z: 0, ts: 180_000 }]), null)
  assert.equal(lastPairSpeed(undefined), null)
})

test('kept speeds read back, malformed parts dropped; one key per character', () => {
  assert.deepEqual(readKeptSpeeds('{"walk":{"ups":11,"ts":5},"run":{"ups":"x"},"mount":{"ups":-1,"ts":2}}'), { walk: { ups: 11, ts: 5 } })
  assert.deepEqual(readKeptSpeeds('not json'), {})
  assert.deepEqual(readKeptSpeeds(null), {})
  assert.notEqual(keptSpeedsKey('Drywrought'), keptSpeedsKey('Malkil'))
})
