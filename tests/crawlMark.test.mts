// The Dungeon Crawl 100% mark (shared/crawlMark.ts; owner, 2026-12-08: "We want to accurately
// calculate the number of mobs in a DC that are required to complete it"; and "only if it sees MALKIL
// or DRYWROUGHT or KALTINRIL"). The run is the engine's own: `tests/fixtures/dc-mark-city-of-mist.run.json`
// is the `crawlKills` live run folded from `dc-mark-city-of-mist.log` (the owner's City of Mist crawl
// of 2026-12-08, instance 31, trimmed, the character renamed Primitive), held to the engine by
// `engine/crates/fold/tests/crawl_kills_fixture.rs`. The named flags come from the committed catalog's City of Mist
// mobs, frozen on 2026-12-14 in `dc-mark-city-of-mist.catalog.json` (the live catalog's named count moved with four
// wiki deltas: 15, 17, 20, 22), so the counts below are facts about the fixtures.

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { CrawlRun } from '../src/shared/crawlKills'
import {
  CRAWL_MARKS_CAP,
  asCrawlMark,
  asCrawlMarks,
  crawlMarkOf,
  crawlMarkText,
  crawlNamedTest,
  isCrawlMarkDev,
  withCrawlMark
} from '../src/shared/crawlMark'
import type { MobEntry } from '../src/shared/types'
import { buildZoneLootPack, zoneCatalogMobs, type ZoneLootSources } from '../src/shared/zoneLootBuild'

const RUN = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', 'dc-mark-city-of-mist.run.json'), 'utf8')) as CrawlRun
const CATALOG = (JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', 'dc-mark-city-of-mist.catalog.json'), 'utf8')) as { mobs: MobEntry[] }).mobs
const SOURCES: ZoneLootSources = { item: () => null, respawn: () => null, raidMobs: new Set(), groups: {}, outOfEra: () => false }
const IS_NAMED = crawlNamedTest(buildZoneLootPack('The City of Mist', zoneCatalogMobs('The City of Mist', CATALOG), SOURCES))
const WHO = { character: 'Primitive', server: 'oggok' }
/** The log's own clock (Pacific, the fixture's day), whatever the test machine's zone. */
const PST = (ts: number): string => new Date(ts - 8 * 3600_000).toISOString().replace('T', ' ').slice(0, 19)
/** 14:15:00 Pacific: after Tzirathk (14:13:35), before Lord Rak`Ashiir (14:16:43) and Wraith of Jaxion (14:21:11). */
const MARK = Date.UTC(2026, 11, 8, 22, 15, 0)

test('the run is bounded by the instance zone line and the completion: 164 counted kills', () => {
  assert.equal(PST(RUN.startTs), '2026-12-08 13:44:53', 'the instance line, not the hub line at 13:44:14')
  assert.equal(PST(RUN.doneTs ?? 0), '2026-12-08 14:21:45')
  assert.equal(RUN.instance, 31)
  assert.equal(RUN.kills?.length, 164)
  assert.equal(RUN.count, 164)
})

test('the mark splits the kills: at the mark, then on to the completion, named flagged after', () => {
  const m = crawlMarkOf(RUN, MARK, WHO, IS_NAMED)
  assert.equal(m.atMark + m.afterMark, 164)
  assert.equal(m.afterMark, 13)
  // the catalog's Rare / Named section; a capitalised name it does not list is not flagged (Tzirathk: flagged in the
  // frozen catalog, which holds his page, and unflagged on the same catalog without it)
  assert.deepEqual(m.namedAfter, ['Captain of the Guard', 'Lord Rak`Ashiir', 'Wraith of Jaxion'])
  assert.equal(m.atMarkNames.find((r) => r.name === 'Lord Ghiosk')?.named, true)
  assert.equal(m.atMarkNames.find((r) => r.name === 'Tzirathk')?.named, true)
  const withoutHim = CATALOG.filter((e) => e.page !== 'Tzirathk')
  const unlisted = crawlNamedTest(buildZoneLootPack('The City of Mist', zoneCatalogMobs('The City of Mist', withoutHim), SOURCES))
  assert.equal(crawlMarkOf(RUN, MARK, WHO, unlisted).atMarkNames.find((r) => r.name === 'Tzirathk')?.named, false)
  // one row per mob whatever the article's case: `a vapor golem` and `A vapor golem`
  assert.deepEqual(m.atMarkNames.filter((r) => r.name.toLowerCase() === 'a vapor golem').map((r) => r.n), [28])
  assert.equal(m.id, `primitive_oggok_${String(RUN.startTs)}`)
})

test('the Copy text', () => {
  const text = crawlMarkText(crawlMarkOf(RUN, MARK, WHO, IS_NAMED), PST)
  const lines = text.split('\n')
  assert.equal(lines[0], 'DC 100% mark: Primitive (oggok)')
  assert.equal(lines[1], 'Zone: The City of Mist (Normal), instance 31')
  assert.equal(lines[2], 'Run start: 2026-12-08 13:44:53')
  assert.equal(lines[3], '100% mark: 2026-12-08 14:15:00 (30:07 in)')
  // the frozen catalog's named (2026-12-14)
  assert.equal(lines[4], 'Kills at mark: 151 (named 22)')
  assert.ok(lines.includes('  * Captain of the Guard x13'))
  assert.ok(lines.includes('  * Tzirathk x1'))
  assert.ok(lines.includes('  A gyrating goo x19'), 'an unflagged row has no mark')
  assert.ok(lines.includes('Completed: 2026-12-08 14:21:45 (6:45 after mark)'))
  assert.ok(lines.includes('Kills mark to completion: 13'))
  assert.ok(lines.includes('Named after mark: Captain of the Guard, Lord Rak`Ashiir, Wraith of Jaxion'))
  assert.ok(lines.includes('Duration: 36:52, total kills 164'))
  assert.equal(lines.at(-1), '(* = named or rare in the app data)')
})

test('before the completion the text says so', () => {
  const live = { ...RUN, doneTs: undefined, kills: RUN.kills?.filter((k) => k.t < MARK + 60_000) }
  const text = crawlMarkText(crawlMarkOf(live, MARK, WHO, IS_NAMED), PST)
  assert.match(text, /Completed: not yet\nKills after mark so far: \d+/)
})

test('only the three dev names see the mark, by any name of the character', () => {
  assert.equal(isCrawlMarkDev({ name: 'drywrought', server: 'oggok' }), true)
  assert.equal(isCrawlMarkDev({ name: 'MALKIL', server: 'oggok' }), true)
  assert.equal(isCrawlMarkDev({ name: 'Xyz', server: 'oggok', primary: 'Kaltinril', aliases: ['Kaltinril', 'Xyz'] }), true)
  assert.equal(isCrawlMarkDev({ name: 'Primitive', server: 'oggok' }), false)
  assert.equal(isCrawlMarkDev(null), false)
})

test('the kept history: one mark per run, newest first, capped, a bad entry dropped', () => {
  const a = crawlMarkOf(RUN, MARK, WHO, IS_NAMED)
  const moved = { ...a, markTs: MARK + 1000 }
  assert.deepEqual(withCrawlMark([a], moved), [moved])
  const many = Array.from({ length: CRAWL_MARKS_CAP + 5 }, (_, i) => ({ ...a, id: `x${String(i)}` }))
  assert.equal(withCrawlMark(many, a).length, CRAWL_MARKS_CAP)
  assert.deepEqual(asCrawlMark(JSON.parse(JSON.stringify(a))), a)
  assert.deepEqual(asCrawlMarks({ v: 1, marks: [a, { id: 3 }, null] }), [a])
})
