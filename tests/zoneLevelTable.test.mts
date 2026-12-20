// The Where to level table (src/shared/zoneLevelTable.ts), baked at dev time by
// scripts/gen-zone-level-table.mts into src/shared/zoneLevelTable.json (owner, 2026-12-09).
//
// WHAT IS PINNED HERE:
//   1. THE COMMITTED FILE IS TODAY'S BUILD. Building it again from the committed data gives the same text. A
//      red here after a wiki delta means: run `npx tsx scripts/gen-zone-level-table.mts` and commit the file.
//   2. THE DERIVED DOTS AND THE FIT read HUNT TARGETS, not the zone's share (owner, 2026-12-09: "you don't
//      have to kill ALL mobs in a zone"): 4+ mobs conning light blue to yellow efficient, 1-3 slow, red-only
//      near it not recommended, never "only for specific reasons".
//   6. THE BAKE IS DATE-FREE: every era's mobs, staged; another clock builds the same bytes.
//   3. THE ZEM CHOICE: proven, then measured (scaled to the anchor's wiki ZEM), then the wiki, then the
//      flagged average.
//   4. RAID TARGETS never count (band, levels, top); TOWNSFOLK are counted out; a zone string the zone
//      table cannot place is no row.
//   5. CITIES never list (a wiki City; "City; Hills" stays); "only for specific reasons" never for
//      experience; "not recommended" never for experience or motes; the order is fit x ZEM.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setEraClock } from '../src/shared/eraScope'
import { buildLevelTable, levelTableText } from '../scripts/sources/zoneLevelTableGen'
import { deriveDot, levelSteps, resolveZem } from '../src/shared/zoneLevelTableBuild'
import { ZONE_LEVEL_TABLE, admitRow, judgeZone, rankLevelTable, rowDetails, zemFactor, zoneAt, type BakedZone, type LevelTable, type TableZone } from '../src/shared/zoneLevelTable'
import { zoneHuntable } from '../src/shared/zoneAdvice'
import type { MobEntry } from '../src/shared/mobTypes'

const MOBS = (JSON.parse(readFileSync(new URL('../src/renderer/src/data/eqlegends/mobs.json', import.meta.url), 'utf8')) as { mobs: MobEntry[] }).mobs

test('the committed table is what the committed data builds today (regenerate when this fails)', () => {
  const committed = readFileSync(new URL('../src/shared/zoneLevelTable.json', import.meta.url), 'utf8')
  // Line endings normalized: a checkout may hold the file with LF or CRLF.
  const lf = (x: string): string => x.replace(/\r\n/g, '\n')
  assert.equal(lf(levelTableText(buildLevelTable(MOBS))), lf(committed), 'run: npx tsx scripts/gen-zone-level-table.mts')
})

test('the level steps are the wiki columns up to the cap', () => {
  assert.deepEqual(levelSteps(55), [1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55])
})

test('another clock builds the same bytes (a release day changes nothing until the data does)', () => {
  const today = levelTableText(buildLevelTable(MOBS))
  try {
    // Before Kunark's launch (classic in play) and long after it: the same file either way.
    for (const day of [new Date(2026, 10, 1), new Date(2028, 0, 1)]) {
      setEraClock(() => day)
      assert.equal(levelTableText(buildLevelTable(MOBS)), today, day.toDateString())
    }
  } finally {
    setEraClock(null)
  }
})

test('a derived dot counts hunt targets, not the share of the zone, and never says "specific reasons"', () => {
  // Four level-45 mobs among forty far above: the four are enough to hunt (The Hole's ghosts, Rathe's giants).
  const levels = [...[44, 45, 45, 46], ...Array<number>(40).fill(60)]
  assert.equal(deriveDot(45, levels), 'efficient')
  assert.equal(deriveDot(45, [44, 45, 60, 60, 60]), 'inefficient', 'two targets: possible but slow')
  assert.equal(deriveDot(35, [40, 41, 42]), 'notRecommended', 'every mob red and close above')
  assert.equal(deriveDot(20, [40, 41, 42]), null, 'red and far above: nothing')
  assert.equal(deriveDot(55, [5, 6, 7]), null, 'only gray: nothing')
  assert.equal(deriveDot(45, levels, [{ min: 20, max: 30 }]), 'inefficient', 'far past the wiki range: at most slow')
  for (let st = 1; st <= 55; st++) assert.notEqual(deriveDot(st, levels), 'special')
})

test('the ZEM: proven, then measured, both scaled to the anchor; then the wiki; then the flagged average', () => {
  assert.deepEqual(resolveZem({ wikiPct: 185, measured: { relative: 1.5, proven: true }, anchorPct: 114.7, averagePct: 132 }), { pct: 172, source: 'proven', wikiPct: 185 })
  assert.deepEqual(resolveZem({ measured: { relative: 1.11, proven: false }, anchorPct: 114.7, averagePct: 132 }), { pct: 127, source: 'measured' })
  assert.deepEqual(resolveZem({ wikiPct: 125, anchorPct: 114.7, averagePct: 132 }), { pct: 125, source: 'wiki' })
  assert.deepEqual(resolveZem({ anchorPct: 114.7, averagePct: 132 }), { pct: 132, source: 'est' })
})

const mob = (name: string, level: number, zone: string, extra: Partial<MobEntry> = {}): MobEntry => ({ page: name, name, level: String(level), zones: [zone], ...extra }) as MobEntry

test('raid targets and townsfolk do not count; a zone string the table cannot place is no row', () => {
  const fixture = [
    ...[34, 36, 38, 40, 42, 44, 46, 48, 50].map((l, i) => mob(`a kedge mob ${String(i)}`, l, 'Kedge Keep')),
    mob('Phinigel Autropos', 53, 'Kedge Keep', { raidTarget: true }),
    mob('Merchant Bob', 50, 'Kedge Keep', { class: 'Merchant' }),
    mob('a wanderer', 20, 'Most starting zones'),
    mob('a velious drake', 52, 'Kedge Keep', { outOfEra: true, eraTag: 'Velious' }),
    mob('Hand of the Maestro', 17, 'Plane of Hate', { raidTarget: true }),
    mob('Innoruuk', 60, 'Plane of Hate', { raidTarget: true }),
    ...[49, 50, 52, 54].map((l, i) => mob(`a hate mob ${String(i)}`, l, 'Plane of Hate'))
  ]
  const t = buildLevelTable(fixture)
  const baked = t.zones.find((z) => z.zone === 'Kedge Keep')
  assert.ok(baked !== undefined)
  const kedge = zoneAt(baked, 'kunark', t.steps.length)
  // The Velious drake counts only once Velious is in play: its own stage, read at runtime.
  assert.ok(!kedge.levels.includes(52))
  assert.ok(zoneAt(baked, 'velious', t.steps.length).levels.includes(52))
  // The owner's override: Hand of the Maestro spawns outside the raid and counts; Innoruuk stays raid-only.
  const hateBaked = t.zones.find((z) => z.zone === 'The Plane of Hate')
  assert.ok(hateBaked !== undefined)
  const hate = zoneAt(hateBaked, 'kunark', t.steps.length)
  assert.ok(hate.levels.includes(17))
  assert.deepEqual(hate.raid.map((r) => r.name), ['Innoruuk'])
  assert.ok(!kedge.levels.includes(53), 'the raid boss is not a counted level')
  assert.notEqual(kedge.top?.name, 'Phinigel Autropos')
  assert.deepEqual(kedge.raid, [{ name: 'Phinigel Autropos', level: 53 }])
  assert.equal(kedge.left.townsfolk, 1)
  assert.equal(kedge.levels.length, 9)
  assert.ok(!t.zones.some((z) => z.zone === 'Most starting zones'))
})

const zone = (over: Partial<TableZone>): TableZone => ({
  zone: 'Testzone',
  type: [],
  levels: [40, 42, 44, 45, 46, 48, 50, 50, 52, 54],
  band: { lo: 42, hi: 52, n: 10 },
  zem: { pct: 100, source: 'wiki' },
  dots: Array<null>(12).fill(null),
  dotSource: 'derived',
  raid: [],
  left: { townsfolk: 0, high: [], highN: 0, low: [], lowN: 0 },
  ...over
})
/** A resolved test zone as the file bakes it: one classic stage. */
const baked = (z: TableZone): BakedZone => {
  const { levels, band, top, left, dots, ...rest } = z
  return { ...rest, ...(z.dotSource === 'wiki' ? { dots } : {}), stages: [{ era: 'classic', levels, ...(band === undefined ? {} : { band }), ...(top === undefined ? {} : { top }), left, ...(z.dotSource === 'wiki' ? {} : { dots }) }] }
}
const table = (zones: TableZone[]): LevelTable => ({ source: { page: 'p', pageid: 1, revid: 1 }, levelCap: 55, steps: levelSteps(55), zemAverage: 132, zemCount: 1, zemAnchor: { zone: 'x', pct: 114.7 }, zones: zones.map(baked) })

test('cities never list, "City; Hills" does; the wiki marks keep zones off experience and motes', () => {
  const t = table([])
  const row = (z: TableZone) => judgeZone(t, z, { level: 45, goal: 'exp' })!
  assert.equal(admitRow(row(zone({ type: ['City'] })), 45, 'exp'), 'city')
  assert.equal(admitRow(row(zone({ type: ['City', 'Hills'] })), 45, 'exp'), 'ok')
  const marked = (fit: 'special' | 'notRecommended') => zone({ dotSource: 'wiki', dots: levelSteps(55).map((s) => (s === 45 ? fit : null)), wiki: { text: '40 - 50', spans: [{ min: 40, max: 50 }] } })
  assert.equal(admitRow(row(marked('special')), 45, 'exp'), 'special')
  assert.equal(admitRow(judgeZone(t, marked('special'), { level: 45, goal: 'motes' })!, 45, 'motes'), 'ok')
  assert.equal(admitRow(row(marked('notRecommended')), 45, 'exp'), 'notRecommended')
  assert.equal(admitRow(judgeZone(t, marked('notRecommended'), { level: 45, goal: 'motes' })!, 45, 'motes'), 'notRecommended')
})

test('the experience order is fit x ZEM; the wish order is the wished count first', () => {
  const t = table([zone({ zone: 'Plain', zem: { pct: 100, source: 'wiki' } }), zone({ zone: 'Bonus', zem: { pct: 172, source: 'proven' } })])
  const exp = rankLevelTable(t, 45, 'exp', { huntable: () => true, era: 'kunark' })
  assert.deepEqual(exp.rows.map((r) => r.z.zone), ['Bonus', 'Plain'])
  assert.ok(Math.abs(exp.rows[0].score - exp.rows[0].match * 1.72) < 1e-9)
  const wish = rankLevelTable(t, 45, 'wish', { huntable: () => true, era: 'kunark', wished: new Map([['Plain', 3], ['Bonus', 1]]) })
  assert.deepEqual(wish.rows.map((r) => r.z.zone), ['Plain', 'Bonus'])
  const none = rankLevelTable(t, 45, 'wish', { huntable: () => true, era: 'kunark' })
  assert.equal(none.rows.length, 0)
  assert.equal(none.leftOut.get('noWish')?.length, 2)
})

test('the hover names the raid version bosses and the watch-out, not the raid boss as a hazard', () => {
  const t = table([])
  const z = zone({ top: { name: 'a big one', level: 53 }, raid: [{ name: 'Trakanon', level: 65 }] })
  const lines = rowDetails(judgeZone(t, z, { level: 45, goal: 'exp' })!, 45, 'exp')
  assert.ok(lines.includes('Raid version only: Trakanon (L65)'))
  assert.ok(lines.includes('Watch out: up to L53 (a big one)'))
})

test('the fit counts hunt targets: a few suitable mobs among many others still rank (owner, 2026-12-09)', () => {
  const t = table([])
  const few = zone({ zone: 'Few', levels: [...[44, 45, 45, 46, 47, 45, 44], ...Array<number>(40).fill(62)], band: { lo: 44, hi: 62, n: 47 } })
  const none = zone({ zone: 'None', levels: Array<number>(40).fill(62), band: { lo: 62, hi: 62, n: 40 } })
  const r = judgeZone(t, few, { level: 45, goal: 'exp' })!
  assert.equal(r.good, 7)
  assert.equal(admitRow(r, 45, 'exp'), 'ok')
  assert.ok(r.match > 0.5, 'seven targets rank the zone, whatever the 40 others are')
  assert.equal(admitRow(judgeZone(t, none, { level: 45, goal: 'exp' })!, 45, 'exp'), 'high')
  // GRADED, NOT CAPPED (2026-12-10): more targets still help, each a little less, so decent zones no longer tie at 1.0
  const many = zone({ zone: 'Many', levels: Array.from({ length: 40 }, (_, i) => 43 + (i % 5)), band: { lo: 43, hi: 47, n: 40 } })
  const m = judgeZone(t, many, { level: 45, goal: 'exp' })!
  assert.ok(m.match > r.match, `forty targets (${m.match.toFixed(2)}) beat seven (${r.match.toFixed(2)})`)
  assert.ok(m.match < 1.0001)
})

test('an estimated ZEM lifts a zone at half its bonus; a known one counts in full', () => {
  assert.ok(Math.abs(zemFactor({ pct: 132, source: 'est' }) - 1.16) < 1e-9)
  assert.equal(zemFactor({ pct: 172, source: 'proven' }), 1.72)
  assert.equal(zemFactor({ pct: 125, source: 'wiki' }), 1.25)
})

// THE COMMITTED TABLE, RANKED THE WAY THE APP RANKS IT (MapZoneAdvice: zoneHuntable with the in-play eras),
// on a Kunark-era clock: the owner's level 55 list of 2026-12-10 led with a mobs-only zone and listed
// Butcherblock (1-15) and Everfrost (1-12) in the top 12.
function appRank(level: number): string[] {
  setEraClock(() => new Date('2026-12-10T12:00:00Z'))
  try {
    return rankLevelTable(ZONE_LEVEL_TABLE, level, 'exp', { huntable: (z) => zoneHuntable(z, level, true) }).rows.map((r) => r.z.zone)
  } finally {
    setEraClock(null)
  }
}

test('at 45 the proven 172% Kedge Keep leads; at 55 the wiki range governs and thin mob data does not lead', () => {
  assert.equal(appRank(45)[0], 'Kedge Keep')
  const at55 = appRank(55)
  const byZone = new Map(ZONE_LEVEL_TABLE.zones.map((z) => [z.zone, z]))
  for (const name of at55.slice(0, 15)) {
    const spans = byZone.get(name)?.wiki?.spans ?? []
    const top = Math.max(...spans.map((s) => s.max ?? 99))
    assert.ok(spans.length === 0 || top > 30, `${name} (wiki range topping out at ${String(top)}) is not a level 55 zone`)
  }
  const at = (name: string): number => (at55.includes(name) ? at55.indexOf(name) : Infinity)
  // Thin mob data sits under every zone the wiki marks at 55, whichever those are: the set moves with the
  // wiki (2026-12-18 it put Chardok at "50" with one mark, so Chardok is no longer a 55 zone), the rule does not.
  const marked55 = ZONE_LEVEL_TABLE.zones
    .filter((z) => z.dotSource === 'wiki' && at55.includes(z.zone))
    .filter((z) => (judgeZone(ZONE_LEVEL_TABLE, zoneAt(z, 'kunark', ZONE_LEVEL_TABLE.steps.length), { level: 55, goal: 'exp' })?.dot ?? null) !== null)
    .map((z) => z.zone)
  assert.ok(marked55.length >= 3, `the wiki marks some zones at 55: ${marked55.join(', ')}`)
  assert.ok(byZone.get(at55[0]!)?.dotSource === 'wiki', `${String(at55[0])} leads at 55 with no wiki mark`)
  for (const thin of ['Nektropos Castle', 'Lake Nerius']) {
    for (const zone of marked55) assert.ok(at(thin) > at(zone), `${thin} is under ${zone}, which the wiki marks at 55`)
  }
  for (const level of [10, 30, 55]) {
    const rows = appRank(level)
    for (const city of ['Cabilis', 'Cabilis West', 'Cabilis East', 'Kerra Isle', 'New Sebilis Expedition']) assert.ok(!rows.includes(city), `${city} at ${String(level)}`)
  }
})

test("past the wiki table's last column (50) its last mark stands inside the zone's range, not beyond it", () => {
  const t = ZONE_LEVEL_TABLE
  const judge = (name: string) => {
    const baked = t.zones.find((z) => z.zone === name)!
    return judgeZone(t, zoneAt(baked, 'kunark', t.steps.length), { level: 55, goal: 'exp' })!
  }
  assert.equal(judge('The Plane of Hate').dot, 'efficient', 'Hate, 45-55: the 50 mark stands at 55')
  assert.equal(judge('Kedge Keep').dot, null, 'Kedge Keep, 35-50: no mark past its range')
})

test("each region's table has its own last column: a 55 column in one does not blank another's 55", () => {
  // 2026-12-18: the page's Rulers of Kunark table took a 55 column (Old Sebilis gold there) while Planes still
  // ends at 50. One page-wide last column read Hate's unwritten 55 as blank.
  const at = (s: number, fit: 'efficient' | 'inefficient') => levelSteps(55).map((x) => (x === s ? fit : null))
  const hate = zone({ zone: 'Hate', region: 'Planes', dotSource: 'wiki', dots: at(50, 'efficient'), wiki: { text: '45 - 55', spans: [{ min: 45, max: 55 }] } })
  const seb = zone({ zone: 'Seb', region: 'Rulers of Kunark', dotSource: 'wiki', dots: at(55, 'inefficient'), wiki: { text: '45 - 50', spans: [{ min: 45, max: 50 }] } })
  const dull = zone({ zone: 'Dull', region: 'Rulers of Kunark', dotSource: 'wiki', dots: at(50, 'efficient'), wiki: { text: '45 - 55', spans: [{ min: 45, max: 55 }] } })
  const t = table([hate, seb, dull])
  assert.equal(judgeZone(t, hate, { level: 55, goal: 'exp' })?.dot, 'efficient', 'Planes ends at 50: its 50 mark stands at 55')
  assert.equal(judgeZone(t, seb, { level: 55, goal: 'exp' })?.dot, 'inefficient')
  assert.equal(judgeZone(t, dull, { level: 55, goal: 'exp' })?.dot, null, 'Kunark has a 55 column: a blank there is the wiki’s own')
})
