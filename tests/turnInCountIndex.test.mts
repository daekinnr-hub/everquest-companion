// THE GIVER INDEX MATCHES EXACTLY WHAT THE OLD WALK MATCHED (perf fixes, 2026-12-06).
//
// The version benchmark found `countTurnIns` holding the main window for seconds after launch: it
// walked every turn-in of the whole history against every Sky quest. It now looks up the quests the
// turn-in's NPC gives (an index built once per quest list). This suite keeps the old walk verbatim as
// the reference and replays both over real-shaped data: the bundled Sky quests, every quest turned in
// with its exact set, with a +N variant, with the NPC's name in other capitals, refused and cancelled
// offers (`given`), partial sets, extra items, other NPCs, repeats, and pre-`given` rows. The result
// must be the same object, key order and instant order included, and so must the celebrations a live
// run of the same turn-ins fires (newlyCompletedTurnIns over the counts, one turn-in at a time).
//
// And the launch's writes of those turn-ins: one already in flight is not sent again (turnInsToPersist).
//
// Run: `node --import tsx --test tests/turnInCountIndex.test.mts`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countTurnIns, newlyCompletedTurnIns, settleRefusals } from '../src/renderer/src/features/posky/turnInCelebration'
import { questKey } from '../src/renderer/src/features/posky/keys'
import { itemCountKey } from '../src/renderer/src/lib/itemName'
import poskyRaw from '../src/renderer/src/data/eqlegends/posky.json' with { type: 'json' }
import type { PoskyQuest, TurnInEvent } from '../src/shared/types'
import { turnInsToPersist, type TurnInInstants } from '../src/shared/questTurnIns'

const quests = (poskyRaw as { quests: PoskyQuest[] }).quests

/** The matcher as it was before the index (turnInCelebration.ts at 14fa8c968), kept as the reference. */
function countTurnInsOld(turnIns: readonly TurnInEvent[], qs: PoskyQuest[]): TurnInInstants {
  const out: TurnInInstants = {}
  for (const t of turnIns) {
    const npc = t.npc.toLowerCase()
    const taken = t.given?.map((g) => g.item) ?? t.items
    const offered = new Set(taken.map((i) => itemCountKey(i)))
    for (const q of qs) {
      if (q.giver?.toLowerCase() !== npc) continue
      if (q.items.length > 0 && q.items.every((it) => offered.has(itemCountKey(it.name)))) {
        ;(out[questKey(q)] ??= []).push(t.ts)
      }
    }
  }
  return out
}

/** A small seeded generator, so the history is the same on every run. */
function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/** A history of real-shaped trades over the bundled quests. */
function history(): TurnInEvent[] {
  const rand = rng(20261206)
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]
  const givers = [...new Set(quests.map((q) => q.giver).filter((g): g is string => g != null))]
  const allItems = [...new Set(quests.flatMap((q) => q.items.map((it) => it.name)))]
  const out: TurnInEvent[] = []
  let ts = Date.UTC(2026, 7, 12)
  const push = (npc: string, items: string[], given?: string[]): void => {
    ts += 1000 + Math.floor(rand() * 60_000)
    out.push({ ts, npc, items, ...(given ? { given: given.map((item) => ({ item, count: 1 })) } : {}) })
  }
  for (let round = 0; round < 6; round++) {
    for (const q of quests) {
      const names = q.items.map((it) => it.name)
      const giver = q.giver ?? pick(givers)
      const r = rand()
      if (r < 0.3) push(giver, names, names) // the exact set
      else if (r < 0.4) push(giver.toUpperCase(), names.map((n) => `${n} +${1 + Math.floor(rand() * 3)}`)) // +N, other capitals, no `given`
      else if (r < 0.5) push(giver, [...names, pick(allItems)], [...names, pick(allItems)]) // an extra item
      else if (r < 0.6) push(giver, names, names.slice(1)) // the trade kept all but one (a refusal)
      else if (r < 0.7) push(giver, names.slice(0, -1)) // a partial set
      else if (r < 0.8) push(pick(givers), names, names) // the right items to some giver
      else if (r < 0.9) push(`a ${giver.toLowerCase()}`, names, names) // not this NPC at all
      else push(giver, [...names].reverse()) // the set in another order, pre-`given` row
    }
  }
  // Trades that are no quest at all, as the module carries every completed trade.
  for (let i = 0; i < 400; i++) push(pick(['Guard Bob', 'a merchant', pick(givers)]), [pick(allItems), pick(allItems)])
  return out
}

test('the giver index gives the old walk\'s answer, key order and instant order included', () => {
  const trades = settleRefusals(history(), quests)
  const oldAnswer = countTurnInsOld(trades, quests)
  const newAnswer = countTurnIns(trades, quests)
  assert.ok(Object.keys(oldAnswer).length > 50, 'the history turns in most quests')
  assert.ok(Object.values(oldAnswer).some((list) => list.length > 1), 'and some of them more than once')
  assert.deepEqual(newAnswer, oldAnswer)
  assert.deepEqual(Object.keys(newAnswer), Object.keys(oldAnswer))
})

test('the same answer on the rows as they came, before refusals are settled', () => {
  const trades = history()
  assert.deepEqual(countTurnIns(trades, quests), countTurnInsOld(trades, quests))
})

test('a live run celebrates the same quests at the same counts, one turn-in at a time', () => {
  const trades = settleRefusals(history(), quests)
  const counts = (m: TurnInInstants): Record<string, number> =>
    Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.length]))
  const seed = Math.floor(trades.length / 3) // the first third is the launch's history, seeded silently
  let prevOld: Record<string, number> | null = null
  let prevNew: Record<string, number> | null = null
  let fired = 0
  for (let n = seed; n <= trades.length; n += 7) {
    const slice = trades.slice(0, n)
    const nextOld = counts(countTurnInsOld(slice, quests))
    const nextNew = counts(countTurnIns(slice, quests))
    const firedOld = newlyCompletedTurnIns(prevOld, nextOld)
    assert.deepEqual(newlyCompletedTurnIns(prevNew, nextNew), firedOld)
    fired += firedOld.length
    prevOld = nextOld
    prevNew = nextNew
  }
  assert.ok(fired > 0, 'the live part turns quests in')
})

test('a quest list with no giver or no items matches nothing, as before', () => {
  const odd: PoskyQuest[] = [
    { ...quests[0], giver: undefined },
    { ...quests[1], items: [] }
  ]
  const trades: TurnInEvent[] = [
    { ts: 1, npc: quests[0].giver ?? '', items: quests[0].items.map((it) => it.name) },
    { ts: 2, npc: quests[1].giver ?? '', items: ['anything'] }
  ]
  assert.deepEqual(countTurnIns(trades, odd), {})
  assert.deepEqual(countTurnInsOld(trades, odd), {})
})

test('a write already in flight is not sent again; a newer list for the same quest is', () => {
  const merged: TurnInInstants = { 'Monk::A': [1, 2], 'Monk::B': [3] }
  assert.deepEqual(turnInsToPersist(null, merged).map((p) => p.key), ['Monk::A', 'Monk::B'])
  assert.deepEqual(turnInsToPersist(null, merged, new Map([['Monk::A', '1,2']])).map((p) => p.key), ['Monk::B'])
  assert.deepEqual(turnInsToPersist(null, merged, new Map([['Monk::A', '1']])).map((p) => p.key), ['Monk::A', 'Monk::B'])
})
