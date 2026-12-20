// The XP overlay's `Instance` filter (a tester, relayed by the owner 2026-12-14;
// requirements/xp-overlay.md): shared/instanceSlice.ts (which instance, active / paused / ended)
// and timeslice.ts 'instance' (the range and the exact zone line), read through `rangeStats`.
//
// The shapes are the owner's log's (2026-10-15 and 2026-12-14): `Player <You> creating instance The
// Plane of Fear <Id>.`, the zone line `The Plane of Fear - Group 4 (Refined)`, a LOADING out to The
// Feerrott and back, then `<You> has been removed from The Plane of Fear - Group.`; a group mate's
// instance by invite (`Veeshan's Peak - Group 2 (Adaptive)`) whose removal comes after you zoned
// out; and an instance whose zone line is the open world's own (`The Plane of Fear`). The engine
// turns those lines into the `crawlKills` live run (crawl_kills_tests.rs, instance_lines.rs); this
// file starts from that run and the zone timeline.

import test from 'node:test'
import assert from 'node:assert/strict'
import type { ProgressionSnap } from '../src/shared/progressionTypes'
import type { CrawlKillsSnap, CrawlLiveRun } from '../src/shared/crawlKills'
import { instanceCaption, instanceRead, instanceTitle } from '../src/shared/instanceSlice'
import { availableSlices, isSliceId, resolveSlice, sliceLabel } from '../src/shared/timeslice'
import { rangeStats } from '../src/shared/progressionStats'

const MIN = 60_000
const T0 = Date.parse('Thu Oct 15 20:00:00 2026')
const at = (m: number): number => T0 + m * MIN

const POF = 'The Plane of Fear - Group 4 (Refined)'

/** Zone lines and experience lines up to `lastMin`: each zone `[minute, name]`, each gain `[minute, pct]`. */
function snapOf(zones: [number, string][], exp: [number, number][], lastMin: number): ProgressionSnap {
  const z = zones.filter(([m]) => m <= lastMin)
  const e = exp.filter(([m]) => m < lastMin)
  return {
    expTs: e.map(([m]) => at(m)),
    expPct: e.map(([, p]) => p),
    expFlag: e.map(() => 0),
    killTs: [], killZone: [], killCredit: [],
    witnessTs: [], recentKills: [], lootTs: [],
    zoneStart: z.map(([m]) => at(m)),
    zoneEnd: z.map((_, i) => (i + 1 < z.length ? at(z[i + 1][0]) : 0)),
    zoneName: z.map(([, n]) => n),
    offlineStart: [], offlineEnd: [], offlineCamped: [],
    levelTs: [], levelValue: [], aaGainTs: [], aaGainAmount: [],
    lastTs: at(lastMin), windowStart: at(0), dropped: 0
  }
}

function crawlOf(live: Partial<CrawlLiveRun> & { zone: string; startTs: number }): CrawlKillsSnap {
  const run: CrawlLiveRun = {
    evidence: 'created', count: 0, you: 0, pet: 0, group: 0, guards: 0, other: 0, petsExcluded: 0, inside: true,
    ...live
  }
  return { live: run, runs: [] }
}

// The 2026-10-15 shape: the Feerrott, the instance at minute 10, out to the Feerrott at 20, back at
// 30, removed at 40, the open world at 41.
const ZONES: [number, string][] = [[0, 'The Feerrott'], [10, POF], [20, 'The Feerrott'], [30, POF], [41, 'The Plane of Fear']]
const EXP: [number, number][] = [[5, 9], [12, 2], [14, 2], [16, 2], [22, 5], [32, 2], [45, 5]]
const RUN = { zone: POF, instance: 1243, startTs: at(10) }

test('in the instance it is active; a LOADING out pauses it; back in, it goes on', () => {
  const inside = instanceRead(crawlOf(RUN), snapOf(ZONES, EXP, 18))
  assert.equal(inside?.status, 'active')
  assert.equal(instanceTitle(inside), 'Instance')
  const out = instanceRead(crawlOf({ ...RUN, inside: false }), snapOf(ZONES, EXP, 25))
  assert.equal(out?.status, 'paused')
  assert.equal(instanceTitle(out), 'Instance · paused')
  assert.equal(instanceCaption(out), `${POF} instance #1243, paused`)
  const back = instanceRead(crawlOf(RUN), snapOf(ZONES, EXP, 35))
  assert.equal(back?.status, 'active')
  assert.equal(back?.endTs, null)
})

test('the removal ends it, and the finished instance stays on screen', () => {
  const read = instanceRead(crawlOf({ ...RUN, removedTs: at(40) }), snapOf(ZONES, EXP, 50))
  assert.equal(read?.status, 'ended')
  assert.equal(read?.endTs, at(40))
  assert.equal(instanceTitle(read), 'Instance · ended')
})

test('the slice counts only the instance: its zone line, from the zone-in to the removal', () => {
  const snap = snapOf(ZONES, EXP, 50)
  const instance = instanceRead(crawlOf({ ...RUN, removedTs: at(40) }), snap)
  const bounds = { lo: at(0), hi: at(50) }
  const slice = resolveSlice({ snap, bounds, id: 'instance', instance, zoneScope: 'allTiers' })
  assert.equal(slice.label, 'Instance')
  assert.deepEqual(slice.range, { t0: at(10), t1: at(40) })
  // The exact zone line, whatever the app-wide tier choice: the open-world Plane of Fear is out.
  assert.equal(slice.zoneScope, 'exactTier')
  assert.equal(slice.zoneExactKey, POF.toLowerCase())
  const stats = rangeStats({ snap, range: slice.range, zoneKey: slice.zoneKey, zoneExactKey: slice.zoneExactKey })
  // 2+2+2 before the LOADING and 2 after it; the Feerrott's 5 (paused) and the 5 after removal are out.
  assert.equal(stats.expSamples, 4)
  assert.ok(Math.abs(stats.levelEquiv - 0.08) < 1e-9, String(stats.levelEquiv))
  // Time is the two stretches inside (10-20 and 30-40), as the Zone filter times a zone.
  assert.equal(stats.durationMs, 20 * MIN)
})

test('while it runs, the slice reaches the live edge and paused time does not count', () => {
  const snap = snapOf(ZONES, EXP, 25)
  const instance = instanceRead(crawlOf({ ...RUN, inside: false }), snap)
  const slice = resolveSlice({ snap, bounds: { lo: at(0), hi: at(25) }, id: 'instance', instance })
  assert.equal(slice.range.t1, at(25) + 1)
  const stats = rangeStats({ snap, range: slice.range, zoneKey: slice.zoneKey, zoneExactKey: slice.zoneExactKey })
  assert.equal(stats.expSamples, 3)
  assert.equal(stats.durationMs, 10 * MIN)
})

test("a group mate's instance by invite: out of it is paused, and the removal after you left ends it", () => {
  const VP = "Veeshan's Peak - Group 2 (Adaptive)"
  const zones: [number, string][] = [[0, 'The Skyfire Mountains'], [1, VP], [33, 'Cabilis']]
  const run = { zone: VP, startTs: at(1), evidence: 'invited' as const }
  assert.equal(instanceRead(crawlOf({ ...run, inside: false }), snapOf(zones, [], 33))?.status, 'paused')
  const ended = instanceRead(crawlOf({ ...run, inside: false, removedTs: at(33.5) }), snapOf(zones, [], 34))
  assert.equal(ended?.status, 'ended')
  assert.equal(instanceCaption(ended), `${VP} instance, ended`)
})

test("an instance whose zone line is the open world's own ends at the removal, not at the next zone line", () => {
  // 2026-12-12: `You have entered The Plane of Fear.` for the instance, the removal, then the same
  // line for the open world.
  const zones: [number, string][] = [[0, 'The Plane of Fear'], [2, 'The Plane of Fear'], [31, 'The Plane of Fear']]
  const read = instanceRead(crawlOf({ zone: 'The Plane of Fear', startTs: at(2), removedTs: at(30) }), snapOf(zones, [], 40))
  assert.equal(read?.status, 'ended')
})

test('with no instance in the log the filter says so, over an empty range', () => {
  const snap = snapOf(ZONES, EXP, 50)
  assert.equal(instanceRead({ live: null, runs: [] }, snap), null)
  assert.equal(instanceTitle(null), 'Instance · none')
  const slice = resolveSlice({ snap, bounds: { lo: at(0), hi: at(50) }, id: 'instance', instance: null })
  assert.equal(slice.caption, 'no instance')
  assert.equal(slice.range.t0, slice.range.t1)
  assert.equal(slice.zoneKey, null)
})

test('offered only where asked for, and a stored pick survives', () => {
  const snap = snapOf(ZONES, EXP, 50)
  const bounds = { lo: at(0), hi: at(50) }
  assert.ok(!availableSlices(snap, bounds).includes('instance'))
  assert.ok(availableSlices(snap, bounds, null, { instance: true }).includes('instance'))
  assert.ok(isSliceId('instance'))
  assert.equal(sliceLabel('instance'), 'Instance')
})
