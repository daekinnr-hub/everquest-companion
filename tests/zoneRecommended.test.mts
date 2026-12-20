// The recommended-levels and ZEM table (src/shared/zoneRecommended.json) against the cached wiki page it is
// parsed from (scripts/sources/zoneRecommendedPage.ts). No network: the page cache is committed.
//
// WHAT IS PINNED HERE:
//   1. THE COMMITTED LEVELS ARE THE CACHE'S. Parsing the cached list page again gives the committed rows and
//      the committed revision. A red here after a wiki delta means: run `npx tsx scripts/gen-zone-recommended.mts`
//      (the delta script runs it) and commit the file with the cache.
//   2. NO ROW IS LEFT OUT, and every row joins to the zone table.
//   3. THE TABLE SHAPES: a Type column in some tables only, a missing `|-` between rows, "60+", a `;` range, an
//      empty range, a `*` note, a link whose text names the zone, an icon not in the legend, a range not read.
//   4. THE ZEM ROW of a zone page: the struck classic number never read, the percent kept, an empty cell null.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { levelSpans, parseRecommendedLevels, zoneZem } from '../scripts/sources/zoneRecommendedPage'
import { ZONE_RECOMMENDED } from '../src/shared/zoneRecommended'
import { assertCorpusFloor } from './corpusFloor.mts'

const cache = (rel: string): URL => new URL(`../scripts/sources/cache/${rel}`, import.meta.url)

test('the committed levels are what the cached page parses to (regenerate when this fails)', () => {
  const { page, pageid, revid } = ZONE_RECOMMENDED.source
  const pages = JSON.parse(readFileSync(cache('pages/pages.json'), 'utf8')) as { pageid: number; title: string }[]
  assert.equal(pages.find((p) => p.title === page)?.pageid, pageid, 'the page cache lists the page under the same id')
  const file = cache(`pages/page-${String(pageid)}.wikitext`)
  assert.ok(existsSync(file), 'the page cache holds the text')
  const revs = (JSON.parse(readFileSync(cache('pages/index.json'), 'utf8')) as { revs: Record<string, number> }).revs
  assert.equal(revs[String(pageid)], revid, 'run: npx tsx scripts/gen-zone-recommended.mts')
  const scan = parseRecommendedLevels(readFileSync(file, 'utf8'))
  assert.deepEqual(scan.skipped, [], 'a row or cell the parser could not read')
  assert.deepEqual(
    scan.rows,
    ZONE_RECOMMENDED.levels.map(({ stem: _stem, ...r }) => r),
    'run: npx tsx scripts/gen-zone-recommended.mts'
  )
})

test('every row joins to the zone table, each zone once; the corpus keeps its size', () => {
  assertCorpusFloor(ZONE_RECOMMENDED.levels.length, 122, 'recommended-level rows')
  assertCorpusFloor(ZONE_RECOMMENDED.zem.length, 83, 'zone pages with a ZEM number')
  assert.deepEqual(ZONE_RECOMMENDED.levels.filter((r) => r.stem === null).map((r) => r.page), [])
  assert.deepEqual(ZONE_RECOMMENDED.zem.filter((r) => r.stem === null).map((r) => r.page), [])
  const stems = ZONE_RECOMMENDED.levels.map((r) => r.stem)
  assert.equal(new Set(stems).size, stems.length, 'no two rows on one zone')
  assert.equal(ZONE_RECOMMENDED.levels.find((r) => r.label === 'Erudin Palace')?.stem, 'erudnint', 'the link text names the zone')
})

const FIXTURE = `== Antonica ==
{| class="wikitable"
|- style="position: sticky;"
! style="width: 15%;"| Zone
! style="width: 5%;" | Type
! style="width: 5%;" | Lvl Range
! style=" min-width: 45px;" | 1
! style=" min-width: 45px;" | 5
! style=" min-width: 45px;" | 10
|-
| [[Blackburrow]] || Dungeon || 5 - 15 || [[file:goldCircle.png]] || [[file:lightblueCircle.png]] || [[file:orangeRing.png]]
|-
| [[Rathe Mountains]] || City; Hills || 1 - 25; 35-45 || [[file:lightpinkCircle.png]] || ||
|-
| [[Western Karana|Western Plains of Karana]] || Open || || || ||
|-
| [[Odd Zone]] || Open || about 20 || || ||
|-
| [[Purple Zone]] || Open || 1 - 5 || [[file:purpleStar.png]] || ||
|}
== Planes ==
{| class="wikitable"
! style="width: 15%;"| Zone
! style="width: 5%;" | Lvl Range
! style=" min-width: 45px;" | 45
|-
| [[Plane of Fear]] * || 45 - 55 || [[file:lightblueCircle.png]]
| [[Sleeper's Tomb]] || 60+ ||
|}
*Cannot enter before level 46
== Zone Experience Multiplier (ZEM) ==
{| class="wikitable"
!Zone
!Kill #1
|-
|A (100%) XP
|300
|}`

test('a zone whose page the wiki moved keeps its ZEM row, read from the new page (Chardok, 2026-12-12)', () => {
  // Chardok (Pre-Revamp) became a redirect to Chardok; without the follow only the Post-Revamp page's row was left.
  // The level table takes a zone's first row (zoneLevelTableGen.ts `zemContext`), so the zone's own page leads.
  assert.equal(ZONE_RECOMMENDED.zem.find((r) => r.stem === 'chardok')?.page, 'Chardok')
})

test('the table shapes: Type only where the table has it, ranges, notes, links, rows with no separator', () => {
  const scan = parseRecommendedLevels(FIXTURE)
  assert.deepEqual(scan.rows, [
    {
      page: 'Blackburrow',
      region: 'Antonica',
      type: ['Dungeon'],
      levelText: '5 - 15',
      levels: [{ min: 5, max: 15 }],
      marks: [
        { level: 1, fit: 'inefficient' },
        { level: 5, fit: 'efficient' },
        { level: 10, fit: 'special' }
      ]
    },
    {
      page: 'Rathe Mountains',
      region: 'Antonica',
      type: ['City', 'Hills'],
      levelText: '1 - 25; 35-45',
      levels: [
        { min: 1, max: 25 },
        { min: 35, max: 45 }
      ],
      marks: [{ level: 1, fit: 'notRecommended' }]
    },
    { page: 'Western Karana', label: 'Western Plains of Karana', region: 'Antonica', type: ['Open'], levelText: '', levels: [], marks: [] },
    { page: 'Purple Zone', region: 'Antonica', type: ['Open'], levelText: '1 - 5', levels: [{ min: 1, max: 5 }], marks: [] },
    {
      page: 'Plane of Fear',
      region: 'Planes',
      levelText: '45 - 55',
      levels: [{ min: 45, max: 55 }],
      marks: [{ level: 45, fit: 'efficient' }],
      note: 'Cannot enter before level 46'
    },
    { page: "Sleeper's Tomb", region: 'Planes', levelText: '60+', levels: [{ min: 60 }], marks: [] }
  ])
  assert.deepEqual(scan.skipped, ['Antonica Odd Zone: level range "about 20" not read', 'Antonica Purple Zone: icon purpleStar not in the legend'])
})

test('level spans: dash with or without spaces, an open top, parts, empty; anything else is not guessed', () => {
  assert.deepEqual(levelSpans('30-45'), [{ min: 30, max: 45 }])
  assert.deepEqual(levelSpans(' 60 + '), [{ min: 60 }])
  assert.deepEqual(levelSpans('50'), [{ min: 50, max: 50 }])
  assert.deepEqual(levelSpans(''), [])
  assert.equal(levelSpans('1 - 25; ?'), null)
})

const zemPage = (cell: string): string => `|-\n! [[Recommended Levels and ZEM List | ZEM]] ''' Value:'''\n|${cell}\n|}\n|}\n\n== Map ==`

test('a zone page ZEM: the EQ Legends number and percent, never the struck classic one', () => {
  assert.deepEqual(zoneZem(zemPage("<s>85</s> '''94''' (125%)")), { value: 94, percent: 125, text: '94 (125%)' })
  assert.deepEqual(zoneZem(zemPage("<s>75</s> '''82.5''' (110%)")), { value: 82.5, percent: 110, text: '82.5 (110%)' })
  assert.deepEqual(zoneZem(zemPage('85 (113%)')), { value: 85, percent: 113, text: '85 (113%)' })
  assert.deepEqual(zoneZem(zemPage("<s>90 (120%)</s> '''Raised to 144 (192%)'''")), { value: 144, percent: 192, text: 'Raised to 144 (192%)' })
  assert.equal(zoneZem(zemPage('')), null)
  assert.equal(zoneZem('{{Zonepage}} no ZEM row'), null)
})
