// The Maps tab's zone size and crossing times (shared/zoneSize.ts; owner, 2026-12-06, AC1: "Sure (mount speed,
// walk speed, run speed)", then "maybe just WALK / RUN / SoW / Mount level 1 / Mount level 4", "no button though").

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crossingTime, fastestMeasured, keptSpeedsKey, mergeSpeeds, MORE_TIERS, readKeptSpeeds, RUN_UPS, SHORT_TIERS, SPEED_TIERS, zoneExtent } from '../src/shared/zoneSize'

// South Karana's drawn extent from the game's maps\southkarana.txt (2026-12-06): 7,213 x 11,506
const SK = { minX: -3606.5, maxX: 3606.5, minY: -5753, maxY: 5753, minZ: -50, maxZ: 300 }
const tier = (key: string): (typeof SPEED_TIERS)[number] => {
  const t = SPEED_TIERS.find((x) => x.key === key)
  assert.ok(t !== undefined, key)
  return t
}

test('the extent is the map bounds; the long side is the crossing', () => {
  assert.deepEqual(zoneExtent(SK), { width: 7213, length: 11506, long: 11506 })
  assert.equal(zoneExtent({ ...SK, maxX: SK.minX }), null, 'a map with no width')
})

test("a crossing time: 11,506 units at the owner's 63 a second is about 3:03; no speed, no time", () => {
  assert.equal(crossingTime(11506, 63), '3:03')
  assert.equal(crossingTime(11506, undefined), null)
  assert.equal(crossingTime(11506, 0), null)
})

test('the short row is the tiers the owner named, in order; the rarer ones sit in "more"', () => {
  assert.deepEqual(SHORT_TIERS.map((t) => t.label), ['Walk', 'Run', 'SoW', 'Mount L1', 'Mount L4', 'SoC'])
  assert.deepEqual(MORE_TIERS.map((t) => t.label), ['JBoots', "Bih'Li", 'Mount L2', 'Mount L3', "Selo's"])
})

test("the tiers are the owner's Velocity readings (units a second), never a percentage over the run", () => {
  // owner 2026-12-06: run 39, JBoots +36% 41, SoW +55% 46, Bih'Li 47, SoC +115% 64; the wiki: fast mount Velocity 64
  assert.equal(RUN_UPS, 39)
  assert.deepEqual(
    Object.fromEntries(SPEED_TIERS.filter((t) => t.ups !== null).map((t) => [t.key, t.ups])),
    { run: 39, jboots: 41, sow: 46, bihli: 47, mount3: 46, mount4: 64, soc: 64 }
  )
  assert.notEqual(tier('soc').ups, RUN_UPS * 2.15, 'velocity does not grow linearly with the buff (39 x 2.15 = 84)')
  assert.ok(Math.abs(tier('mount4').ups! - 64.2) < 0.5, 'the fast mount agrees with the 64.2 timed across South Karana')
  assert.equal(crossingTime(11506, tier('run').ups!), '4:55')
  assert.equal(crossingTime(11506, tier('sow').ups!), '4:10')
  assert.equal(crossingTime(11506, tier('mount4').ups!), '3:00')
  for (const key of ['run', 'jboots', 'sow', 'bihli', 'soc']) assert.match(tier(key).basis, /Velocity \d+/, key)
})

test('a tier no data answers has no speed, and says why; every tier has a basis', () => {
  for (const key of ['walk', 'mount1', 'mount2', 'selo']) {
    assert.equal(tier(key).ups, null, key)
    assert.ok(tier(key).basis.length > 20, key)
  }
  for (const t of SPEED_TIERS) assert.ok(t.basis.length > 0, t.key)
})

test("the engine's faster band is kept; a slower one does not replace the kept best", () => {
  const kept = { mount: { ups: 64, ts: 2 } }
  const merged = mergeSpeeds(kept, { run: { ups: 31, ts: 3 }, mount: { ups: 57, ts: 4 } })
  assert.deepEqual(merged, { mount: { ups: 64, ts: 2 }, run: { ups: 31, ts: 3 } })
  assert.equal(mergeSpeeds(kept, { mount: { ups: 50, ts: 9 } }), kept, 'nothing moved: the same object, so nothing is written')
})

test('"You, measured" is the faster band; none measured, none', () => {
  assert.deepEqual(fastestMeasured({ run: { ups: 40, ts: 1 }, mount: { ups: 64.2, ts: 2 } }), { ups: 64.2, ts: 2 })
  assert.deepEqual(fastestMeasured({ run: { ups: 40, ts: 1 } }), { ups: 40, ts: 1 })
  assert.equal(fastestMeasured({}), null)
})

test('kept speeds read back, malformed parts dropped (an old hand-marked walk is ignored); one key per character', () => {
  assert.deepEqual(readKeptSpeeds('{"walk":{"ups":11,"ts":5},"run":{"ups":31,"ts":6},"mount":{"ups":-1,"ts":2}}'), { run: { ups: 31, ts: 6 } })
  assert.deepEqual(readKeptSpeeds('not json'), {})
  assert.deepEqual(readKeptSpeeds(null), {})
  assert.notEqual(keptSpeedsKey('Drywrought'), keptSpeedsKey('Malkil'))
})

test('Mount L3 (Moderate) is about SoW, from the Bristly Boar store text, and marked approximate', () => {
  assert.equal(tier('mount3').ups, 46)
  assert.equal(tier('mount3').approx, true)
  assert.match(tier('mount3').basis, /roughly equivalent to Spirit of the Wolf/)
  assert.equal(tier('mount1').ups, null)
  assert.equal(tier('mount2').ups, null)
})
