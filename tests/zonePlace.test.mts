// The Maps zone view's Raid / Normal / All choice and its Drops by mob list (shared/zonePlace.ts), and the Hide junk rule
// (shared/junkItem.ts). Owner, 2026-12-15; requirements/loot-place.md.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isJunkItem } from '../src/shared/junkItem'
import { buildLootHere } from '../src/shared/lootHere'
import { mobKey } from '../src/shared/planner/itemSupply'
import type { DropPlace } from '../src/shared/lootPlace'
import type { LootEvent } from '../src/shared/types'
import type { ZoneLootMob } from '../src/shared/zoneLoot'
import { filterDropGroups, junkKeys, namedOnlyRows, lootByCorpse, lootPlaceInMode, mobModeVerdict, placeMobRows, seenInMode, zoneDropsByMob } from '../src/shared/zonePlace'

const T = 1_765_000_000_000

test('a mob is in a view by its places; nothing placed is listed (and marked) under Normal, never under Raid', () => {
  assert.equal(mobModeVerdict([], 'all'), 'shown')
  assert.equal(mobModeVerdict(['raid'], 'raid'), 'shown')
  assert.equal(mobModeVerdict(['open'], 'raid'), 'hidden')
  assert.equal(mobModeVerdict(['raid'], 'normal'), 'hidden')
  assert.equal(mobModeVerdict(['open', 'raid'], 'normal'), 'shown')
  assert.equal(mobModeVerdict(['crawl'], 'normal'), 'shown')
  assert.equal(mobModeVerdict([], 'normal'), 'unplaced')
  assert.equal(mobModeVerdict([], 'raid'), 'hidden')
})

test('a looted copy counts by its own place; one with no place counts under Normal', () => {
  assert.equal(lootPlaceInMode('raid', 'raid'), true)
  assert.equal(lootPlaceInMode('open', 'raid'), false)
  assert.equal(lootPlaceInMode('instance', 'normal'), true)
  assert.equal(lootPlaceInMode(undefined, 'normal'), true)
  assert.equal(lootPlaceInMode(undefined, 'raid'), false)
  assert.equal(lootPlaceInMode('raid', 'all'), true)
})

test('placeMobRows filters the pane rows and says whether the zone has raid data', () => {
  const places: Record<string, DropPlace[]> = { Queen: ['raid'], guard: ['open', 'raid'], rat: ['open'], ghost: [] }
  const rows = Object.keys(places).map((name) => ({ id: name, name }))
  const of = (n: string): DropPlace[] => places[n] ?? []
  const raid = placeMobRows(rows, 'raid', of)
  assert.deepEqual(raid.rows.map((r) => r.name), ['Queen', 'guard'])
  assert.equal(raid.raidData, true)
  assert.equal(raid.hidden, 2)
  const normal = placeMobRows(rows, 'normal', of)
  assert.deepEqual(normal.rows.map((r) => r.name), ['guard', 'rat', 'ghost'])
  assert.deepEqual([...normal.unplaced], ['ghost'])
  assert.equal(placeMobRows([{ id: 'rat', name: 'rat' }], 'raid', of).raidData, false)
})

const loot = (item: string, source: string, place: LootEvent['place'], ts = T): LootEvent => ({ ts, item, source, place, zone: 'Chardok' }) as LootEvent

test('a mob card counts only the copies looted in the view', () => {
  const history = [
    loot('Shard of Night', 'Queen Velazul Di`zok', 'raid'),
    loot('Shard of Night +1', 'Queen Velazul Di`zok', 'raid', T + 1),
    loot('Fine Steel Rapier', 'a judicator of Di`zok', 'open'),
    loot('Sarnak Blood', 'a judicator of Di`zok', 'raid')
  ]
  const by = lootByCorpse(history, new Set())
  assert.deepEqual(seenInMode(by.get(mobKey('a judicator of Di`zok')), 'normal'), [{ item: 'Fine Steel Rapier', count: 1, lastTs: T }])
  assert.deepEqual(seenInMode(by.get(mobKey('a judicator of Di`zok')), 'raid'), [{ item: 'Sarnak Blood', count: 1, lastTs: T }])
  assert.equal(seenInMode(by.get(mobKey('Queen Velazul Di`zok')), 'normal').length, 0)
})

const mob = (name: string, drops: { name: string; junk?: true }[], over: Partial<ZoneLootMob> = {}): ZoneLootMob =>
  ({ key: name.toLowerCase(), name, aliases: [], level: '60', lo: 60, hi: 60, section: 'rare', outOfEra: false, drops: drops.map((d) => ({ ...d, key: d.name.toLowerCase(), stats: [], magic: false })), ...over }) as ZoneLootMob

test('Drops by mob: the view picks the mobs, your copies of that place ride on them, tiers folded, junk counted', () => {
  const mobs = [
    mob('Queen Velazul Di`zok', [{ name: 'Ancient Blade' }, { name: 'Shard of Night' }], { section: 'raid', hi: 62 }),
    mob('a judicator of Di`zok', [{ name: 'Fine Steel Rapier', junk: true }, { name: 'Sarnak Blood' }], { hi: 55 }),
    mob('a hidden era mob', [{ name: 'Thing' }])
  ]
  const places: Record<string, DropPlace[]> = { 'Queen Velazul Di`zok': ['raid'], 'a judicator of Di`zok': ['open'] }
  const history = [loot('Shard of Night +2', 'Queen Velazul Di`zok', 'raid'), loot('Shard of Night', 'Queen Velazul Di`zok', 'raid'), loot('Spell: Plainsight', 'Queen Velazul Di`zok', 'raid')]
  const by = lootByCorpse(history, new Set())
  const junk = junkKeys(mobs)
  const look = { placesOf: (n: string) => places[n] ?? [], seenOf: (n: string) => by.get(mobKey(n)), shown: (m: ZoneLootMob) => m.name !== 'a hidden era mob', junk: (i: string) => junk.has(i.toLowerCase()) }
  const raid = zoneDropsByMob(mobs, 'raid', look)
  assert.equal(raid.raidData, true)
  assert.deepEqual(raid.groups.map((g) => g.name), ['Queen Velazul Di`zok'])
  assert.deepEqual(raid.groups[0].drops, [
    { key: 'ancient blade', name: 'Ancient Blade', wiki: true },
    { key: 'shard of night', name: 'Shard of Night', wiki: true, seen: 2, tiers: [2] },
    { key: 'spell: plainsight', name: 'Spell: Plainsight', wiki: false, seen: 1 }
  ])
  const normal = zoneDropsByMob(mobs, 'normal', look)
  assert.deepEqual(normal.groups.map((g) => g.name), ['a judicator of Di`zok'])
  assert.deepEqual(normal.groups[0].drops.map((d) => d.name), ['Sarnak Blood'])
  assert.equal(normal.junk, 1)
  assert.equal(normal.hidden, 1)
  const noRaid = zoneDropsByMob([mobs[1]], 'raid', look)
  assert.equal(noRaid.raidData, false)
  assert.deepEqual(noRaid.groups, [])
  assert.deepEqual(filterDropGroups(raid.groups, 'shard')[0].drops.map((d) => d.name), ['Shard of Night'])
  assert.equal(filterDropGroups(raid.groups, 'velazul')[0].drops.length, 3)
})

test('Loot here leaves out the mobs the view does not list, without counting them as hidden by the Era chip', () => {
  const mobs = [mob('Queen', [{ name: 'Crown' }], { section: 'raid' }), mob('rat', [{ name: 'Tail' }])]
  const look = { upgrade: () => undefined, wished: new Set(['crown', 'tail']) }
  const all = buildLootHere(mobs, () => true, look)
  assert.deepEqual(all.lists.map((r) => r.name), ['Crown', 'Tail'])
  const raid = buildLootHere(mobs, () => true, look, (m) => m.name === 'Queen')
  assert.deepEqual(raid.lists.map((r) => r.name), ['Crown'])
  assert.equal(raid.hidden, 0)
  // ...but counted on their own line (review 2026-12-16): "1 hidden: not in this view (Raid) · Show".
  assert.equal(raid.viewHidden, 1)
  assert.equal(all.viewHidden, 0)
  // A drop another listed mob carries is on the list, so it is not hidden.
  const shared = buildLootHere([...mobs, mob('cat', [{ name: 'Tail' }])], () => true, look, (m) => m.name !== 'rat')
  assert.equal(shared.viewHidden, 0)
})

test('Drops by mob follows the mob list\'s own filters and counts each (Era chip, Hide unnamed, Named only)', () => {
  const mobs = [
    mob('Queen', [{ name: 'Crown' }], { section: 'raid' }),
    mob('a rat', [{ name: 'Tail' }]),
    mob('sarnak guard', [{ name: 'Spear' }]),
    mob('Old Era King', [{ name: 'Scepter' }]),
    mob('an empty rat', [])
  ]
  const filter = (m: ZoneLootMob): 'unnamed' | 'named' | undefined => (m.name.startsWith('a') ? 'unnamed' : m.name === 'sarnak guard' ? 'named' : undefined)
  const out = zoneDropsByMob(mobs, 'all', { placesOf: () => [], seenOf: () => undefined, shown: (m) => m.name !== 'Old Era King', filter })
  assert.deepEqual(out.groups.map((g) => g.name), ['Queen'])
  // A mob with nothing to drop is not counted: nothing of it would be listed.
  assert.deepEqual(out.filtered, { era: 1, unnamed: 1, named: 1 })
  assert.deepEqual(zoneDropsByMob(mobs, 'all', { placesOf: () => [], seenOf: () => undefined }).filtered, { era: 0, unnamed: 0, named: 0 })
})

test('junk is plain merchant gear only: Fine Steel and Bronze go, quest items, Lore, recipe parts and stat items stay', () => {
  const items = (JSON.parse(readFileSync(new URL('../src/main/data/items.json', import.meta.url), 'utf8')) as { items: Record<string, { page: string; lore?: boolean; recipes?: unknown[]; stats?: Parameters<typeof isJunkItem>[1] extends infer F ? F extends { stats?: infer S } ? S : never : never }> }).items
  const junk = (name: string): boolean => {
    const r = items[name.toLowerCase()]
    assert.ok(r !== undefined, name)
    return isJunkItem(r.page, { stats: r.stats, lore: r.lore === true, recipes: (r.recipes?.length ?? 0) > 0 })
  }
  for (const n of ['Fine Steel Rapier', 'Bronze Long Sword', 'Banded Leggings', 'Small Cloth Cape', 'Patchwork Pants']) assert.equal(junk(n), true, n)
  for (const n of ['Fine Steel Dagger', 'Rusty Dagger', 'Cloth Cap', 'Shard of Night', 'Sarnak Blood', 'Crystallized Sulfur', 'Ancient Blade', 'Banded Orc Vest', 'Cracked Darkwood Shield']) assert.equal(junk(n), false, n)
  assert.equal(isJunkItem('Fine Steel Rapier', null), false)
})

test('Named only keeps proper names, raid targets and wish-list droppers; common-shaped names go', () => {
  const names = ['Loremaster Piza`tak', 'Di`zok elite guard', 'Queen Velazul Di`zok', 'a sarnak janissary', 'Solusek kobold king', 'sarnak hatchling', 'a wished rat']
  const rows = names.map((name) => ({ id: name, name }))
  const out = namedOnlyRows(rows, (n) => (n === 'sarnak hatchling' ? ['raid'] : []), new Set(['a wished rat']))
  assert.deepEqual(out.rows.map((r) => r.name), ['Loremaster Piza`tak', 'Queen Velazul Di`zok', 'Solusek kobold king', 'sarnak hatchling', 'a wished rat'])
  assert.equal(out.hidden, 2)
})
