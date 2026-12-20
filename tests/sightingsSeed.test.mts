// shared/sightingsSeed.ts: the mobs other players' logs place, shipped so a new player sees the chips from day one (owner,
// 2026-12-16). The player's own loot always wins, one odd sighting labels nothing, and no player's name ships.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mobPlaces } from '../src/shared/mobPlace'
import { mobKey } from '../src/shared/planner/itemSupply'
import { buildSightings, seedPlaces, seenOrSeed, SEED_PLACES, sightingsOf, visitCount, visitsByMob, type KnownMob, type Sighting, type SightingsSeed } from '../src/shared/sightingsSeed'
import seedJson from '../src/shared/sightingsSeed.json' with { type: 'json' }
import mobsJson from '../src/renderer/src/data/eqlegends/mobs.json' with { type: 'json' }
import bossesJson from '../src/renderer/src/data/eqlegends/bosses.json' with { type: 'json' }
import type { LootEvent } from '../src/shared/types'

const HOUR = 3_600_000
const roster = { mobs: new Set<string>() }
const at = (mob: string, place: Sighting['place'], hour: number, zone = 'Chardok'): Sighting => ({ mob, place, stay: hour * HOUR, zone })
const known = (zones: string[] = [], raidTarget = false) => (): KnownMob => ({ zones, raidTarget })
const build = (rows: Sighting[], of: (key: string) => KnownMob | undefined): SightingsSeed => buildSightings(visitsByMob(rows), of).seed

test('a log row becomes a sighting by its corpse, place and stay; a chest, a destroy and a non-crawl instance do not', () => {
  const row = (o: Partial<LootEvent>): LootEvent => ({ ts: 1, item: 'x', source: 'a seahorse', zone: 'Kedge Keep 2 (Adaptive)', place: 'instance', stay: 5, ...o })
  const rows = [row({}), row({ item: 'y' }), row({ stay: 6 }), row({ source: 'Reward Chest' }), row({ disposition: 'destroyed' }), row({ place: 'raid', stay: 7 }), row({ place: undefined, stay: undefined })]
  assert.deepEqual(sightingsOf(rows, new Set([5])), [
    { mob: 'a seahorse', place: 'crawl', stay: 5, zone: 'Kedge Keep' },
    { mob: 'a seahorse', place: 'raid', stay: 7, zone: 'Kedge Keep' }
  ])
})

test('stays begun within an hour are one visit: two players in one raid, a step out and back in', () => {
  assert.equal(visitCount([0, 20_000, HOUR - 1]), 1)
  assert.equal(visitCount([HOUR, 0]), 2)
  assert.equal(visitCount([]), 0)
})

test('two visits place a mob; one odd sighting does not', () => {
  const rows = [at('a guard', 'raid', 1), at('a guard', 'raid', 1.5), at('a cook', 'open', 1), at('a cook', 'open', 30), at('a cook', 'crawl', 50)]
  assert.deepEqual(build(rows, known()), { open: ['a cook'], crawl: [], raid: [] })
})

test('a lone visit stays beside a raid or a crawl when the open world is not kept: else the mob would read as raid only', () => {
  const rows = [at('a sentry', 'raid', 1), at('a sentry', 'raid', 30), at('a sentry', 'crawl', 50)]
  assert.deepEqual(build(rows, known()), { open: [], crawl: ['a sentry'], raid: ['a sentry'] })
})

test('one open world visit is enough only when the wiki lists the mob in that zone and it is no raid target', () => {
  const rows = [at('a guard', 'open', 1)]
  assert.deepEqual(build(rows, known(['Chardok'])).open, ['a guard'])
  assert.deepEqual(build(rows, known(['Najena'])).open, [], 'another zone: a mob of the same name')
  assert.deepEqual(build(rows, known(['Chardok'], true)).open, [], 'a raid target')
})

test("a name neither the wiki nor the roster knows never ships: it may be a player's corpse", () => {
  const rows = [at('Somebody', 'open', 1), at('Somebody', 'open', 9), at('a guard', 'open', 1), at('a guard', 'open', 9)]
  const built = buildSightings(visitsByMob(rows), (k) => (k === mobKey('a guard') ? { zones: [], raidTarget: false } : undefined))
  assert.deepEqual([built.seed.open, built.unknown.map((u) => u.mob)], [['a guard'], ['Somebody']])
})

test("the player's own loot wins over the seed; the hover says whose loot the chip stands on", () => {
  const seed = seedPlaces({ open: ['a guard'], crawl: [], raid: ['a guard'] }).get(mobKey('A Guard'))
  const theirs = mobPlaces('a guard', { mob: undefined, roster, seen: seed })
  assert.deepEqual(theirs.places, ['open', 'raid'])
  assert.equal(theirs.titles.raid, 'Raid: other players looted it in a raid instance (from their logs, not yours)')
  assert.equal(theirs.titles.open, 'Open world: other players looted it in the open world (from their logs, not yours)')
  const shipped = seedJson.raid[0]
  const own = { places: new Set(['open'] as const), tiers: [] }
  assert.equal(seenOrSeed(shipped, own), own)
  assert.equal(seenOrSeed(shipped, undefined)?.others, true)
  assert.equal(seenOrSeed('no such mob', undefined), undefined)
})

test('the shipped seed: places, sorted and once each, and only names of the wiki catalog or the raid roster', () => {
  assert.deepEqual(Object.keys(seedJson), SEED_PLACES)
  const names = new Set([
    ...mobsJson.mobs.flatMap((m) => [m.name, m.page, ...((m as { otherNames?: string[] }).otherNames ?? [])]),
    ...bossesJson.targets.flatMap((t) => [t.name, ...t.match])
  ].map(mobKey))
  for (const place of SEED_PLACES) {
    const keys = seedJson[place].map(mobKey)
    assert.ok(keys.length > 50, place)
    assert.deepEqual(keys, [...new Set(keys)].sort(), `${place}: sorted, once each`)
    // a delta that renames a page leaves a harmless name behind: allow a few, not a stranger's list
    assert.ok(keys.filter((k) => !names.has(k)).length <= 5, `${place}: ${keys.filter((k) => !names.has(k)).join(', ')}`)
  }
})
