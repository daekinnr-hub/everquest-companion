// levelingGuideClimbs.test.mts — the Leveling guide's climbs, next climb and crawls
// (src/shared/levelingGuideClimbs.ts).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  climbEdits,
  crawlsFromLog,
  GUIDE_CLASSES,
  GUIDE_RACES,
  guideClimbs,
  nextClimbMultiplier,
  nextClimbRank,
  penaltyText,
  reincarnatedSoFar
} from '../src/shared/levelingGuideClimbs'
import { tokenZones } from '../src/shared/levelingGuideToken'
import { KUNARK_LAUNCH } from '../src/shared/planner/statCaps'
import type { ProgressionSnap } from '../src/shared/progressionTypes'
import type { AASpendEvent, LevelEvent, LootEvent } from '../src/shared/types'

const MIN = 60_000
const T0 = new Date(2026, 9, 1, 12).getTime()
const at = (m: number): number => T0 + m * MIN

function snapOf(zones: [string, number, number][] = []): ProgressionSnap {
  return {
    expTs: [],
    expPct: [],
    expFlag: [],
    killTs: [],
    killZone: [],
    killCredit: [],
    witnessTs: [],
    recentKills: [],
    lootTs: [],
    zoneStart: zones.map((z) => at(z[1])),
    zoneEnd: zones.map((z) => at(z[2])),
    zoneName: zones.map((z) => z[0]),
    offlineStart: [],
    offlineEnd: [],
    offlineCamped: [],
    levelTs: [],
    levelValue: [],
    aaGainTs: [],
    aaGainAmount: [],
    lastTs: at(1000),
    windowStart: 0,
    dropped: 0
  }
}

const reinc = (m: number, race: string, rank: number): AASpendEvent[] => [
  { ts: at(m), ability: `Race Reincarnation: ${race}`, cost: 0 },
  { ts: at(m), ability: `Class Reincarnation: Warrior ${String(rank)}`, cost: 0, rank }
]
const ding = (m: number, level: number): LevelEvent => ({ ts: at(m), level })

const spends = [...reinc(100, 'Iksar', 2), ...reinc(300, 'Half Elf', 3)]
const levels = [ding(10, 40), ding(20, 41), ding(110, 2), ding(120, 3), ding(310, 2)]
const input = { levels, spends, snap: snapOf() }

test("one row per climb, newest first, then the time before the first; default = its loadout's highest count", () => {
  const rows = guideClimbs(input, {})
  assert.deepEqual(
    rows.map((r) => [r.key, r.status, r.level, r.rank, r.edited]),
    [
      [String(at(300)), 'climbing', 2, 3, false],
      [String(at(100)), 'unfinished', 3, 2, false],
      ['pre', 'before', 41, 1, false]
    ]
  )
  assert.equal(rows[0]?.race, 'Half Elf')
  assert.deepEqual(rows[0]?.classes, ['Warrior'])
})

test('an edit is marked and fed to the base rate; an edit back to the rule is not', () => {
  const rows = guideClimbs(input, { [String(at(100))]: 0, pre: 1 })
  assert.deepEqual(
    rows.map((r) => [r.rank, r.edited]),
    [
      [3, false],
      [0, true],
      [1, false]
    ]
  )
  assert.deepEqual(climbEdits(rows), { [String(at(100))]: 0 })
  assert.equal(penaltyText(3), '+30%')
  assert.equal(penaltyText(99), '+300%')
})

test('next climb: its most reincarnated race or class counts, never the character total (owner, 2026-12-05)', () => {
  const so = reincarnatedSoFar(input)
  assert.deepEqual([...so.races], [['Iksar', 1], ['Half Elf', 1]])
  assert.deepEqual([...so.classes], [['Warrior', 3]])
  assert.equal(nextClimbRank({ race: 'Iksar', classes: ['', '', ''] }, so), 1, 'Iksar once: +10%, not the 3 reincarnations in all')
  assert.equal(nextClimbRank({ race: 'Human', classes: ['Bard', 'Wizard', ''] }, so), 0)
  assert.equal(nextClimbRank({ race: 'Human', classes: ['Bard', 'Warrior', ''] }, so), 3)
  assert.equal(nextClimbMultiplier({ race: 'Iksar', classes: ['', '', ''] }, so)(50), 1.1)
  assert.equal(reincarnatedSoFar({ levels: [], spends: [], snap: snapOf() }).classes.size, 0)
  assert.ok(GUIDE_RACES.includes('Half Dark Elf') && GUIDE_RACES.includes('Kerran'))
  assert.equal(GUIDE_CLASSES.length, 16)
})

test('crawls: the first Reward Chest loot in a zone stay is one run, timed from entering the zone', () => {
  const snap = snapOf([
    ['Chardok', 0, 60],
    ['West Freeport', 60, 70],
    ['Chardok', 70, 100],
    ["Karnor's Castle 4 (Refined)", 100, 200]
  ])
  const loot: LootEvent[] = [
    { ts: at(20), item: 'Shiny Thing', source: 'Reward Chest' },
    { ts: at(25), item: 'Other Thing', source: 'Reward Chest' },
    { ts: at(65), item: 'Rat Ear', source: 'a rat' },
    { ts: at(90), item: 'Shiny Thing', source: 'Reward Chest' },
    { ts: at(150), item: 'Shiny Thing', source: 'Reward Chest' }
  ]
  const dc = crawlsFromLog(snap, loot)
  assert.deepEqual(dc, [
    ['Chardok', 2, 20],
    ["Karnor's Castle 4 (Refined)", 1, 50]
  ])
  const { zones } = tokenZones(dc, (z) => z === 'Chardok')
  assert.equal(zones.find((z) => z.zone === 'Chardok')?.pick, false) // hidden: never one of the five
  assert.equal(zones.find((z) => z.zone === "Karnor's Castle")?.pick, true)
})

test('the detected penalty says what it rests on; reached 50 is the climb first ding to 50', () => {
  const lv = [ding(5, 50), ding(10, 40), ding(20, 41), ding(110, 2), ding(120, 3), ding(200, 50), ding(250, 50), ding(310, 2)]
  const rows = guideClimbs({ levels: lv, spends, snap: snapOf() }, {})
  assert.deepEqual(
    rows.map((r) => [r.key, r.defaultRank, r.reachedTs]),
    [
      [String(at(300)), 3, null],
      [String(at(100)), 2, at(200)],
      ['pre', 1, at(5)]
    ]
  )
  assert.equal(rows[0]?.basis, 'Warrior reincarnated 3 times, the highest in this loadout (Half Elf 1, Warrior 3); levels 1-50')
  assert.equal(rows[1]?.basis, 'Warrior reincarnated 2 times, the highest in this loadout (Iksar 1, Warrior 2); levels 1-50')
  assert.equal(rows[2]?.basis, "1 reincarnation before the log's first one, from the rank its lines state (2)")
  const first = guideClimbs({ levels: [ding(10, 20), ding(110, 2)], spends: [{ ts: at(100), ability: 'Race Reincarnation: Iksar', cost: 0 }, { ts: at(100), ability: 'Class Reincarnation: Monk', cost: 0 }], snap: snapOf() }, {})
  assert.deepEqual(
    first.map((r) => [r.defaultRank, r.basis]),
    [
      [1, 'Iksar, Monk each reincarnated once; levels 1-50'],
      [0, "no reincarnation before the log's first one"]
    ]
  )
  const none = guideClimbs({ levels: [ding(10, 20)], spends: [], snap: snapOf() }, {})
  assert.deepEqual(
    none.map((r) => [r.key, r.defaultRank, r.basis, r.reachedTs]),
    [['pre', 0, 'no reincarnation in the log', null]]
  )
})

test('reached the cap is judged by each ding\'s own day: a 50 ding before Rulers of Kunark, a 55 ding after it (owner, 2026-11-29)', () => {
  const kunark = KUNARK_LAUNCH.getTime() // 2026-12-08 14:00 UTC, the launch downtime's start
  const old: LevelEvent = { ts: kunark - 3 * 86_400_000, level: 50 }
  const fifty: LevelEvent = { ts: kunark + 3_600_000, level: 50 }
  const top: LevelEvent = { ts: kunark + 7_200_000, level: 55 }
  const reached = (levels: LevelEvent[]): number | null => guideClimbs({ levels, spends: [], snap: snapOf() }, {})[0]?.reachedTs ?? null
  assert.equal(reached([old]), old.ts)
  assert.equal(reached([old, fifty]), old.ts, 'a 50 ding after launch is below the cap of its day')
  assert.equal(reached([{ ts: kunark - 86_400_000, level: 40 }, fifty]), null)
  assert.equal(reached([old, fifty, { ts: kunark + 5_000_000, level: 54 }, top]), top.ts)
})
