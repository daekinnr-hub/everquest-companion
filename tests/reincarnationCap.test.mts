// The base stat cap after reincarnations (src/shared/reincarnationCap.ts): hard with none, soft and
// raised by 10 a reincarnation (11 from Rulers of Kunark), 5 a Human rank and 3 a Half Elf rank.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  BASE_STAT_CAP,
  HALF_ELF_AA,
  HUMAN_AA,
  RULERS_OF_KUNARK,
  SOFT_CAP_OVER,
  reincarnationStatCap,
  statCapCaption,
  statCapOf
} from '../src/shared/reincarnationCap'
import { rankAas, rankAasFrom } from '../src/shared/aaRanks'
import { ATTRIBUTES, KUNARK_LAUNCH, attributeCaps, countedAmount } from '../src/shared/planner/statCaps'
import { reincarnations } from '../src/shared/reincarnationClimbs'
import type { AASpendEvent, LevelEvent } from '../src/shared/types'

const BEFORE = new Date(2026, 10, 20, 12).getTime()
const AFTER = KUNARK_LAUNCH.getTime() + 1000

test('no reincarnation: the cap is hard at 510', () => {
  assert.deepEqual(reincarnationStatCap({ reincarnationTimes: [], humanRanks: 0, halfElfRanks: 0 }), {
    value: 510,
    over: 0,
    reincarnations: 0
  })
  assert.equal(BASE_STAT_CAP, 510)
  assert.equal(reincarnationStatCap({ reincarnationTimes: [], humanRanks: 0, halfElfRanks: 0, hardCap: 400 }).value, 400)
})

test('one reincarnation before Rulers of Kunark is 520, one on or after it 521, both soft', () => {
  assert.deepEqual(reincarnationStatCap({ reincarnationTimes: [BEFORE], humanRanks: 0, halfElfRanks: 0 }), {
    value: 520,
    over: 0.2,
    reincarnations: 1
  })
  assert.equal(reincarnationStatCap({ reincarnationTimes: [AFTER], humanRanks: 0, halfElfRanks: 0 }).value, 521)
  assert.equal(reincarnationStatCap({ reincarnationTimes: [RULERS_OF_KUNARK], humanRanks: 0, halfElfRanks: 0 }).value, 521)
  assert.equal(reincarnationStatCap({ reincarnationTimes: [RULERS_OF_KUNARK - 1], humanRanks: 0, halfElfRanks: 0 }).value, 520)
})

test('one of each, Human 2 ranks and Half Elf 1: 510 + 10 + 11 + 10 + 3 = 544', () => {
  assert.deepEqual(reincarnationStatCap({ reincarnationTimes: [AFTER, BEFORE], humanRanks: 2, halfElfRanks: 1 }), {
    value: 544,
    over: SOFT_CAP_OVER,
    reincarnations: 2
  })
  assert.equal(SOFT_CAP_OVER, 0.2)
})

test('from ranked AAs: the race ranks are read by their log names', () => {
  const ranked = rankAas([], { [HUMAN_AA]: 2, [HALF_ELF_AA]: 1 })
  assert.equal(statCapOf(ranked, [AFTER, BEFORE]).value, 544)
  assert.equal(statCapOf(ranked, []).value, 510)
})

test('the reincarnations come from the log with their race', () => {
  const at = (ts: number, race: string, rank?: number): AASpendEvent[] => [
    { ts, ability: `Race Reincarnation: ${race}`, cost: 0 },
    rank === undefined
      ? { ts, ability: 'Class Reincarnation: Monk', cost: 0 }
      : { ts, ability: `Class Reincarnation: Monk ${String(rank)}`, cost: 0, rank }
  ]
  const levels: LevelEvent[] = [
    { ts: BEFORE + 60_000, level: 2 },
    { ts: AFTER + 60_000, level: 2 }
  ]
  const found = reincarnations(levels, [...at(BEFORE, 'Human'), ...at(AFTER, 'Half Elf', 2)])
  assert.deepEqual(
    found.map(({ ts, race, rank }) => ({ ts, race, rank })),
    [
      { ts: AFTER, race: 'Half Elf', rank: 2 },
      { ts: BEFORE, race: 'Human', rank: null }
    ]
  )
  // each line too, for the XP penalty (reincarnationPenalty.ts)
  assert.deepEqual(found[0]?.lines, [
    { kind: 'Race', name: 'Half Elf', rank: null },
    { kind: 'Class', name: 'Monk', rank: 2 }
  ])
  const ranked = rankAas([], {}, found.map((r) => r.race))
  assert.equal(statCapOf(ranked, found.map((r) => r.ts)).value, 510 + 11 + 10 + 5 + 3)
})

test('one Rulers of Kunark date and one 510 serve the sheet and the AA tab', () => {
  assert.equal(RULERS_OF_KUNARK, KUNARK_LAUNCH.getTime())
})

test('the Best in slot sheet gets the soft cap on all seven attributes', () => {
  const cap = reincarnationStatCap({ reincarnationTimes: [BEFORE], humanRanks: 1, halfElfRanks: 0 })
  const caps = attributeCaps(cap)
  for (const a of ATTRIBUTES) assert.deepEqual(caps[a], { value: 525, over: 0.2 })
  // 535 STR across the loadout: 525 in full, the 10 above at a fifth.
  assert.equal(countedAmount(535, caps.STR), 527)
})

test('the sheet says where its cap came from', () => {
  const hard = statCapCaption(reincarnationStatCap({ reincarnationTimes: [], humanRanks: 0, halfElfRanks: 0 }))
  assert.match(hard, /^510 by default \(the hard cap/)
  const soft = statCapCaption(reincarnationStatCap({ reincarnationTimes: [BEFORE, AFTER], humanRanks: 0, halfElfRanks: 0 }))
  assert.match(soft, /^531 by default, a soft cap from your 2 reincarnations/)
})

test("the owner's 2026-12-13 /alt list (Planar Power 15 and 20 points, cost 2) does not drop Planar Power 3 to 1: 558", () => {
  const T = (s: string): number => Date.parse(`${s} UTC`)
  const spends: AASpendEvent[] = [
    { ts: T('Nov 18 2026 21:51:42'), ability: 'Race Reincarnation: Half Elf', cost: 0 },
    { ts: T('Dec 09 2026 19:14:31'), ability: 'Planar Power', cost: 2 },
    { ts: T('Dec 12 2026 13:20:56'), ability: 'Planar Power 2', cost: 2, rank: 2 },
    { ts: T('Dec 12 2026 17:55:29'), ability: 'Planar Power 3', cost: 2, rank: 3 }
  ]
  const planar = (by: number): { id: number; name: string; description: string; cost: number } => ({
    id: 142,
    name: 'Planar Power',
    description: `This passive ability increases the maximum that your strength, stamina, agility, dexterity, wisdom, intelligence, and charisma can be raised to by ${String(by)} points.`,
    cost: 2
  })
  const list = { ts: T('Dec 13 2026 14:33:50'), zoneBefore: T('Dec 13 2026 14:30:00'), blocks: [planar(15), planar(20)] }
  const ranked = rankAasFrom({ spends, races: ['Iksar', 'Half Elf', 'Iksar'], list }, {})
  const times = [T('Nov 12 2026 18:08:46'), T('Nov 18 2026 21:51:42'), T('Nov 25 2026 20:44:14')]
  assert.equal(statCapOf(ranked, times).value, 510 + 30 + 3 + 15)
})
