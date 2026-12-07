import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guideFromLog, type GuideLogInput } from '../src/shared/levelingGuideLog'
import type { ProgressionSnap } from '../src/shared/progressionTypes'

const MIN = 60_000
const T = new Date(2026, 9, 1, 12).getTime()
const at = (m: number): number => T + m * MIN

function input(): GuideLogInput {
  const ts = [0, 4, 8, 12, 16].map(at)
  const snap: ProgressionSnap = {
    expTs: ts, expPct: [20, 20, 20, 20, 20], expFlag: [4, 0, 4, 0, 4],
    killTs: ts, killZone: ts.map(() => 0), killCredit: ts.map(() => 0),
    witnessTs: [], recentKills: [], lootTs: [],
    zoneStart: [at(-1)], zoneEnd: [at(20)], zoneName: ['A'],
    offlineStart: [], offlineEnd: [], offlineCamped: [], levelTs: [], levelValue: [],
    aaGainTs: [], aaGainAmount: [], coinTs: [at(0), at(8), at(16)],
    coinCopper: [1000, 2000, 3000], coinSold: ['', '', ''],
    lastTs: at(16), windowStart: 0, dropped: 0
  }
  return {
    snap, dings: [{ ts: at(4), level: 2 }, { ts: at(12), level: 3 }],
    spends: [], rate: 'raw',
    loot: [0, 8, 16].map((m) => ({ ts: at(m), item: 'Mote of Major Potential' }))
  }
}

test('a Guide window clips both ends of active gaps and excludes outside coin and loot', () => {
  const log = guideFromLog({ ...input(), window: { from: at(5), to: at(10) } })
  assert.equal(log.activeHours, 5 / 60)
  assert.deepEqual(log.data.gold.map((r) => [r[0], r[1], r[2], r[4], r[5]]), [['A', 2, 'S', 2, 0]])
  assert.ok(Math.abs((log.data.gold[0]?.[3] ?? 0) - 5 / 60) < 1e-12)
  assert.deepEqual(log.data.motes, [['A', 2, 1, 'S']])
  assert.ok(Math.abs((log.data.visits?.farm.reduce((n, r) => n + r[3], 0) ?? 0) - 5 / 60) < 1e-12)
  assert.deepEqual(log.data.levels, [], 'partial level intervals must not become full levels')
})

test('a run starting at its first ding counts only subsequent complete levels', () => {
  const log = guideFromLog({ ...input(), window: { from: at(4), to: at(12) } })
  assert.equal(log.levelsMeasured, 1)
  assert.deepEqual(log.data.levels, [['A', 3, 'S', 1, 8 / 60]])
  assert.equal(log.activeHours, 8 / 60)
})

test('a first ding with an unknown beginning never imports earlier XP into a window', () => {
  const log = guideFromLog({ ...input(), window: { from: at(2), to: at(4) } })
  assert.deepEqual(log.data.levels, [])
  assert.equal(log.levelsMeasured, 0)
  assert.equal(log.levelsUnstated, 0)
})

test('coverage and unknown bonuses describe only XP within the window', () => {
  const log = guideFromLog({ ...input(), window: { from: at(6), to: at(10) } })
  assert.equal(log.since, at(6))
  assert.deepEqual(log.unknownBonus, { lines: 1, first: at(8) })
  for (const [from, to] of [[17, 20], [-10, -5], [5, 6]]) {
    const empty = guideFromLog({ ...input(), window: { from: at(from), to: at(to) } })
    assert.equal(empty.since, null)
    assert.deepEqual(empty.unknownBonus, { lines: 0, first: null })
  }
})

test('unwindowed Guide preserves its first level, activity, coin, loot and bonus totals', () => {
  const log = guideFromLog(input())
  assert.deepEqual(log.data.levels, [['A', 2, 'S', 1, 4 / 60], ['A', 3, 'S', 1, 8 / 60]])
  assert.equal(log.activeHours, 16 / 60)
  assert.equal(log.levelsMeasured, 2)
  assert.equal(log.data.gold.reduce((n, r) => n + r[4], 0), 6)
  assert.equal(log.data.motes.reduce((n, r) => n + r[2], 0), 3)
  assert.equal(log.since, at(0))
  assert.deepEqual(log.unknownBonus, { lines: 3, first: at(0) })
})

test('an undetected run uses an infinite empty window without falling back to all data', () => {
  const log = guideFromLog({ ...input(), window: { from: Infinity, to: Infinity } })
  assert.deepEqual(log.data, { levels: [], gold: [], motes: [], dc: [], visits: { levels: [], farm: [] } })
  assert.equal(log.activeHours, 0)
  assert.equal(log.since, null)
  assert.equal(log.levelsMeasured, 0)
  assert.equal(log.levelsUnstated, 0)
  assert.deepEqual(log.unknownBonus, { lines: 0, first: null })
})

test('a clipped gap uses the level and mode at the window end, before a later ding or party XP', () => {
  const data = input()
  data.snap.expFlag[3] = 2
  const log = guideFromLog({ ...data, window: { from: at(8), to: at(10) } })
  assert.deepEqual(log.data.gold, [['A', 2, 'S', 2 / 60, 2, 0]])
  assert.deepEqual(log.data.visits?.farm, [['A', 2, 'S', 2 / 60, 2, 0, 1, at(-1)]])
})

test('windowed farm time splits at level 10, including gaps ending on or crossing the ding', () => {
  for (const tenth of [8, 6]) {
    const data = input()
    data.dings = [{ ts: at(0), level: 9 }, { ts: at(tenth), level: 10 }]
    const log = guideFromLog({ ...data, window: { from: at(0), to: at(16) } })
    const hoursAt = (level: number): number => log.data.gold.filter((r) => r[1] === level).reduce((n, r) => n + r[3], 0)
    assert.ok(Math.abs(hoursAt(9) - tenth / 60) < 1e-12)
    assert.ok(Math.abs(hoursAt(10) - (16 - tenth) / 60) < 1e-12)
    assert.ok(Math.abs(hoursAt(9) + hoursAt(10) - log.activeHours) < 1e-12)
    assert.ok(Math.abs((log.data.visits?.farm.filter((r) => r[1] === 9).reduce((n, r) => n + r[3], 0) ?? 0) - tenth / 60) < 1e-12)
    const whole = guideFromLog(data)
    assert.equal(whole.data.gold.find((r) => r[1] === 9)?.[3], 4 / 60, 'unwindowed endpoint attribution is unchanged')
    assert.equal(whole.data.gold.find((r) => r[1] === 10)?.[3], 12 / 60)
  }
})
