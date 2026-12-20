// The Dungeon Crawl kill tracker's app half (src/shared/crawlKills.ts): how many kills a crawl
// needs (measured, then learned), the line the overlay and Overview show, the hover's breakdown,
// the past-runs rows and their sort, and the archive merge (owner, 2026-12-04).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CRAWL_RECOUNTED_NOTE,
  MEASURED_CRAWLS_THROUGH_MS,
  asCrawlKillsSnap,
  crawlBreakdown,
  crawlBreakdownLines,
  crawlDuration,
  crawlNeed,
  crawlNeedNote,
  crawlPlace,
  crawlRunRows,
  crawlStatus,
  crawlTitle,
  lastCrawlReward,
  sortCrawlRunRows,
  type CrawlRun
} from '../src/shared/crawlKills'
import { mergeCrawlKills } from '../src/shared/logArchive/mergeCrawlKills'
import { KUNARK_LAUNCH } from '../src/shared/planner/statCaps'

const SEB = 'New Sebilis Expedition 4 (Refined)'
const LATER = MEASURED_CRAWLS_THROUGH_MS + 86_400_000

function run(zone: string, count: number, doneTs?: number, extra: Partial<CrawlRun> = {}): CrawlRun {
  return { zone, evidence: 'created', startTs: (doneTs ?? 1_000_000) - 434_000, doneTs, count, you: count, pet: 0, group: 0, guards: 0, other: 0, petsExcluded: 0, ...extra }
}

test('New Sebilis 4 needs 37: the measured runs finished there 32 times in 39', () => {
  const need = crawlNeed(SEB, [])
  assert.deepEqual(need, { required: 37, runs: 39, min: 36, max: 39 })
  assert.equal(crawlNeedNote(need), 'Needs 37: most often, over 39 finished runs (36 to 39 seen).')
})

test('a zone never finished is learning; its first completed run sets the count', () => {
  const zone = 'Befallen 4 (Refined)'
  assert.deepEqual(crawlNeed(zone, []), { required: null, runs: 0, min: null, max: null })
  assert.equal(crawlNeedNote(crawlNeed(zone, [])), 'No finished crawl here yet: the first one sets the count.')
  const need = crawlNeed(zone, [run(zone, 88, 5_000)])
  assert.equal(need.required, 88)
  assert.equal(crawlNeedNote(need), 'Needs 88: 1 finished run.')
  assert.equal(crawlNeed(zone, [run(zone, 88)]).required, null, 'an unfinished run teaches nothing')
})

test('own runs after the measurement join a measured zone; earlier ones are already in it', () => {
  const before = Array.from({ length: 40 }, () => run(SEB, 40, MEASURED_CRAWLS_THROUGH_MS - 1))
  assert.equal(crawlNeed(SEB, before).required, 37)
  const after = Array.from({ length: 40 }, () => run(SEB, 40, LATER))
  assert.deepEqual(crawlNeed(SEB, after), { required: 40, runs: 79, min: 36, max: 40 })
})

test('a tie goes to the lower count', () => {
  const zone = 'Lake Nerius'
  assert.equal(crawlNeed(zone, [run(zone, 61, 9), run(zone, 60, 10)]).required, 60)
  assert.equal(crawlNeed("Nagafen's Lair", []).required, 59)
})

test('the zone line names the zone and the tier; no tier is Normal', () => {
  assert.deepEqual(crawlPlace(SEB), { zone: 'New Sebilis Expedition', tier: 'Refined', group: false })
  assert.equal(crawlTitle(SEB), 'New Sebilis Expedition (Refined)')
  assert.equal(crawlTitle('Kedge Keep'), 'Kedge Keep (Normal)')
  assert.equal(crawlTitle('The Plane of Fear - Group 4 (Refined)'), 'The Plane of Fear (Refined, group)')
})

test('a run time reads m:ss, and h:mm:ss past an hour', () => {
  assert.equal(crawlDuration(434_000), '7:14')
  assert.equal(crawlDuration(3_729_000), '1:02:09')
  assert.equal(crawlDuration(-5), '0:00')
})

test('the line says kills out of the count needed, and done with the time it took', () => {
  const live = { ...run(SEB, 23), inside: true }
  delete live.doneTs
  const going = crawlStatus({ live, runs: [] })
  assert.equal(going?.text, 'Dungeon Crawl: 23 / 37 kills')
  assert.equal(going?.title, 'New Sebilis Expedition (Refined)')
  assert.equal(going?.done, false)
  const done = crawlStatus({ live: { ...run(SEB, 37, 2_000_000), inside: false }, runs: [] })
  assert.equal(done?.text, 'Dungeon Crawl done: 37 / 37 kills in 7:14')
  assert.equal(done?.took, '7:14')
  assert.equal(going?.took, null)
  const learning = crawlStatus({ live: { ...run('Befallen', 5), inside: true, doneTs: undefined }, runs: [] })
  assert.equal(learning?.text, 'Dungeon Crawl: 5 / ? (learning) kills')
  assert.equal(crawlStatus({ live: null, runs: [] }), null)
})

test('the breakdown names you, your pet, the group and the guards, and the NPC pets left out', () => {
  const r = run(SEB, 37, 1, { you: 35, guards: 2, petsExcluded: 1 })
  assert.deepEqual(crawlBreakdown(r), [
    { label: 'You', n: 35 },
    { label: 'Your pet', n: 0 },
    { label: 'Group', n: 0 },
    { label: 'Guards', n: 2 },
    { label: 'NPC pets (not counted)', n: 1 }
  ])
  assert.ok(crawlBreakdown({ ...r, other: 1 }).some((row) => row.label === 'Other' && row.n === 1))
  assert.deepEqual(crawlBreakdownLines(r), ['You 35 · Your pet 0 · Group 0 · Guards 2', 'NPC pets not counted: 1'])
})

test('past runs: completed only, newest first, each with its zone need; sorted by any column', () => {
  const runs = [run(SEB, 37, 10_000, { instance: 2404 }), run('Kedge Keep', 55, 20_000, { instance: 3271 }), run(SEB, 12)]
  const rows = crawlRunRows(runs)
  assert.deepEqual(
    rows.map((r) => [r.zone, r.tier, r.instance, r.kills, r.needed]),
    [
      ['Kedge Keep', 'Normal', 3271, 55, 55],
      ['New Sebilis Expedition', 'Refined', 2404, 37, 37]
    ]
  )
  assert.deepEqual(sortCrawlRunRows(rows, { key: 'kills', dir: 'asc' }).map((r) => r.kills), [37, 55])
  assert.deepEqual(sortCrawlRunRows(rows, { key: 'zone', dir: 'desc' }).map((r) => r.zone), ['New Sebilis Expedition', 'Kedge Keep'])
  assert.deepEqual(sortCrawlRunRows(rows, { key: 'durationMs', dir: 'asc' }).map((r) => r.doneTs), [20_000, 10_000], 'a tie goes newest first')
  assert.deepEqual(sortCrawlRunRows(rows, null).map((r) => r.doneTs), [20_000, 10_000])
})

test('two runs of one tier keep separate fragment rewards and exclude time spent away', () => {
  const zone = 'The Plane of Fear 4 (Refined)'
  const fragments = { 'Fragment of Major Potential': { total: 4, chest: 4 } }
  const first = run(zone, 75, LATER, { startTs: LATER - 1120_000, awayMs: 0, fragments })
  const second = run(zone, 75, LATER + 1300_000, { startTs: LATER + 300_000, awayMs: 35_000, fragments })
  const other = run('The Plane of Fear', 77, LATER + 2400_000, {
    awayMs: 0,
    fragments: { 'Fragment of Minor Potential': { total: 1, chest: 0 }, ...fragments }
  })
  const runs = [first, second, other]
  const slice = { range: { t0: LATER - 1200_000, t1: LATER + 3000_000 }, zoneKey: null, zoneExactKey: zone.toLowerCase() }
  const rows = crawlRunRows(runs)
  assert.deepEqual(rows.map((r) => [r.fragments, r.chest, r.tiers]), [
    [5, 4, '1 Minor + 4 Major'], [4, 4, '4 Major'], [4, 4, '4 Major']
  ])
  assert.deepEqual(rows.map((r) => r.zoneMs), [434_000, 965_000, 1120_000])
  assert.equal(rows[1].durationMs, 1000_000)
  assert.equal(lastCrawlReward(runs, slice), 'Last crawl · 16:05 in zone\n4 Major fragments from chest')
  assert.match(lastCrawlReward(runs, { ...slice, range: { ...slice.range, t1: LATER + 1300_000 } }) ?? '', /18:40 in zone/)
  assert.equal(lastCrawlReward(runs, { ...slice, range: { ...slice.range, t0: second.startTs + 1 } }), null)
  assert.equal(sortCrawlRunRows(rows, { key: 'fragments', dir: 'desc' })[0].fragments, 5)
  assert.equal(sortCrawlRunRows(rows, { key: 'zoneMs', dir: 'desc' })[0].zoneMs, 1120_000)
})

test('a recorded empty reward differs from an older archive with no fragment tracking', () => {
  const archived = run(SEB, 37, LATER)
  const empty = run(SEB, 37, LATER + 500_000, { fragments: {}, awayMs: 0 })
  const rows = crawlRunRows([archived, empty])
  assert.deepEqual(rows.map((r) => [r.fragments, r.zoneMs]), [[0, 434_000], [null, null]])
  assert.equal(crawlStatus({ runs: [], live: { ...empty, inside: true } })?.reward, '0 fragments')
  assert.equal(crawlStatus({ runs: [], live: { ...archived, inside: false } })?.reward, null)
})

test('the archive merge keeps the older runs before the newer, once each, and the newer live run', () => {
  const a = { live: { ...run('Kedge Keep', 3), inside: false }, runs: [run(SEB, 37, 1), run(SEB, 38, 2)] }
  const b = { live: { ...run(SEB, 4), inside: true }, runs: [run(SEB, 38, 2), run(SEB, 37, 3)] }
  const m = mergeCrawlKills(a, b)
  assert.deepEqual(m?.runs.map((r) => r.doneTs), [1, 2, 3])
  assert.equal(m?.live?.count, 4)
  assert.equal(mergeCrawlKills(a, null), null)
  assert.deepEqual(asCrawlKillsSnap(undefined), { live: null, runs: [] })
})

// ---- the Rulers of Kunark patch (2026-12-08 14:00 UTC): Plane of Hate completes at a lower share of its kills --

test('Plane of Hate is learned again from launch; before launch it reads as it always did', () => {
  const hate = 'The Plane of Hate 4 (Refined)'
  const dec7 = new Date(2026, 11, 7, 23, 0).getTime()
  const dec9 = new Date(2026, 11, 9, 20, 0).getTime()
  // pre-Kunark (remove with the flag): the measured runs and the old runs set the count
  assert.equal(crawlNeed(hate, [], dec7).required, 155)
  // the switch is the launch downtime's start, 14:00 UTC, not local midnight
  assert.equal(crawlNeed(hate, [], KUNARK_LAUNCH.getTime() - 1000).required, 155, 'the last second before launch')
  assert.equal(crawlNeed(hate, [], new Date(2026, 11, 8, 0, 0).getTime()).required, 155, 'local midnight of Dec 8')
  assert.equal(crawlNeed(hate, [], KUNARK_LAUNCH.getTime()).required, null, 'from the launch instant')
  assert.equal(crawlNeed(hate, [run(hate, 120, dec9)], dec7).required, 155, 'a run after launch never moves a run before it')
  // from launch: only runs finished since count; none yet is learning, with the patch named
  const fresh = crawlNeed(hate, [run(hate, 181, dec7)], dec9)
  assert.deepEqual(fresh, { required: null, runs: 0, min: null, max: null, recounted: true })
  assert.equal(crawlNeedNote(fresh), CRAWL_RECOUNTED_NOTE)
  const learned = crawlNeed(hate, [run(hate, 181, dec7), run(hate, 120, dec9)], dec9)
  assert.equal(learned.required, 120)
  assert.equal(crawlNeedNote(learned), 'Needs 120: 1 finished run since the Dec 8 patch.')
  assert.equal(crawlNeed('The Plane of Hate', [], dec9).required, null, 'the Normal tier too')
  assert.equal(crawlNeed(SEB, [], dec9).required, 37, 'another crawl keeps its count')
  assert.equal(crawlNeed(hate, []).required, 155, 'asked with no time, every run counts as before')
})

test('Plane of Hate across launch: the live line and each past row read their own side', () => {
  const hate = 'The Plane of Hate'
  const dec7 = new Date(2026, 11, 7, 22, 0).getTime()
  const dec9 = new Date(2026, 11, 9, 20, 0).getTime()
  const runs = [run(hate, 156, dec7), run(hate, 110, dec9)]
  const rows = crawlRunRows(runs)
  assert.deepEqual(
    rows.map((r) => [r.kills, r.needed]),
    [
      [110, 110],
      [156, 156]
    ]
  )
  const live = { ...run(hate, 40, undefined, { startTs: dec9 + 3_600_000 }), inside: true }
  assert.equal(crawlStatus({ live, runs })?.text, 'Dungeon Crawl: 40 / 110 kills')
})
