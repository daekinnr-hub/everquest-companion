// Raid Targets redraws the entries that changed and no other (2026-12-12): the board's memoized entry
// (BossSections.tsx `Entry`) is drawn from a status, a reading and stable knobs, so what must hold is that
// those objects stay the same until THEIR boss has news. The kill half runs through the real hook and store.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountHook } from './hookHost.mjs'
import bossesJson from '../src/renderer/src/data/eqlegends/bosses.json'
import mobsJson from '../src/renderer/src/data/eqlegends/mobs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { allStatuses, keptStatuses } from '../src/renderer/src/features/bosses/bossStatus'
import { bossIntel, questsByItem, type BossIntel } from '../src/renderer/src/features/bosses/raidIntel'
import { readBosses, readingOf, type BossReadings, type ReadingInputs, type ReadingSlots } from '../src/renderer/src/features/bosses/bossReadings'
import { useBossKills } from '../src/renderer/src/features/bosses/useBossKills'
import type { RaidIntel } from '../src/renderer/src/features/bosses/useRaidIntel'
import { sourceItemKey } from '../src/shared/itemSources'
import { questClassSet } from '../src/shared/quests/questBrowse'
import type { KillMap, MobEntry, ModuleChanged, QuestData, RaidTarget } from '../src/shared/types'
import { voidlingSpots } from '../src/shared/voidlings'

const targets = bossesJson.targets as unknown as RaidTarget[]
const run = (n: number): Record<string, number> => ({ count: n, firstTs: 1, lastTs: n, credited: n, lastCreditedTs: n })
/** A fresh kill map each time, as a served snapshot is: `kills` of each name, all at D4. */
const killsOf = (counts: Record<string, number>): KillMap =>
  structuredClone(Object.fromEntries(Object.entries(counts).map(([name, n]) => [name.toLowerCase(), { count: n, tiers: { 4: run(n) } }]))) as unknown as KillMap

// ---- the statuses ---------------------------------------------------------------------------

test('a status keeps its object until its own kills move; nothing moved keeps the whole list', () => {
  const before = allStatuses(targets, killsOf({ 'Lord Nagafen': 2, 'Lady Vox': 1, 'a rat': 5 }))
  assert.equal(keptStatuses(before, allStatuses(targets, killsOf({ 'Lord Nagafen': 2, 'Lady Vox': 1, 'a rat': 6, 'a bat': 1 }))), before)
  const after = keptStatuses(before, allStatuses(targets, killsOf({ 'Lord Nagafen': 2, 'Lady Vox': 2, 'a rat': 6 })))
  assert.notEqual(after, before)
  for (const [i, s] of after.entries()) assert.equal(s === before[i], s.target.name !== 'Lady Vox', s.target.name)
  assert.equal(after.find((s) => s.target.name === 'Lady Vox')?.count, 2)
})

test('every way one target can change is news: credit, a date, a new tier, a first kill, a kill map without it', () => {
  const base = killsOf({ 'Lord Nagafen': 2 })
  const before = allStatuses(targets, base)
  const at = targets.findIndex((t) => t.name === 'Lord Nagafen')
  const changed = (edit: (tiers: Record<number, Record<string, number>>) => void): void => {
    const kills = structuredClone(base)
    edit(kills['lord nagafen'].tiers as unknown as Record<number, Record<string, number>>)
    const after = keptStatuses(before, allStatuses(targets, kills))
    assert.notEqual(after[at], before[at])
    assert.deepEqual(after[at], allStatuses(targets, kills)[at], 'the new status, never a mix')
  }
  changed((t) => (t[4].credited += 1))
  changed((t) => (t[4].lastCreditedTs += 1))
  changed((t) => (t[4].lastTs += 1))
  changed((t) => (t[2] = run(1)))
  changed((t) => {
    t[1] = t[4]
    delete t[4]
  })
  assert.equal(keptStatuses(before, allStatuses(targets, {}))[at].killed, false)
  assert.equal(keptStatuses(allStatuses(targets, {}), before)[at].killed, true)
  assert.equal(keptStatuses([], before).length, before.length)
  assert.equal(keptStatuses(before, before.slice(0, 3)).length, 3, 'a shorter roster is a new list')
})

test('through the hook: another mob\'s kill keeps every row, a listed target\'s kill moves its row and is celebrated', async () => {
  const cursors: ((c: ModuleChanged) => void)[] = []
  let served = { seq: 1, state: { v: 5, mobs: killsOf({ 'Lord Nagafen': 1, 'a rat': 1 }) } }
  ;(globalThis as unknown as { window: unknown }).window = {
    eq: {
      getModuleSnapshot: () => Promise.resolve(served),
      onModuleChanged: (cb: (c: ModuleChanged) => void) => {
        cursors.push(cb)
        return (): void => undefined
      },
      onCharacter: () => (): void => undefined
    }
  }
  const fired: string[] = []
  const host = mountHook(() => useBossKills(targets, { onKill: (k) => fired.push(k.status.target.name) }))
  const push = async (counts: Record<string, number>): Promise<void> => {
    served = { seq: served.seq + 1, state: { v: 5, mobs: killsOf(counts) } }
    for (const cb of cursors) cb({ moduleId: 'kills', seq: served.seq })
    await new Promise((r) => setTimeout(r, 40))
    host.render()
  }
  await new Promise((r) => setTimeout(r, 40))
  host.render()
  const first = host.value.statuses
  assert.equal(first.length, targets.length)
  await push({ 'Lord Nagafen': 1, 'a rat': 2 })
  await push({ 'Lord Nagafen': 1, 'a rat': 3, 'a bat': 1 })
  assert.equal(host.value.statuses, first, 'the same list, so the same rows')
  assert.deepEqual(fired, [])
  await push({ 'Lord Nagafen': 2, 'a rat': 3, 'a bat': 1 })
  assert.deepEqual(host.value.statuses.filter((s, i) => s !== first[i]).map((s) => [s.target.name, s.count]), [['Lord Nagafen', 2]])
  assert.deepEqual(fired, ['Lord Nagafen'])
  host.unmount()
})

// ---- the readings ---------------------------------------------------------------------------

const quests = (questsJson as unknown as QuestData).quests
const classes = new Map(quests.map((q) => [q.name, questClassSet(q.classes)]))
const intel = new Map<string, BossIntel>()
const raid: RaidIntel = {
  byItem: questsByItem(quests),
  classesOf: (quest) => classes.get(quest) ?? null,
  of: (t) => {
    const hit = intel.get(t.name) ?? bossIntel(t, (mobsJson as unknown as { mobs: MobEntry[] }).mobs)
    intel.set(t.name, hit)
    return hit
  }
}
const wishing = (...items: string[]): ((item: string) => boolean) => {
  const keys = new Set(items.map(sourceItemKey))
  return (item) => keys.has(sourceItemKey(item))
}
const SPOTS = voidlingSpots([])
const inputs = (more: Partial<ReadingInputs> = {}): ReadingInputs => ({ raid, mine: ['WAR', 'MNK', 'SHM'], isWished: wishing(), spots: SPOTS, met: 1, ...more })
const moved = (a: BossReadings, b: BossReadings): string[] => targets.map((t) => t.name).filter((n) => readingOf(a, n) !== readingOf(b, n))

test('a reading keeps its object until what it says changes: a cast, another wish and a newly met mob move none', () => {
  const slots: ReadingSlots = new Map()
  const first = readBosses(targets, inputs(), slots)
  assert.equal(first.size, targets.length)
  assert.deepEqual(moved(first, readBosses(targets, inputs({ mine: ['WAR', 'MNK', 'SHM'] }), slots)), [], 'the same classes in a new list')
  assert.deepEqual(moved(first, readBosses(targets, inputs({ isWished: wishing('Rusty Dagger') }), slots)), [], 'a wish no boss drops')
  assert.deepEqual(moved(first, readBosses(targets, inputs({ met: 2 }), slots)), [], 'a newly met name that changes no verdict')
})

test('a wish moves the bosses that drop it, a swap the bosses whose class quests change, the voidlings their own', () => {
  const slots: ReadingSlots = new Map()
  const first = readBosses(targets, inputs(), slots)
  const drop = readingOf(first, 'Lord Nagafen').view?.drops.shown[0]
  assert.ok(drop !== undefined)
  const wished = readBosses(targets, inputs({ isWished: wishing(drop) }), slots)
  const droppers = targets.map((t) => t.name).filter((n) => readingOf(first, n).view?.drops.shown.some((d) => sourceItemKey(d) === sourceItemKey(drop)))
  assert.deepEqual(moved(first, wished), droppers)
  assert.deepEqual(readingOf(wished, 'Lord Nagafen').view?.facts.wished, [drop])

  const swapped = readBosses(targets, inputs({ mine: ['ROG', 'NEC', 'CLR'] }), new Map())
  const plain = readBosses(targets, inputs({ mine: ['ROG', 'NEC', 'CLR'] }), slots)
  for (const t of targets) assert.deepEqual(readingOf(plain, t.name).view?.facts, readingOf(swapped, t.name).view?.facts, `${t.name}: kept slots say what fresh ones say`)
  assert.ok(moved(first, plain).length > 0, 'another loadout has other class quests')

  const loading = readBosses(targets, inputs({ raid: null }), new Map())
  assert.equal(readingOf(loading, 'Lord Nagafen').view, null, 'no catalogs yet')
  assert.deepEqual(readingOf(loading, 'Lord Nagafen').v, readingOf(first, 'Lord Nagafen').v, 'the voidling needs none')
  assert.equal(readingOf(loading, 'nobody').view, null)
})
