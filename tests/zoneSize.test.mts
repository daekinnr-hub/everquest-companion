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

test('the short row is the five tiers the owner named, in his order; the rest sit in "more"', () => {
  assert.deepEqual(SHORT_TIERS.map((t) => t.label), ['Walk', 'Run', 'SoW', 'Mount L1', 'Mount L4'])
  assert.deepEqual(MORE_TIERS.map((t) => t.label), ["Selo's", 'SoC'])
})

test('tiers from the spell file agree with the measured anchors: SoW at +55% is the 64.2 mount pair', () => {
  assert.ok(Math.abs(tier('sow').ups! - 64.17) < 0.05, String(tier('sow').ups))
  assert.ok(Math.abs(tier('sow').ups! - tier('mount4').ups!) < 0.5, 'the +55% tier and the timed top mount agree')
  assert.ok(RUN_UPS > 38 && RUN_UPS < 45, 'the run anchor sits inside the measured on-foot pairs (38 to 43)')
  assert.ok(Math.abs(tier('selo').ups! - RUN_UPS * 1.65) < 0.01)
  assert.ok(Math.abs(tier('soc').ups! - RUN_UPS * 2.15) < 0.01)
  assert.equal(crossingTime(11506, tier('run').ups!), '4:38')
})

test('a tier no data answers has no speed, and says why; every tier has a basis', () => {
  for (const key of ['walk', 'mount1']) {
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
