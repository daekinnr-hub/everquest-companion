// The settings and rows of two Overview Phase 2 widgets: Respawn timers for a chosen list of mobs
// (shared/respawnSavedPick.ts) and Loot search (shared/lootSavedSearch.ts). Plan:
// docs/community/plans/2026-11-27-overview-widgets.md, Phase 2.
import test from 'node:test'
import assert from 'node:assert/strict'
import { EMPTY_RESPAWN_SNAP, RESPAWN_LINGER_MS, type RespawnRow, type RespawnSnap } from '../src/shared/respawn'
import {
  defaultRespawnSavedPick,
  normalizeRespawnSavedPick,
  respawnPickChoices,
  respawnPickLabel,
  respawnPickView
} from '../src/shared/respawnSavedPick'
import { defaultLootSavedSearch, lootSearchLabel, lootSearchView, lootZonesOf, normalizeLootSavedSearch } from '../src/shared/lootSavedSearch'
import type { LootEvent } from '../src/shared/types'

const T0 = Date.UTC(2026, 10, 28, 20, 0, 0)
const MIN = 60_000
const fmt = (ms: number | null | undefined): string => `${String(Math.round((ms ?? 0) / 1000))}s`

function row(display: string, zone: string, over: Partial<RespawnRow> = {}): RespawnRow {
  return {
    id: `${zone.toLowerCase()}::${display.toLowerCase()}`,
    key: display.toLowerCase(),
    display,
    zone,
    baseTs: T0 - 10 * MIN,
    basis: 'death',
    estimateMs: 30 * MIN,
    source: 'wiki',
    samples: 0,
    kills: 1,
    ...over
  }
}

function respawnSnap(rows: RespawnRow[], zone = 'Befallen'): RespawnSnap {
  return { ...EMPTY_RESPAWN_SNAP, zone, rows, prefs: { watches: rows.map((r) => ({ key: r.key, display: r.display })) } }
}

// ─── Respawn timers ────────────────────────────────────────────────────────────────────────

test('respawn pick: read back safely; keys lowercased and kept once; rows clamped', () => {
  for (const raw of [undefined, null, 'x', {}]) assert.deepEqual(normalizeRespawnSavedPick(raw), defaultRespawnSavedPick())
  const s = normalizeRespawnSavedPick({ mobs: ['Gynok Moltor', 'gynok moltor', 7, '', '  a ghoul '], rows: 40, title: 9 })
  assert.deepEqual(s.mobs, ['gynok moltor', 'a ghoul'])
  // A starred mob's pick saved as its log spelling reads as the row's key (2026-12-17).
  assert.deepEqual(normalizeRespawnSavedPick({ mobs: ['*Deep', 'deep'] }).mobs, ['deep'])
  assert.equal(s.rows, 12)
  assert.equal(s.title, '')
})

test('respawn pick: the picked mobs in EVERY zone, the Timers tab order and words; stale left out', () => {
  const snap = respawnSnap([
    row('a skeleton', 'Befallen', { baseTs: T0 - 25 * MIN }),
    row('Guk frog', 'Lower Guk', { baseTs: T0 - 40 * MIN }),
    row('a ghoul', 'Lower Guk', { baseTs: T0 - 5 * MIN, seenTs: T0 - MIN, seenVia: 'combat' }),
    row('not picked', 'Befallen', { baseTs: T0 - 29 * MIN }),
    row('old', 'Befallen', { baseTs: T0 - 30 * MIN - RESPAWN_LINGER_MS - MIN })
  ])
  const view = respawnPickView(snap, normalizeRespawnSavedPick({ mobs: ['a skeleton', 'guk frog', 'a ghoul', 'old'] }), T0, fmt)
  assert.deepEqual(
    view.rows.map((r) => [r.display, r.zone, r.label]),
    [
      ['a ghoul', 'Lower Guk', 'UP'],
      ['Guk frog', 'Lower Guk', 'due 600s ago'],
      ['a skeleton', 'Befallen', '300s']
    ]
  )
  assert.equal(view.total, 3)
  assert.equal(view.watched, 5)
})

test('respawn pick: none picked follows every watched mob; the list stops at its rows', () => {
  const rows = Array.from({ length: 7 }, (_, i) => row(`m${String(i)}`, i % 2 ? 'Befallen' : 'Lower Guk', { baseTs: T0 - (i + 1) * MIN }))
  const view = respawnPickView(respawnSnap(rows), normalizeRespawnSavedPick({ rows: 3 }), T0, fmt)
  assert.deepEqual(view.rows.map((r) => r.display), ['m6', 'm5', 'm4'])
  assert.equal(view.total, 7)
  assert.deepEqual(respawnPickView(respawnSnap([]), defaultRespawnSavedPick(), T0, fmt), { rows: [], total: 0, watched: 0 })
})

test('respawn pick: label and choices', () => {
  assert.equal(respawnPickLabel(defaultRespawnSavedPick()), 'Respawn timers')
  assert.equal(respawnPickLabel(normalizeRespawnSavedPick({ mobs: ['a'] })), 'Respawn timers: 1 mob')
  assert.equal(respawnPickLabel(normalizeRespawnSavedPick({ mobs: ['a', 'b'] })), 'Respawn timers: 2 mobs')
  assert.equal(respawnPickLabel(normalizeRespawnSavedPick({ mobs: ['a'], title: 'Guk camp' })), 'Guk camp')
  const snap = respawnSnap([row('Zeb', 'X'), row('alpha', 'Y')])
  assert.deepEqual(respawnPickChoices(snap), [
    { key: 'alpha', display: 'alpha' },
    { key: 'zeb', display: 'Zeb' }
  ])
})

// ─── Loot search ───────────────────────────────────────────────────────────────────────────

const LOOT: LootEvent[] = [
  { ts: T0 - 50 * MIN, item: 'Bone Chips', source: 'a decaying skeleton', zone: 'Crushbone', count: 2 },
  { ts: T0 - 40 * MIN, item: 'Rusty Short Sword', source: 'an orc pawn', zone: 'Crushbone' },
  { ts: T0 - 30 * MIN, item: 'Bone Chips', source: 'a skeleton', zone: 'Befallen' },
  { ts: T0 - 20 * MIN, item: 'Bone Chips', disposition: 'destroyed' },
  { ts: T0 - 10 * MIN, item: 'Orc Scalp', source: 'an orc pawn', zone: 'Crushbone' },
  { ts: T0 - 5 * MIN, item: 'bone chips', source: 'a decaying skeleton', zone: 'crushbone' }
]

test('loot search: read back safely; text cut, rows clamped', () => {
  for (const raw of [undefined, 3, {}]) assert.deepEqual(normalizeLootSavedSearch(raw), defaultLootSavedSearch())
  const s = normalizeLootSavedSearch({ item: 'x'.repeat(120), zone: 4, rows: -2 })
  assert.equal(s.item.length, 80)
  assert.equal(s.zone, '')
  assert.equal(s.rows, 1)
})

test('loot search: an item counts every stack it matched, newest first; a destroy is no drop', () => {
  const view = lootSearchView(LOOT, normalizeLootSavedSearch({ item: 'bone chip' }))
  assert.equal(view.looted, 4, '2 + 1 + 1, the destroy left out')
  assert.deepEqual(view.rows.map((r) => [r.item, r.zone, r.count]), [
    ['bone chips', 'crushbone', 1],
    ['Bone Chips', 'Befallen', 1],
    ['Bone Chips', 'Crushbone', 2]
  ])
})

test('loot search: a zone matches whole, any case; a mob by part of its name; all three together', () => {
  const zone = lootSearchView(LOOT, normalizeLootSavedSearch({ zone: 'CRUSHBONE' }))
  assert.equal(zone.looted, 5)
  assert.equal(lootSearchView(LOOT, normalizeLootSavedSearch({ zone: 'Crush' })).looted, 0, 'a zone is the whole name')
  assert.equal(lootSearchView(LOOT, normalizeLootSavedSearch({ mob: 'ORC' })).looted, 2)
  const all = lootSearchView(LOOT, normalizeLootSavedSearch({ item: 'bone', zone: 'crushbone', mob: 'decaying' }))
  assert.equal(all.looted, 3)
  assert.equal(lootSearchView(LOOT, normalizeLootSavedSearch({ rows: 2 })).rows.length, 2)
  assert.deepEqual(lootSearchView([], defaultLootSavedSearch()), { looted: 0, rows: [] })
})

test('loot search: label and the zone choices', () => {
  assert.equal(lootSearchLabel(defaultLootSavedSearch()), 'Loot')
  assert.equal(lootSearchLabel(normalizeLootSavedSearch({ item: 'Bone Chips' })), 'Loot: Bone Chips')
  assert.equal(lootSearchLabel(normalizeLootSavedSearch({ zone: 'Crushbone' })), 'Loot: all items in Crushbone')
  assert.equal(lootSearchLabel(normalizeLootSavedSearch({ item: 'Scalp', mob: 'orc', zone: 'Crushbone' })), 'Loot: Scalp from orc in Crushbone')
  assert.equal(lootSearchLabel(normalizeLootSavedSearch({ item: 'x', title: 'Chips run' })), 'Chips run')
  assert.deepEqual(lootZonesOf(LOOT), ['Befallen', 'Crushbone'], 'once each, whatever the case')
})
