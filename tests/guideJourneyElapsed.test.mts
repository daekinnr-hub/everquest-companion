import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guideJourneyElapsed, type GuideJourneyElapsedInput } from '../src/shared/guideJourneyElapsed'

const MIN = 60_000
const T = new Date(2026, 11, 5, 12).getTime()
const at = (m: number): number => T + m * MIN

function input(): GuideJourneyElapsedInput {
  return {
    snap: {
      expTs: [at(5), at(25)], expPct: [10, 10], expFlag: [0, 0],
      killTs: [at(5), at(25)], killZone: [0, 0], killCredit: [0, 0],
      witnessTs: [], recentKills: [], lootTs: [],
      zoneStart: [at(0)], zoneEnd: [0], zoneName: ['Permafrost'],
      offlineStart: [], offlineEnd: [], offlineCamped: [], levelTs: [], levelValue: [],
      aaGainTs: [], aaGainAmount: [], lastTs: at(30), windowStart: 0, dropped: 0
    },
    dings: [{ ts: at(0), level: 9 }], spends: [], from: at(0)
  }
}

function minutes(data: ReturnType<typeof guideJourneyElapsed>): number {
  return data.gold.reduce((sum, row) => sum + row[3], 0) * 60
}

function close(actual: number, expected: number): void {
  assert.ok(Math.abs(actual - expected) < 1e-10, `${String(actual)} != ${String(expected)}`)
}

test('real time includes preparation, idle gaps beyond ten minutes and the last part of a visit', () => {
  const data = guideJourneyElapsed(input())
  close(minutes(data), 30)
  assert.deepEqual(data.gold.map((r) => [r[0], r[1], r[2], r[4], r[5]]), [['Permafrost', 9, 'S', 0, 0]])
  assert.deepEqual([data.levels, data.motes, data.dc], [[], [], []])
})

test('recorded offline gaps are excluded, including gaps crossing a zone boundary', () => {
  const o = input()
  Object.assign(o.snap, {
    zoneStart: [at(0), at(15)], zoneEnd: [at(15), 0], zoneName: ['Permafrost', 'Hub'],
    offlineStart: [at(10)], offlineEnd: [at(20)], offlineCamped: [1]
  })
  const data = guideJourneyElapsed(o)
  close(minutes(data), 20)
  close((data.gold.find((r) => r[0] === 'Permafrost')?.[3] ?? 0) * 60, 10)
  close((data.gold.find((r) => r[0] === 'Hub')?.[3] ?? 0) * 60, 10)
})

test('run and selection boundaries clip elapsed time at both edges', () => {
  close(minutes(guideJourneyElapsed({ ...input(), from: at(7), to: at(23) })), 16)
  const o = input()
  Object.assign(o.snap, { offlineStart: [at(10)], offlineEnd: [at(20)], offlineCamped: [1] })
  close(minutes(guideJourneyElapsed({ ...o, from: at(12), to: at(25) })), 5)
  close(minutes(guideJourneyElapsed({ ...o, from: at(5), to: at(12) })), 5)
})

test('open and closed zone intervals both stop at the snapshot last event, never at wall clock', () => {
  close(minutes(guideJourneyElapsed({ ...input(), to: at(100) })), 30)
  const o = input()
  o.snap.zoneEnd = [at(100)]
  close(minutes(guideJourneyElapsed(o)), 30)
  o.snap.zoneEnd = [at(20)]
  close(minutes(guideJourneyElapsed(o)), 20)
})

test('time ending exactly at a ding belongs entirely to the previous level', () => {
  const o = input()
  o.dings = [...o.dings, { ts: at(10), level: 10 }]
  const data = guideJourneyElapsed(o)
  close((data.gold.find((r) => r[1] === 9)?.[3] ?? 0) * 60, 10)
  close((data.gold.find((r) => r[1] === 10)?.[3] ?? 0) * 60, 20)
  assert.deepEqual(guideJourneyElapsed({ ...o, to: at(10) }).gold.map((r) => r[1]), [9])
})

test('unresolved level spans are omitted instead of attributing idle time to a guessed level', () => {
  const o = input()
  o.dings = [{ ts: at(0), level: 9 }, { ts: at(20), level: 3 }]
  Object.assign(o.snap, { expTs: [], expPct: [], expFlag: [] })
  const data = guideJourneyElapsed(o)
  close(minutes(data), 10)
  assert.deepEqual(data.gold.map((r) => r[1]), [3])
})

test('mode changes split elapsed time at XP timestamps, with the Guide first-XP fallback', () => {
  const o = input()
  Object.assign(o.snap, { expTs: [at(5), at(10), at(20)], expPct: [10, 10, 10], expFlag: [2, 0, 2] })
  const data = guideJourneyElapsed(o)
  close((data.gold.find((r) => r[2] === 'G')?.[3] ?? 0) * 60, 20)
  close((data.gold.find((r) => r[2] === 'S')?.[3] ?? 0) * 60, 10)
  Object.assign(o.snap, { expTs: [], expPct: [], expFlag: [] })
  assert.deepEqual(guideJourneyElapsed(o).gold.map((r) => r[2]), ['S'])
})

test('zone, offline and XP coverage floors bound elapsed time; unrelated coin floors do not', () => {
  for (const group of ['zone', 'offline', 'exp'] as const) {
    const o = input()
    o.snap.floors = { [group]: at(12), coin: at(29) }
    close(minutes(guideJourneyElapsed(o)), 18)
  }
  const o = input()
  o.snap.windowStart = at(12)
  close(minutes(guideJourneyElapsed(o)), 18)
})

test('no levels, no zones, unknown zones and empty windows produce no rows', () => {
  assert.deepEqual(guideJourneyElapsed({ ...input(), dings: [] }).gold, [])
  for (const [from, to] of [[30, 40], [20, 10], [10, 10]]) {
    assert.deepEqual(guideJourneyElapsed({ ...input(), from: at(from), to: at(to) }).gold, [])
  }
  assert.deepEqual(guideJourneyElapsed({ ...input(), from: Infinity }).gold, [])
  const o = input()
  o.snap.zoneName = ['']
  assert.deepEqual(guideJourneyElapsed(o).gold, [])
  Object.assign(o.snap, { zoneStart: [], zoneEnd: [], zoneName: [] })
  assert.deepEqual(guideJourneyElapsed(o).gold, [])
})

test('a recorded reincarnation splits the previous level from the new level-one span', () => {
  const o = input()
  o.dings = [{ ts: at(0), level: 50 }, { ts: at(20), level: 2 }]
  o.spends = [
    { ts: at(10), ability: 'Race Reincarnation: Iksar', cost: 0 },
    { ts: at(10), ability: 'Class Reincarnation: Warrior', cost: 0 }
  ]
  const data = guideJourneyElapsed(o)
  assert.deepEqual(data.gold.map((r) => r[1]), [50, 1, 2])
  for (const row of data.gold) close(row[3] * 60, 10)
})
