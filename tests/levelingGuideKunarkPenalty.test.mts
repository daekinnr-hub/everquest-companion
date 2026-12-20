// The reincarnation penalty stops at the level held (src/shared/reincarnationPenalty.ts, rule 3; Kunark FAQ, plans/2026-11-28-kunark/sources.md: "Applies to any class for any
// level previously held before reincarnating (e.g. reinc cleric at 50, cap -> 55: modifier until 50)").
// A reincarnation made at 50 does not slow dings 51-55 after Rulers of Kunark (2026-12-08 14:00
// UTC); before launch no ding passes 50 and nothing changes. Both sides of the date.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guideFromLog, type GuideLogInput } from '../src/shared/levelingGuideLog'
import { penaltyBook } from '../src/shared/reincarnationPenalty'
import type { ProgressionSnap } from '../src/shared/progressionTypes'
import type { AASpendEvent, LevelEvent } from '../src/shared/types'

const MIN = 60_000
const day = (month: number, d: number, h = 12): number => new Date(2026, month, d, h).getTime()
const NOV_12 = day(10, 12)
const DEC_1 = day(11, 1)
const DEC_9 = day(11, 9)
const DEC_10 = day(11, 10)

test('reincarnations made at a cap below the level do not count at it', () => {
  const warrior = (rank: number | null) => [{ kind: 'Class' as const, name: 'Warrior', rank }]
  const book = penaltyBook([
    { ts: NOV_12, lines: warrior(2) }, // made at 50; one earlier reincarnation before the record
    { ts: DEC_10, lines: warrior(null) } // made at 55: Warrior's third
  ])
  assert.equal(book.rank(0, 50), 2, 'a ding at 50 is a level held')
  assert.equal(book.rank(0, 51), 0, '51 was never held by the two made at 50')
  assert.equal(book.rank(0, 55), 0)
  assert.equal(book.rank(1, 50), 3, 'all three slow the levels up to 50')
  assert.equal(book.rank(1, 53), 1, 'the one made at 55 slows 53; the two at 50 do not')
  assert.equal(book.rank(-1, 51), 1, 'the time before the record is never cut')
  assert.equal(penaltyBook([]).rank(0, 55), 0)
})

/** XP lines every 2 minutes stating 2%, one zone, over the hour before each ding pair's second ding. */
function snapOf(pairs: number[]): ProgressionSnap {
  const ts: number[] = []
  for (const t of pairs) for (let m = 2; m <= 60; m += 2) ts.push(t + m * MIN)
  ts.sort((a, b) => a - b)
  const first = Math.min(...pairs) - 10 * MIN
  return {
    expTs: ts,
    expPct: ts.map(() => 2),
    expFlag: ts.map(() => 0),
    killTs: ts,
    killZone: ts.map(() => 0),
    killCredit: ts.map(() => 0),
    witnessTs: [],
    recentKills: [],
    lootTs: [],
    zoneStart: [first],
    zoneEnd: [Math.max(...ts) + MIN],
    zoneName: ['A'],
    offlineStart: [],
    offlineEnd: [],
    offlineCamped: [],
    levelTs: [],
    levelValue: [],
    aaGainTs: [],
    aaGainAmount: [],
    coinTs: [],
    coinCopper: [],
    coinSold: [],
    lastTs: Math.max(...ts),
    windowStart: 0,
    dropped: 0
  }
}

test('base rate: a reincarnation at 50 multiplies dings to 50 on both sides of launch, never 51-55', () => {
  // one reincarnation (rank 1) on Nov 12, at the cap of 50
  const spends: AASpendEvent[] = [
    { ts: NOV_12, ability: 'Race Reincarnation: Iksar', cost: 0 },
    { ts: NOV_12, ability: 'Class Reincarnation: Warrior 1', cost: 0, rank: 1 }
  ]
  const ding = (t: number, level: number): LevelEvent => ({ ts: t, level })
  const pairs = [DEC_1, DEC_9, DEC_9 + 3 * 60 * MIN]
  const dings = [
    ding(NOV_12 + 10 * MIN, 2), // the climb back after the reincarnation (a ding to 5 or under)
    ding(DEC_1, 49),
    ding(DEC_1 + 60 * MIN, 50), // before launch, a level held: x1.1
    ding(DEC_9, 52),
    ding(DEC_9 + 60 * MIN, 53), // after launch, past the 50 it was made at: x1.0
    ding(DEC_9 + 3 * 60 * MIN, 49),
    ding(DEC_9 + 4 * 60 * MIN, 50) // after launch, but 50 was held: still x1.1
  ]
  const input: GuideLogInput = { snap: snapOf(pairs), dings, spends, loot: [], rate: 'base' }
  const rows = guideFromLog(input).data.levels
  const at = (level: number): number[] => rows.filter((r) => r[1] === level).map((r) => Math.round(r[3] * 1000) / 1000)
  assert.deepEqual(at(50), [2.2], 'two dings to 50, each x1.1 (Dec 1 and Dec 9)')
  assert.deepEqual(at(53), [1], 'the ding to 53 on Dec 9 carries no penalty')
  // a climb override counts reincarnations too, and is cut the same way past the level held
  const climb = String(NOV_12)
  const over = guideFromLog({ ...input, climbRanks: { [climb]: 3 } }).data.levels
  const ov = (level: number): number => Math.round((over.find((r) => r[1] === level)?.[3] ?? 0) * 1000) / 1000
  assert.equal(ov(50), 2.6, 'x1.3 at 50, both sides of launch')
  assert.equal(ov(53), 1.2, 'the override 3 less the one made at 50: x1.2')
})
