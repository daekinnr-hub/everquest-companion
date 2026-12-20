// One mob's archived drops come off an index built once per archive (shared/logArchive/mergeDropsSeen.ts,
// 2026-12-12): the same answer as walking every row, over a mixed fixture, and over an archive that is
// added or replaced while the app runs.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dropsFromLoot, withArchivedDrops } from '../src/shared/logArchive/mergeDropsSeen'
import { mobKey } from '../src/shared/mobKey'
import type { MobSeenDrop } from '../src/shared/types'

/** The rule spelled the plain way, every row walked for every mob: what the index must equal. */
function everyRow(rows: readonly unknown[], spellings: readonly string[]): MobSeenDrop[] {
  const keys = new Set(spellings.map(mobKey))
  const out = new Map<string, MobSeenDrop>()
  for (const raw of rows) {
    if (raw === null || typeof raw !== 'object') continue
    const r = raw as Record<string, unknown>
    if (typeof r.item !== 'string' || r.item.trim() === '' || typeof r.source !== 'string') continue
    if (r.disposition === 'destroyed' || typeof r.ts !== 'number' || !keys.has(mobKey(r.source))) continue
    const prev = out.get(r.item.trim().toLowerCase())
    const count = typeof r.count === 'number' ? r.count : 1
    if (prev === undefined) out.set(r.item.trim().toLowerCase(), { item: r.item.trim(), count, lastTs: r.ts })
    else {
      prev.count += count
      prev.lastTs = Math.max(prev.lastTs, r.ts)
    }
  }
  return [...out.values()].sort((a, b) => b.count - a.count || b.lastTs - a.lastTs || (a.item < b.item ? -1 : a.item > b.item ? 1 : 0))
}

const SOURCES = ['Cazic Thule', 'Cazic-Thule', 'cazic  thule ', 'a rat', 'A rat', 'a rat (14)', 'a sand giant', 'Innoruuk`s Maiden', "Innoruuk's Maiden", '', undefined, 7]
const ITEMS = ['Rat Ear', 'rat ear', ' Rat Ear ', 'Bone Chips', 'Spell: Gate', 'Amulet', ' ', '', undefined]
const ASKS = [['Cazic Thule'], ['cazic thule', 'cazic-thule'], ['Cazic-Thule', 'Cazic Thule'], ['a rat'], ['A Rat (3)'], ["Innoruuk's Maiden"], ['nobody'], [], ['']]

/** A repeatable mixed archive: spellings, copy numbers, stacks, destroys, broken rows, times out of order. */
function archive(seed: number, n: number): unknown[] {
  let x = seed
  const d = (k: number): number => {
    x = (x * 1103515245 + 12345) % 2147483648
    return Math.floor((x / 2147483648) * k)
  }
  return Array.from({ length: n }, () => {
    const kind = d(20)
    if (kind === 0) return null
    if (kind === 1) return 'not a row'
    return {
      ts: d(15) === 0 ? undefined : d(500),
      item: ITEMS[d(ITEMS.length)],
      source: SOURCES[d(SOURCES.length)],
      ...(d(3) === 0 ? { count: 1 + d(5) } : {}),
      ...(d(8) === 0 ? { disposition: 'destroyed' } : {})
    }
  })
}

test('the index answers what walking every row answers, for every spelling asked, first ask and later', () => {
  let some = 0
  for (let seed = 1; seed <= 40; seed++) {
    const rows = archive(seed, 120)
    for (let again = 0; again < 2; again++) {
      for (const ask of ASKS) {
        const got = dropsFromLoot(rows, ask)
        assert.deepEqual(got, everyRow(rows, ask), `seed ${String(seed)} ${ask.join(' / ')}`)
        some += got.length
      }
    }
  }
  assert.ok(some > 500, 'the fixture has drops to find')
})

test('several archives read oldest first as one list, a state that is no list skipped', () => {
  for (let seed = 1; seed <= 15; seed++) {
    const lists = [archive(seed, 60), archive(seed + 100, 60), archive(seed + 200, 60)]
    for (const ask of ASKS) {
      const want = everyRow(lists.flat(), ask)
      assert.deepEqual(withArchivedDrops({}, [lists[0], undefined, lists[1], { rows: 1 }, lists[2]], ask).seen ?? [], want)
    }
  }
})

test('an archive added, replaced or taken away while the app runs is read at the next ask', () => {
  const first = archive(3, 80)
  const ask = ['a rat']
  const seen = (...lists: unknown[][]): MobSeenDrop[] => withArchivedDrops({}, lists, ask).seen ?? []
  assert.deepEqual(seen(first), everyRow(first, ask))
  const added = archive(4, 80)
  assert.deepEqual(seen(first, added), everyRow([...first, ...added], ask))
  // A segment file that moved is parsed again: the same place in the list, a new array.
  const replaced = [...first, { ts: 999, item: 'New Tail', source: 'a rat', count: 50 }]
  assert.equal(seen(replaced, added)[0].item, 'New Tail')
  assert.deepEqual(seen(replaced, added), everyRow([...replaced, ...added], ask))
  assert.deepEqual(seen(added), everyRow(added, ask))
})
