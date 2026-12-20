// factionLadder.test.mts — the /con ladder as an equal-width strip (factionTiers.ts).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  TIER_BANDS,
  factionTier,
  ladderPosition,
  nextTier,
  tierRange,
  tierRangeShort
} from '../src/renderer/src/features/factions/factionTiers'
import { CONSIDER_FACTION_COLOR } from '../src/shared/considerFaction'
import { contrastRatio } from '../src/shared/quests/questLegend'

test('the bands run hostile to friendly, edge to edge, over the whole scale', () => {
  assert.equal(TIER_BANDS[0].faction, 'scowls')
  assert.equal(TIER_BANDS[0].floor, -2000)
  assert.equal(TIER_BANDS[TIER_BANDS.length - 1].faction, 'ally')
  assert.equal(TIER_BANDS[TIER_BANDS.length - 1].ceiling, 2000)
  for (let i = 1; i < TIER_BANDS.length; i++) {
    assert.equal(TIER_BANDS[i].floor, TIER_BANDS[i - 1].ceiling + 1)
  }
  for (const b of TIER_BANDS) assert.equal(factionTier(b.floor), b.faction)
})

test('a standing sits inside its own band, each band the same width', () => {
  const w = 1 / TIER_BANDS.length
  TIER_BANDS.forEach((b, i) => {
    const p = ladderPosition(b.floor)
    assert.ok(Math.abs(p - i * w) < 1e-9, `${b.faction} starts its band`)
    assert.ok(ladderPosition(b.ceiling) < (i + 1) * w)
  })
  assert.equal(ladderPosition(-5000), 0)
  assert.ok(ladderPosition(5000) <= 1)
})

test('the next rung up, and none at ally', () => {
  assert.deepEqual(nextTier(268)?.faction, 'kindly')
  assert.equal(nextTier(268)?.floor, 500)
  assert.equal(nextTier(-1)?.faction, 'indifferent')
  assert.equal(nextTier(1500), null)
})

test('the legend states each rung range, long and short (owner, 2026-12-07: the ranges back inside the bars)', () => {
  const byName = Object.fromEntries(TIER_BANDS.map((b) => [b.faction, [tierRange(b), tierRangeShort(b)]]))
  assert.deepEqual(byName.scowls, ['-2000 to -751', '-2000…-751'])
  assert.deepEqual(byName.threatening, ['-750 to -501', '-750…-501'])
  assert.deepEqual(byName.dubious, ['-500 to -101', '-500…-101'])
  assert.deepEqual(byName.apprehensive, ['-100 to -1', '-100…-1'])
  assert.deepEqual(byName.indifferent, ['0 to 99', '0…99'])
  assert.deepEqual(byName.amiably, ['100 to 499', '100…499'])
  assert.deepEqual(byName.kindly, ['500 to 749', '500…749'])
  assert.deepEqual(byName.warmly, ['750 to 1099', '750…1099'])
  assert.deepEqual(byName.ally, ['1100 to 2000', '1100…2000'])
})

test('the legend text (black) reads at 4.5:1 or better on every rung colour', () => {
  for (const b of TIER_BANDS) {
    const c = contrastRatio('#000000', CONSIDER_FACTION_COLOR[b.faction])
    assert.ok(c >= 4.5, `${b.faction} ${CONSIDER_FACTION_COLOR[b.faction]}: ${c.toFixed(2)}`)
  }
})
