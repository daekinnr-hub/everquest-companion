// levelingGuideExact.test.mts — the Leveling guide over the engine's exact columns (2026-11-28):
// XP event boosts by the bonus bit (src/shared/levelingGuideXp.ts), crawls from completion lines
// (levelingGuideClimbs.ts playerCrawls), each climb's penalty measured from XP per kill
// (levelingGuideMeasure.ts).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { xpBoosts, EXP_BONUS } from '../src/shared/levelingGuideXp'
import { playerCrawls, guideClimbs } from '../src/shared/levelingGuideClimbs'
import { dropCapped, measureFactor } from '../src/shared/levelingGuideMeasure'
import type { ProgressionSnap } from '../src/shared/progressionTypes'
import type { AASpendEvent, LevelEvent } from '../src/shared/types'

const MIN = 60_000
const OCT = new Date(2026, 9, 1, 12).getTime()
const NOV = new Date(2026, 10, 27, 12).getTime() // inside the Nov 25-30 +10% event
const SEP = new Date(2026, 8, 5, 12).getTime() // inside the Sep 3-7 +25% event

function snap(over: Partial<ProgressionSnap>): ProgressionSnap {
  return {
    expTs: [], expPct: [], expFlag: [], killTs: [], killZone: [], killCredit: [], witnessTs: [], recentKills: [],
    lootTs: [], zoneStart: [], zoneEnd: [], zoneName: [], offlineStart: [], offlineEnd: [], offlineCamped: [],
    levelTs: [], levelValue: [], aaGainTs: [], aaGainAmount: [], lastTs: OCT + 10_000 * MIN, windowStart: 0, dropped: 0,
    ...over
  }
}

test('XP events: a bonus line is divided by its event; a plain line only where the window has no bonus line', () => {
  const b = xpBoosts(snap({ expTs: [NOV, NOV + MIN, SEP, OCT], expFlag: [EXP_BONUS, 0, 0, EXP_BONUS] }))
  assert.equal(b.factor(NOV, EXP_BONUS), 1.1)
  assert.equal(b.factor(NOV + MIN, 0), 1) // the Nov window has bonus lines: a plain line there is plain
  assert.equal(b.factor(SEP, 0), 1.25) // the Sep window has none (folded before the bit): dates decide
  assert.equal(b.factor(OCT, EXP_BONUS), 1) // a bonus outside every known event is left as recorded...
  assert.equal(b.unknown, 1) // ...and counted
  assert.equal(b.unknownFirst, OCT)
})

test('crawls: each completion timed from entering its zone; a task update marks it counted, a held line held', () => {
  const s = snap({
    zoneStart: [OCT, OCT + 30 * MIN, OCT + 60 * MIN],
    zoneEnd: [OCT + 30 * MIN, OCT + 60 * MIN, 0],
    zoneName: ['Kedge Keep', 'West Freeport', "Nagafen's Lair"],
    crawlTs: [OCT + 20 * MIN, OCT + 74 * MIN, OCT + 90 * MIN],
    tokenTs: [OCT + 20 * MIN, OCT + 74 * MIN + 1000, OCT + 90 * MIN],
    tokenStep: ['updated', 'held', 'given']
  })
  const c = playerCrawls(s, [])
  assert.equal(c.exact, true)
  assert.deepEqual([c.runs, c.counted, c.held, c.tokens], [3, 1, 1, 1])
  assert.deepEqual(c.rows, [
    ['Kedge Keep', 1, 20],
    ["Nagafen's Lair", 2, 22]
  ])
  // A snapshot from before the completion column falls back to the Reward Chest proxy.
  const old = playerCrawls(snap({ zoneStart: [OCT], zoneEnd: [0], zoneName: ['Kedge Keep'] }), [{ ts: OCT + 15 * MIN, item: 'x', source: 'Reward Chest' }])
  assert.equal(old.exact, false)
  assert.deepEqual(old.rows, [['Kedge Keep', 1, 15]])
})

const kill = (mob: string, level: number, pct: number) => ({ key: `${mob}|${String(level)}|Befallen`, pct })

test('measure: the +10% step with the most exact pairs wins with a clear margin; capped kills are left out', () => {
  const ref = [kill('a ghoul', 11, 5.5), kill('a ghoul', 11, 6.6), kill('a rat', 11, 2.2), kill('a skeleton', 12, 4.4)]
  const climb = [kill('a ghoul', 11, 5), kill('a ghoul', 11, 6), kill('a rat', 11, 2), kill('a skeleton', 12, 4)]
  const few = measureFactor(ref, climb)
  assert.equal(few.factor, null) // 4 pairs on x1.10: under the bar
  const many = (list: typeof ref, n: number) => Array.from({ length: n }, () => list).flat()
  const m = measureFactor(many(ref, 3), many(climb, 3))
  assert.equal(m.factor, 1.1)
  assert.ok(m.matches >= 10 && m.runnerUp * 3 <= m.matches)
  // The same percent from two different mobs at one level is the cap: it says nothing.
  const capped = dropCapped([kill('a ghoul', 11, 9.36), kill('a rat', 11, 9.36), kill('a ghoul', 11, 5)])
  assert.deepEqual(capped.map((k) => k.pct), [5])
  // A reference at +20% scales the ratio: x1.3 / x1.2 pairs read as +30%.
  const r20 = measureFactor(many([kill('a ghoul', 11, 6.5)], 4), many([kill('a ghoul', 11, 6)], 4), 1.2)
  assert.equal(r20.factor, 1.3)
})

test('measure: a stronger ratio off the steps is reported beside the step, never as the factor', () => {
  const ref = Array.from({ length: 12 }, () => kill('a ghoul', 11, 11))
  const climb = [...Array.from({ length: 2 }, () => kill('a ghoul', 11, 10)), ...Array.from({ length: 3 }, () => kill('a ghoul', 11, 8.75))]
  const m = measureFactor(ref, climb)
  assert.equal(m.factor, 1.1) // 24 pairs on x1.10
  assert.deepEqual(m.offStep, { ratio: 1.257, pairs: 36 }) // 11 / 8.75
})

test('climbs: the measured penalty sits beside the detected one, from the per-kill columns', () => {
  const R = OCT + 1000 * MIN
  const spends: AASpendEvent[] = [
    { ts: R, ability: 'Race Reincarnation: Iksar', cost: 0 },
    { ts: R, ability: 'Class Reincarnation: Warrior', cost: 0 }
  ]
  const levels: LevelEvent[] = [{ ts: OCT, level: 11 }, { ts: OCT + 900 * MIN, level: 12 }, { ts: R + MIN, level: 2 }, { ts: R + 2 * MIN, level: 11 }]
  // 12 reference kills at level 11 paying 5.5, 12 in the climb (after its ding to 11) paying 5.
  const ref = Array.from({ length: 12 }, (_v, i) => OCT + (10 + i) * MIN)
  const clm = Array.from({ length: 12 }, (_v, i) => R + (10 + i) * MIN)
  const s = snap({
    zoneStart: [OCT - MIN],
    zoneEnd: [0],
    zoneName: ['Befallen'],
    killTs: [...ref, ...clm],
    killZone: [...ref, ...clm].map(() => 0),
    killCredit: [...ref, ...clm].map(() => 0),
    killName: [...ref, ...clm].map(() => 0),
    killNames: ['a ghoul'],
    killExpPct: [...ref.map(() => 5.5), ...clm.map(() => 5)],
    killExpFlag: [...ref, ...clm].map(() => 0),
    lastTs: R + 100 * MIN
  })
  const rows = guideClimbs({ levels, spends, snap: s }, {})
  const climb = rows.find((r) => r.ts === R)
  assert.equal(climb?.measured?.factor, 1.1)
  assert.equal(climb?.measuredRank, 1)
  assert.equal(climb?.defaultRank, 1)
  assert.equal(rows.find((r) => r.ts === null)?.measured, null)
  // Without the per-kill columns nothing is measured.
  const bare = guideClimbs({ levels, spends, snap: snap({ zoneStart: [OCT - MIN], zoneEnd: [0], zoneName: ['Befallen'] }) }, {})
  assert.equal(bare.find((r) => r.ts === R)?.measured, null)
})

// R3 (owner, 2026-12-05): "match by the mob's level from /con (+ player level + zone) instead of the
// mob's name". A kill's `lv` is its con level, the player's level and the zone.
const conned = (mob: string, con: number, level: number, pct: number) => ({ ...kill(mob, level, pct), lv: `${String(con)}|${String(level)}|Befallen` })

test('measure by con level: two mobs of one level pair, one name at two levels does not, no pair counts twice', () => {
  const many = <T>(list: T[], n: number): T[] => Array.from({ length: n }, () => list).flat()
  // Never the same name on both sides: only the con level can pair them.
  const ref = many([conned('a gnoll prisoner', 25, 25, 1.9)], 4)
  const climb = many([conned('a Lteth Mal Gnoll', 25, 25, 1.727), conned('a Lteth Mas Gnoll', 25, 25, 1.727)], 2)
  const m = measureFactor(ref, climb)
  assert.equal(m.factor, 1.1) // 16 pairs: 1.9 / 1.727
  assert.equal(m.byLevel, 16)
  assert.equal(m.keys, 1)
  // The same name conned at two levels: only the pairs at one level count.
  const twoLevels = measureFactor(many([conned('a Tesch Mas Gnoll', 30, 25, 3.12)], 4), [...many([conned('a Tesch Mas Gnoll', 30, 25, 2.836)], 3), conned('a Tesch Mas Gnoll', 31, 25, 3.1)])
  assert.equal(twoLevels.matches, 12, 'the level-31 kill does not pair with the level-30 reference')
  assert.equal(twoLevels.factor, 1.1)
  // A conned pair is counted on the con key only, never again on the name key.
  const same = measureFactor(many([conned('a ghoul', 20, 11, 5.5)], 4), many([conned('a ghoul', 20, 11, 5)], 3))
  assert.equal(same.matches, 12)
  // An archive folded before the column still pairs by name with a conned climb.
  const old = measureFactor(many([kill('a ghoul', 11, 5.5)], 4), many([conned('a ghoul', 20, 11, 5)], 3))
  assert.deepEqual([old.factor, old.matches, old.byLevel], [1.1, 12, 0])
})

test('capped: two names at one con level paying one percent are XP following the level, not the cap', () => {
  const kept = dropCapped([conned('a gnoll prisoner', 25, 25, 1.724), conned('a Lteth Mal Gnoll', 25, 25, 1.724), kill('a gnoll prisoner', 25, 1.724)])
  assert.equal(kept.length, 3)
  // Two con levels paying one percent are the cap; an unconned name beside them is a third mob.
  assert.equal(dropCapped([conned('a ghoul', 14, 11, 9.36), conned('a rat', 16, 11, 9.36), conned('a bat', 14, 11, 5)]).length, 1)
  assert.equal(dropCapped([conned('a ghoul', 14, 11, 9.36), kill('a rat', 11, 9.36)]).length, 0)
})

// R2 (owner, 2026-12-05): "also measure against the player's own earlier climbs whose penalty is known".
test('climbs: an earlier climb joins the reference at its known penalty, measured first', () => {
  const R1 = OCT + 1000 * MIN
  const R2 = OCT + 3000 * MIN
  const reinc = (ts: number, rank: number): AASpendEvent[] => [
    { ts, ability: rank === 1 ? 'Race Reincarnation: Iksar' : `Race Reincarnation: Iksar ${String(rank)}`, cost: 0, ...(rank === 1 ? {} : { rank }) },
    { ts, ability: rank === 1 ? 'Class Reincarnation: Warrior' : `Class Reincarnation: Warrior ${String(rank)}`, cost: 0, ...(rank === 1 ? {} : { rank }) }
  ]
  const spends = [...reinc(R1, 1), ...reinc(R2, 2)]
  const levels: LevelEvent[] = [
    { ts: OCT, level: 11 }, { ts: OCT + 900 * MIN, level: 12 },
    { ts: R1 + MIN, level: 2 }, { ts: R1 + 2 * MIN, level: 11 }, { ts: R1 + 900 * MIN, level: 12 }, { ts: R1 + 1000 * MIN, level: 13 },
    { ts: R2 + MIN, level: 2 }, { ts: R2 + 2 * MIN, level: 12 }, { ts: R2 + 900 * MIN, level: 13 }
  ]
  const at = (t0: number, n: number): number[] => Array.from({ length: n }, (_v, i) => t0 + (10 + i) * MIN)
  // Before: a ghoul at 11 (5.5). Climb 1 (+10%): a ghoul at 11 (5) and a rat at 12 (2.2).
  // Climb 2 (+20%): a rat at 12 only, which nobody killed before the first reincarnation.
  const pre = at(OCT, 12)
  const c1ghoul = at(R1, 12)
  const c1rat = at(R1 + 900 * MIN, 12)
  const c2rat = at(R2 + 2 * MIN, 12)
  const ts = [...pre, ...c1ghoul, ...c1rat, ...c2rat]
  const s = snap({
    zoneStart: [OCT - MIN], zoneEnd: [0], zoneName: ['Befallen'],
    killTs: ts, killZone: ts.map(() => 0), killCredit: ts.map(() => 0), killExpFlag: ts.map(() => 0),
    killName: [...pre.map(() => 0), ...c1ghoul.map(() => 0), ...c1rat.map(() => 1), ...c2rat.map(() => 1)],
    killNames: ['a ghoul', 'a rat'],
    // climb 1's rat x1.1 = 2.42; climb 2 at +20% pays 2.42 / 1.2
    killExpPct: [...pre.map(() => 5.5), ...c1ghoul.map(() => 5), ...c1rat.map(() => 2.2), ...c2rat.map(() => 2.42 / 1.2)],
    lastTs: R2 + 2000 * MIN
  })
  const rows = guideClimbs({ levels, spends, snap: s }, {})
  const c1 = rows.find((r) => r.ts === R1)
  const c2 = rows.find((r) => r.ts === R2)
  assert.deepEqual([c1?.measured?.factor, c1?.measured?.refClimbs], [1.1, 0])
  assert.deepEqual([c2?.measured?.factor, c2?.measuredRank, c2?.measured?.refClimbs], [1.2, 2, 1])
  // Climb 1's MEASURED x1.1 is what it joins at, even where an override says otherwise.
  const edited = guideClimbs({ levels, spends, snap: s }, { [String(R1)]: 3 })
  assert.equal(edited.find((r) => r.ts === R2)?.measured?.factor, 1.2)
})

test('crawls: the running token task counts its zones since the last token; a token held stops it (owner log, Nov 19-20)', () => {
  // The owner's log, 2026-11-19, every completion: `You have completed the Dungeon Crawl and earned reward loot!`,
  // then in the same second `You have been assigned the task 'Dungeon Crawler's Reincarnation Token'.` (the first only)
  // and `Your task 'Dungeon Crawler's Reincarnation Token' has been updated.` twice; the fifth adds
  // `You have been given: Dungeon Crawlers Reincarnation Token`. On Nov 20 a crawl gets `You were unable to receive the
  // task for a new Dungeon Crawlers Reincarnation Token because you already have a token.`
  const at = (d: number, h: number, m: number, s: number): number => new Date(2026, 10, d, h, m, s).getTime()
  const stays: [string, number, number][] = [
    ['The Ruins of Old Guk', at(18, 23, 28, 40), at(19, 0, 5, 6)],
    ['Permafrost Keep', at(19, 21, 24, 10), at(19, 21, 44, 5)],
    ["Nagafen's Lair", at(19, 21, 45, 52), at(19, 22, 3, 26)],
    ['Kedge Keep', at(19, 22, 6, 25), at(19, 22, 30, 38)],
    ['The Ruins of Old Paineel', at(19, 22, 35, 15), at(20, 0, 4, 41)],
    ["Nagafen's Lair", at(20, 19, 9, 32), at(20, 19, 24, 9)]
  ]
  const done = [at(19, 0, 1, 47), at(19, 21, 41, 37), at(19, 22, 0, 5), at(19, 22, 27, 4), at(19, 23, 56, 14), at(20, 19, 23, 13)]
  const lines: [number, string][] = [
    [done[0], 'assigned'], [done[0], 'updated'], [done[0], 'updated'],
    ...done.slice(1, 5).flatMap((t): [number, string][] => [[t, 'updated'], [t, 'updated']]),
    [done[4], 'given'],
    [done[5], 'held']
  ]
  const upTo = (n: number, last: number) => {
    const keep = lines.filter(([t]) => t <= last)
    return snap({
      zoneStart: stays.slice(0, n).map((s) => s[1]),
      zoneEnd: stays.slice(0, n).map((s) => s[2]),
      zoneName: stays.slice(0, n).map((s) => s[0]),
      crawlTs: done.filter((t) => t <= last),
      tokenTs: keep.map(([t]) => t),
      tokenStep: keep.map(([, s]) => s)
    })
  }
  // after Kedge Keep: four of five counted, in order
  const four = playerCrawls(upTo(4, done[3]), [])
  assert.deepEqual(four.toward, ['The Ruins of Old Guk', 'Permafrost Keep', "Nagafen's Lair", 'Kedge Keep'])
  assert.equal(four.holding, false)
  assert.equal(four.counted, 4)
  // Old Paineel earns the token in its own second: that crawl closes this task, and a token is held
  const given = playerCrawls(upTo(5, done[4]), [])
  assert.deepEqual([given.toward, given.holding, given.counted, given.tokens], [[], true, 5, 1])
  // the refused crawl next day counts toward nothing
  const refused = playerCrawls(upTo(6, done[5]), [])
  assert.deepEqual([refused.toward, refused.holding, refused.held], [[], true, 1])
})
