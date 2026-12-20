// shared/lootPlace.ts + droppedBy.lootedPlaces: where ONE looted copy dropped (owner, 2026-12-15, on the Cobalt Boots
// hover: "how do we know if it's from the raid instance or the non-raid?"). The engine stamps `place` and `stay`
// (loot_place.rs); a completed crawl run starting at the row's `stay` makes it a Dungeon Crawl's.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crawlStays, isRaidZoneLine, lootRowPlace, placeTitle, raidTier } from '../src/shared/lootPlace'
import { lootedPlaces } from '../src/shared/droppedBy'
import type { CrawlRun } from '../src/shared/crawlKills'
import type { LootEvent } from '../src/shared/types'

// His Dec 13 instance 2062: created 21:24:58, zone line 21:25:19 (the run's start), boots 21:31:19, completion 21:45:18.
const START = Date.UTC(2026, 11, 14, 6, 25, 19)
const run = (startTs: number, doneTs?: number): CrawlRun => ({
  zone: "Karnor's Castle", instance: 2062, evidence: 'created', startTs, ...(doneTs === undefined ? {} : { doneTs }),
  count: 60, you: 50, pet: 0, group: 10, guards: 0, other: 0, petsExcluded: 0
})

test('the Cobalt Boots of Dec 13 dropped in a Dungeon Crawl: an instance whose stay is a completed run', () => {
  const crawls = crawlStays({ live: null, runs: [run(START, START + 14 * 60_000)] })
  const boots: LootEvent = { ts: START + 6 * 60_000, item: 'Cobalt Boots', source: 'caller of Sathir', zone: "Karnor's Castle", disposition: 'collection', place: 'instance', stay: START }
  assert.equal(lootRowPlace(boots, crawls), 'crawl')
})

test('an instance with no completion stays an Instance, the open world stays open, an unstamped row says nothing', () => {
  const crawls = crawlStays({ live: { ...run(START), inside: true }, runs: [] })
  assert.equal(crawls.size, 0, 'a live run not yet completed is no crawl')
  assert.equal(lootRowPlace({ place: 'instance', stay: START }, crawls), 'instance')
  assert.equal(lootRowPlace({ place: 'open', stay: 5 }, crawls), 'open')
  assert.equal(lootRowPlace({}, crawls), undefined)
})

test('an open stay a completion made a run is the crawl too; the live run counts once completed', () => {
  const crawls = crawlStays({ live: { ...run(7, 9), inside: true }, runs: [] })
  assert.equal(lootRowPlace({ place: 'open', stay: 7 }, crawls), 'crawl')
})

test('a raid row is a raid whatever the runs say, and its tier is read off the zone line', () => {
  assert.equal(lootRowPlace({ place: 'raid', stay: 1 }, new Set([1])), 'raid')
  assert.equal(raidTier("Karnor's Castle - Group 2 (Adaptive)"), 'Group 2 (Adaptive)')
  assert.equal(raidTier('The Plane of Fear - Solo 4 (Refined)'), 'Solo 4 (Refined)')
  assert.equal(raidTier("Karnor's Castle - Group"), 'Group')
  assert.equal(raidTier('Lake Nerius 4 (Refined)'), undefined)
  assert.equal(isRaidZoneLine("Veeshan's Peak - Group"), true)
  assert.equal(isRaidZoneLine("Karnor's Castle"), false, 'a crawl from a created instance keeps the plain line')
  assert.equal(isRaidZoneLine(undefined), false)
  assert.equal(placeTitle('raid', ['Group', 'Group 2 (Adaptive)']), 'Raid instance: Group, Group 2 (Adaptive)')
})

test('You looted it: one line per place, the raid line keeping each tier it dropped at', () => {
  const crawls = crawlStays({ live: null, runs: [run(100, 200)] })
  const item = 'Cobalt Boots'
  const rows: LootEvent[] = [
    { ts: 150, item, source: 'caller of Sathir', zone: "Karnor's Castle", place: 'instance', stay: 100 },
    { ts: 300, item, source: 'caller of Sathir', zone: "Karnor's Castle", place: 'open', stay: 290 },
    { ts: 400, item, source: 'caller of Sathir', zone: "Karnor's Castle - Group", place: 'raid', stay: 390 },
    { ts: 500, item, source: 'caller of Sathir', zone: "Karnor's Castle - Group 2 (Adaptive)", place: 'raid', stay: 490 }
  ]
  assert.deepEqual(lootedPlaces(rows, crawls), [
    { source: 'caller of Sathir', zone: "Karnor's Castle", count: 2, lastTs: 500, place: 'raid', tiers: ['Group', 'Group 2 (Adaptive)'] },
    { source: 'caller of Sathir', zone: "Karnor's Castle", count: 1, lastTs: 300, place: 'open' },
    { source: 'caller of Sathir', zone: "Karnor's Castle", count: 1, lastTs: 150, place: 'crawl' }
  ])
})
