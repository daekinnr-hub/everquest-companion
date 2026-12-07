// levelingGuide.test.mts — the Leveling guide's pure logic (src/shared/levelingGuide.ts): ding-
// labeled ranges, zone kinds, the table and its winners, the fastest route, the token picks, and
// the bundled developer route (src/renderer/src/data/levelingDevRoute.json).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  atCapColumn,
  baseZoneName,
  buildGuide,
  farmRange,
  formatGuideHours,
  formatGuideRate,
  guideColumns,
  guideLevelCap,
  levelRanges,
  MIN_DROPS,
  MIN_DROPS_CHOICES,
  parseGuideData,
  pickColumn,
  placeOf,
  PODIUM,
  rangeOf,
  rankColumn,
  routeBands,
  DEFAULT_GUIDE_PREFS,
  zoneKind,
  type GuideData,
  type LevelRow
} from '../src/shared/levelingGuide'
import { CLASSIC_TOKEN_CRAWL_ZONES, tokenZones } from '../src/shared/levelingGuideToken'
import { sanitizeGuidePrefs } from '../src/shared/levelingGuidePrefs'
import { bandAlternates } from '../src/shared/levelingGuideAlternates'
import { setEraClock } from '../src/shared/eraScope'
import devRouteJson from '../src/renderer/src/data/levelingDevRoute.json'

const empty: GuideData = { levels: [], gold: [], motes: [], dc: [] }

test('a range "a-b" holds dings a+1..b; by 3 ends at 48-50', () => {
  assert.equal(rangeOf(2, 5), '1-5')
  assert.equal(rangeOf(5, 5), '1-5')
  assert.equal(rangeOf(6, 5), '5-10')
  assert.equal(rangeOf(50, 5), '45-50')
  assert.equal(rangeOf(2, 1), '1-2')
  assert.equal(rangeOf(48, 3), '45-48')
  assert.equal(rangeOf(49, 3), '48-50')
  assert.equal(rangeOf(50, 3), '48-50')
  assert.deepEqual(levelRanges(3).slice(-2), ['45-48', '48-50'])
  assert.equal(levelRanges(1).length, 49)
  assert.equal(levelRanges(5).length, 10)
})

test('gold and motes rows carry the level the player was at; 50 is its own column', () => {
  assert.equal(farmRange(10, 5), '10-15') // at 10, working toward ding 11
  assert.equal(farmRange(9, 5), '5-10')
  assert.equal(farmRange(49, 5), '45-50')
  assert.equal(farmRange(50, 5), atCapColumn())
  assert.deepEqual(guideColumns('levels', 5).includes(atCapColumn()), false)
  assert.deepEqual(guideColumns('gold', 5).at(-1), atCapColumn())
  assert.deepEqual(guideColumns('potential', 5).at(-1), atCapColumn())
})

test('zone kinds and base names follow the game\'s printed names', () => {
  assert.equal(zoneKind('Befallen'), 'D0')
  assert.equal(zoneKind('Befallen 4 (Refined)'), 'D4')
  assert.equal(zoneKind('Kerra Isle 1 (Awakened)'), 'D1')
  assert.equal(zoneKind('The Plane of Hate - Group'), 'DC')
  assert.equal(zoneKind('The Plane of Fear - Solo 4 (Refined)'), 'DC')
  assert.equal(baseZoneName('The Plane of Hate 4 (Refined)'), 'The Plane of Hate')
  assert.equal(baseZoneName('Kedge Keep'), 'Kedge Keep')
})

test('parseGuideData drops malformed rows and missing lists', () => {
  const d = parseGuideData({ levels: [['A', 5, 'S', 1, 1], ['B', 5, 'X', 1, 1], 'junk'], gold: null })
  assert.equal(d.levels.length, 1)
  assert.deepEqual(d.gold, [])
  assert.deepEqual(parseGuideData(null), empty)
})

test('levels: rate is levels over hours, the winner per range, zones by first range', () => {
  const data: GuideData = {
    ...empty,
    levels: [
      ['Slow', 3, 'S', 1, 1],
      ['Fast', 3, 'S', 1, 0.5],
      ['Fast', 4, 'G', 1, 0.5],
      ['Late', 12, 'S', 2, 1],
      ['Brief', 3, 'S', 1, 0.05] // 3 minutes: under the 5-minute floor
    ]
  }
  const t = buildGuide(data, { view: 'levels', pick: 'A', by: 5, kept: true })
  assert.equal(t.best.get('1-5')?.zone, 'Fast')
  assert.equal(t.best.get('1-5')?.rate, 2)
  // Either: solo (1 in 0.5 h) and group (1 in 0.5 h) tie, never pooled; a tie shows solo
  assert.equal(t.best.get('1-5')?.side, 'S')
  assert.deepEqual(t.zones, ['Fast', 'Slow', 'Late'])
  assert.ok(t.winners.has('Late') && !t.winners.has('Slow'))
  const solo = buildGuide(data, { view: 'levels', pick: 'S', by: 5, kept: true })
  assert.equal(solo.best.get('1-5')?.rate, 2) // 1 level in 0.5 h solo
  const ranked = rankColumn(t, '1-5', 'levels').map((c) => c.zone)
  assert.deepEqual(ranked, ['Fast', 'Slow'])
  // Best only: each range keeps its winner alone, in the table and the ranked list
  const path = buildGuide(data, { view: 'levels', pick: 'A', by: 5, kept: true, bestOnly: true })
  assert.deepEqual(path.zones, ['Fast', 'Late'])
  assert.ok(path.shown.every((c) => path.best.get(c.col) === c))
  assert.deepEqual(
    rankColumn(path, '1-5', 'levels').map((c) => c.zone),
    ['Fast']
  )
  assert.equal(sanitizeGuidePrefs({ bestOnly: true }).bestOnly, true)
  assert.equal(sanitizeGuidePrefs({}).bestOnly, false)
})

test('levels: under 0.5 levels does not rank', () => {
  const t = buildGuide({ ...empty, levels: [['Z', 3, 'S', 0.4, 0.2]] }, { view: 'levels', pick: 'A', by: 5, kept: true })
  assert.equal(t.shown.length, 0)
})

test('gold counts kept loot only when asked; potential is motes over gold-row hours', () => {
  const data: GuideData = {
    ...empty,
    gold: [
      ['Z', 10, 'S', 1, 100, 50],
      ['Z', 10, 'G', 1, 100, 0],
      ['Y', 50, 'S', 2, 400, 0]
    ],
    motes: [
      ['Z', 10, 6],
      ['Nowhere', 10, 9]
    ]
  }
  const kept = buildGuide(data, { view: 'gold', pick: 'A', by: 5, kept: true })
  // Either: the better side, solo 150 against group 100, never the two pooled (owner, 2026-11-29)
  assert.equal(kept.best.get('10-15')?.rate, 150)
  assert.equal(kept.best.get('10-15')?.side, 'S')
  assert.equal(kept.best.get(atCapColumn())?.zone, 'Y')
  const coin = buildGuide(data, { view: 'gold', pick: 'A', by: 5, kept: false })
  assert.equal(coin.best.get('10-15')?.rate, 100)
  const pot = buildGuide(data, { view: 'potential', pick: 'A', by: 5, kept: true })
  assert.equal(pot.best.get('10-15')?.rate, 3) // 6 motes over 2 h: no split, so the one pooled number left
  assert.equal(pot.best.get('10-15')?.side, null)
  assert.equal(pot.shown.length, 1)
  // these motes carry no S|G (an older Developer's route): All only, Solo and Group show nothing
  assert.equal(buildGuide(data, { view: 'potential', pick: 'S', by: 5, kept: true }).shown.length, 0)
  assert.equal(buildGuide(data, { view: 'potential', pick: 'G', by: 5, kept: true }).shown.length, 0)
})

test('potential: a cell needs MIN_DROPS Major Potential looted to rank (2 motes in 8 min do not win)', () => {
  const data: GuideData = {
    ...empty,
    gold: [
      ['The Permafrost Caverns - Group', 49, 'G', 8 / 60, 10, 0],
      ['Big', 49, 'G', 1, 10, 0]
    ],
    motes: [
      ['The Permafrost Caverns - Group', 49, 2],
      ['Big', 49, 5]
    ]
  }
  const pot = (minDrops?: number) => buildGuide(data, { view: 'potential', pick: 'A', by: 5, kept: true, minDrops })
  assert.equal(MIN_DROPS, 3)
  assert.equal(pot().best.get('45-50')?.zone, 'Big')
  assert.deepEqual(
    pot().shown.map((c) => c.zone),
    ['Big']
  )
  assert.equal(pot(0).best.get('45-50')?.zone, 'The Permafrost Caverns - Group') // "any": 15/hr beats 5/hr
  assert.equal(pot(10).shown.length, 0)
  // gold has no such floor: the 8-minute cell still ranks there
  assert.equal(buildGuide(data, { view: 'gold', pick: 'A', by: 5, kept: true }).shown.length, 2)
  assert.equal(sanitizeGuidePrefs({}).minDrops, MIN_DROPS)
  assert.equal(sanitizeGuidePrefs({ minDrops: 5 }).minDrops, 5)
  assert.equal(sanitizeGuidePrefs({ minDrops: 4 }).minDrops, MIN_DROPS)
  assert.ok(MIN_DROPS_CHOICES.includes(MIN_DROPS))
})

// ---- the runners-up (owner, 2026-11-29: "shows me the 2nd and 3rd runner up") ------------------

const four: GuideData = {
  ...empty,
  levels: [
    ['New Sebilis Expedition', 12, 'S', 3, 1], // 3/hr: the best
    ['B', 12, 'S', 2, 1], // 2/hr, ties with C: B came first
    ['C', 12, 'S', 2, 1],
    ['D', 12, 'S', 1, 1], // 4th: never marked
    ['Short', 12, 'S', 1, 0.05], // 20/hr but 3 minutes: under the 5-minute minimum
    ['E', 3, 'S', 1, 1] // alone in 1-5
  ]
}
const opts = { view: 'levels', pick: 'A', by: 5, kept: true } as const

test('alternates: the 2nd and 3rd best per range by the star rule, ties in order, minimums kept', () => {
  const t = buildGuide(four, { ...opts, alternates: true })
  assert.deepEqual(
    t.podium.get('10-15')?.map((c) => c.zone),
    ['New Sebilis Expedition', 'B', 'C']
  )
  assert.equal(t.best.get('10-15')?.zone, 'New Sebilis Expedition')
  assert.deepEqual(
    t.podium.get('1-5')?.map((c) => c.zone),
    ['E']
  )
  const cell = (z: string) => t.cells.find((c) => c.zone === z && c.col === '10-15')
  assert.deepEqual(
    ['New Sebilis Expedition', 'B', 'C', 'D', 'Short'].map((z) => {
      const c = cell(z)
      return c ? placeOf(t, c) : 'missing'
    }),
    [1, 2, 3, null, null]
  )
  assert.equal(PODIUM, 3)
  // off: the star alone, as before
  const off = buildGuide(four, opts)
  assert.deepEqual(
    off.podium.get('10-15')?.map((c) => c.zone),
    ['New Sebilis Expedition']
  )
  const b = off.cells.find((c) => c.zone === 'B')
  assert.equal(b ? placeOf(off, b) : 'missing', null)
  // ties reversed in the rows: the first seen still ranks first
  const swapped = buildGuide({ ...four, levels: [four.levels[0], four.levels[2], four.levels[1]] as LevelRow[] }, { ...opts, alternates: true })
  assert.deepEqual(
    swapped.podium.get('10-15')?.map((c) => c.zone),
    ['New Sebilis Expedition', 'C', 'B']
  )
  // a stricter minimum drops a cell from the podium, as from the star
  const strict = buildGuide(four, { ...opts, alternates: true, minLevels: 2 })
  assert.deepEqual(
    strict.podium.get('10-15')?.map((c) => c.zone),
    ['New Sebilis Expedition', 'B', 'C']
  )
  const stricter = buildGuide(four, { ...opts, alternates: true, minLevels: 3 })
  assert.deepEqual(
    stricter.podium.get('10-15')?.map((c) => c.zone),
    ['New Sebilis Expedition']
  )
})

test('alternates with Best only: the 2nd and 3rd stay on screen and in the ranked list', () => {
  const t = buildGuide(four, { ...opts, bestOnly: true, alternates: true })
  assert.deepEqual(t.shown.map((c) => c.zone).sort(), ['B', 'C', 'E', 'New Sebilis Expedition'])
  assert.deepEqual(
    rankColumn(t, '10-15', 'levels').map((c) => c.zone),
    ['New Sebilis Expedition', 'B', 'C']
  )
  assert.deepEqual([...t.winners].sort(), ['E', 'New Sebilis Expedition']) // gold names: the winners only
  const only = buildGuide(four, { ...opts, bestOnly: true })
  assert.deepEqual(only.shown.map((c) => c.zone).sort(), ['E', 'New Sebilis Expedition'])
  assert.equal(sanitizeGuidePrefs({}).alternates, false)
  assert.equal(sanitizeGuidePrefs({ alternates: true }).alternates, true)
  assert.equal(sanitizeGuidePrefs({ alternates: 1 }).alternates, false)
})

test('a route band names its next fastest zones over the band, the route minimums kept', () => {
  const rows: LevelRow[] = [
    ['A', 11, 'S', 1, 0.2],
    ['A', 12, 'S', 1, 0.2],
    ['B', 11, 'S', 0.5, 0.2],
    ['B', 12, 'G', 0.5, 0.2],
    ['C', 12, 'S', 0.6, 0.3],
    ['D', 12, 'S', 0.4, 0.05], // 5 levels/hr but 3 minutes and 0.4 levels: under the route minimums
    ['E', 14, 'S', 1, 0.2], // outside the band 10-12
    ['F', 11, 'S', 0.3, 0.2] // 0.3 levels: under 0.5
  ]
  const band = { from: 10, to: 12, zone: 'A' }
  assert.deepEqual(
    bandAlternates(rows, 'A', band).map((a) => [a.zone, Number(a.rate.toFixed(2))]),
    [
      ['B', 2.5],
      ['C', 2]
    ]
  )
  // the Solo / Group pick: B's solo half and its group half are each 0.5 levels in 12 minutes
  assert.deepEqual(
    bandAlternates(rows, 'S', band).map((a) => a.zone),
    ['B', 'C']
  )
  assert.deepEqual(
    bandAlternates(rows, 'G', band).map((a) => a.zone),
    ['B']
  )
  assert.deepEqual(bandAlternates(rows, 'A', { from: 10, to: 12, zone: 'B' }).map((a) => a.zone), ['A', 'C'])
})

test('pickColumn keeps a stored range that exists, else the first with a winner', () => {
  const t = buildGuide({ ...empty, levels: [['Z', 12, 'S', 2, 1]] }, { view: 'levels', pick: 'A', by: 5, kept: true })
  assert.equal(pickColumn(t, '1-5'), '1-5')
  assert.equal(pickColumn(t, 'nope'), '10-15')
  assert.equal(pickColumn(t, null), '10-15')
})

/** One row per ding from..to for a zone at a rate, 20 minutes each. */
function climb(zone: string, from: number, to: number, rate: number): LevelRow[] {
  const out: LevelRow[] = []
  for (let d = from; d <= to; d++) out.push([zone, d, 'S', rate / 3, 1 / 3])
  return out
}

test('route: a one-level blip under 15% faster folds into the zone around it; the last zone runs to the cap', () => {
  const rows = [...climb('A', 2, 10, 5), ['B', 6, 'S', 1.8, 1 / 3] as LevelRow]
  const { bands, folded } = routeBands(rows, 'A')
  assert.equal(folded, 1)
  assert.deepEqual(
    bands.map((b) => [b.from, b.to, b.zone]),
    [[1, 50, 'A']]
  )
})

test('route: a one-level band 15%+ faster stays; levels with no winner keep the previous zone', () => {
  const rows = [...climb('A', 2, 10, 5), ['B', 6, 'S', 2, 1 / 3] as LevelRow, ...climb('C', 13, 15, 5)]
  const { bands } = routeBands(rows, 'A')
  assert.deepEqual(
    bands.map((b) => [b.from, b.to, b.zone]),
    [
      [1, 5, 'A'],
      [5, 6, 'B'],
      [6, 12, 'A'],
      [12, 50, 'C'] // no data after 15: stays in C
    ]
  )
})

test('token: fastest version per zone, the fastest five starred, hours per token', () => {
  const { zones, hoursPerToken } = tokenZones([
    ['Kedge Keep', 2, 20],
    ['Kedge Keep 4 (Refined)', 1, 40],
    ['Permafrost Keep', 1, 10],
    ["Nagafen's Lair", 1, 15],
    ['The Plane of Hate 4 (Refined)', 1, 60],
    ['The Plane of Fear', 1, 30],
    ['The Ruins of Old Guk', 1, 90],
    ['New Sebilis Expedition 4 (Refined)', 30, 5]
  ])
  assert.equal(zones.length, CLASSIC_TOKEN_CRAWL_ZONES.length)
  assert.deepEqual(
    zones.filter((z) => z.pick).map((z) => z.zone),
    ['Permafrost Keep', "Nagafen's Lair", 'Kedge Keep', 'The Plane of Fear', 'The Plane of Hate']
  )
  assert.equal(zones.find((z) => z.zone === 'Kedge Keep')?.runs, 3)
  assert.equal(hoursPerToken, (10 + 15 + 20 + 30 + 60) / 60)
  assert.equal(tokenZones([['Kedge Keep', 1, 20]]).hoursPerToken, null)
})

test('formatting and stored settings', () => {
  assert.equal(formatGuideRate('gold', 2851.1), '2,851')
  assert.equal(formatGuideRate('gold', 4.25), '4.3')
  assert.equal(formatGuideRate('levels', 9.87), '9.9')
  assert.equal(formatGuideHours(0.5), '30 min')
  assert.equal(formatGuideHours(2.135), '2.1 h')
  assert.deepEqual(sanitizeGuidePrefs('junk'), DEFAULT_GUIDE_PREFS)
  assert.deepEqual(
    sanitizeGuidePrefs({ view: 'gold', pick: 'G', by: 3, kept: false, source: 'dev', rate: 'raw', minMinutes: 0, minLevels: 2, col: '10-13' }),
    {
      ...DEFAULT_GUIDE_PREFS,
      ...{ view: 'gold', pick: 'G', by: 3, kept: false, source: 'dev', rate: 'raw', minMinutes: 0, minLevels: 2, col: '10-13' }
    }
  )
  const b2 = sanitizeGuidePrefs({
    hidden: ['Befallen', 7, ''],
    wishOnly: true,
    merge: 'yes',
    climbRanks: { pre: 2, x: 31, y: 1.5, z: 0 },
    next: { race: 'Iksar', classes: ['Warrior', 3] },
    rate: 'next'
  })
  assert.deepEqual(b2.hidden, ['Befallen'])
  assert.equal(b2.wishOnly, true)
  assert.equal(b2.merge, false)
  assert.deepEqual(b2.climbRanks, { pre: 2, z: 0 })
  assert.deepEqual(b2.next, { race: 'Iksar', classes: ['Warrior', '', ''] })
  assert.equal(b2.rate, 'next')
  assert.equal(sanitizeGuidePrefs({ minMinutes: 7 }).minMinutes, 5)
  assert.equal(sanitizeGuidePrefs({ dev: false }).source, 'auto')
  assert.equal(sanitizeGuidePrefs({ by: 4 }).by, 5)
})

// ---- the bundled developer route --------------------------------------------------------------

const dev = parseGuideData(devRouteJson)

test('the developer route parses whole and names no character', () => {
  const raw = devRouteJson as unknown as Record<string, unknown[]>
  for (const k of ['levels', 'gold', 'motes', 'dc'] as const) assert.equal(dev[k].length, raw[k]?.length, k)
  assert.ok(dev.levels.length > 100 && dev.gold.length > 100)
  assert.equal(typeof (devRouteJson as { about?: unknown }).about, 'string')
})

// Regenerated 2026-11-29 by scripts/community/dev-route.mts with the app's own code (the owner's
// route: "+4 DC New Seb to 10", Befallen 4, Kedge Keep; the top levels now Hate then Fear).
test('the developer route at base rate: New Sebilis 4, Befallen 4, Kedge Keep, then Hate and Fear', () => {
  const { bands } = routeBands(dev.levels, 'A')
  const at = (ding: number): string => bands.find((b) => b.from < ding && ding <= b.to)?.zone ?? ''
  assert.deepEqual([bands[0]?.to, bands[0]?.zone], [10, 'New Sebilis Expedition 4 (Refined)'])
  let befallen = 0
  for (let d = 11; d <= 26; d++) if (at(d) === 'Befallen 4 (Refined)') befallen++
  assert.ok(befallen >= 12, `Befallen 4 holds ${String(befallen)} of 16 levels in 10-26`)
  // Either takes each level's better side (owner, 2026-11-29: "solo and group need to be split"), so
  // the group-only Old Paineel wins 32-35 and Kedge Keep holds 35-46 solo
  assert.ok(bands.some((b) => b.from <= 35 && b.to === 46 && b.zone === 'Kedge Keep' && b.side === 'S'))
  for (let d = 47; d <= 50; d++) assert.ok(['The Plane of Hate', 'The Plane of Fear'].includes(baseZoneName(at(d))), `ding ${String(d)}: ${at(d)}`)
  assert.match((devRouteJson as { about: string }).about, /computed by the app's own Leveling guide code/)
})

test('the player picks the minimums: time in zone and levels gained', () => {
  const data: GuideData = { ...empty, levels: [['Brief', 3, 'S', 1, 0.05], ['Thin', 3, 'S', 0.3, 0.5]] }
  const strict = buildGuide(data, { view: 'levels', pick: 'A', by: 5, kept: true })
  assert.equal(strict.shown.length, 0)
  const loose = buildGuide(data, { view: 'levels', pick: 'A', by: 5, kept: true, minHours: 0, minLevels: 0 })
  assert.deepEqual(loose.shown.map((c) => c.zone).sort(), ['Brief', 'Thin'])
  const anyTime = buildGuide({ ...empty, levels: [['Blink', 3, 'S', 1, 0.001]] }, { view: 'levels', pick: 'A', by: 5, kept: true, minHours: 0, minLevels: 0 })
  assert.equal(anyTime.shown.length, 0) // under 18 s is no rate
})

test('the cap follows the date (owner, 2026-11-29: "sure we can follow the date"): 50 now, 55 from Rulers of Kunark', () => {
  assert.equal(guideLevelCap(), 50, 'the tests stand on 2026-11-28')
  assert.equal(atCapColumn(), '50')
  setEraClock(() => new Date(2026, 11, 8, 0, 0, 1))
  try {
    assert.equal(guideLevelCap(), 55)
    assert.equal(atCapColumn(), '55')
    assert.equal(rangeOf(50, 5), '45-50')
    assert.equal(rangeOf(55, 5), '50-55')
    assert.equal(rangeOf(55, 3), '54-55')
    assert.deepEqual(levelRanges(3).slice(-2), ['51-54', '54-55'])
    assert.equal(levelRanges(1).length, 54)
    assert.equal(levelRanges(5).length, 11)
    // a row at 50 is no longer time at the cap: it works toward ding 51
    assert.equal(farmRange(50, 5), '50-55')
    assert.equal(farmRange(55, 5), '55')
    assert.equal(guideColumns('gold', 5).at(-1), '55')
    assert.equal(guideColumns('levels', 5).at(-1), '50-55')
    const data: GuideData = {
      ...empty,
      levels: [
        ['A', 52, 'S', 1, 1],
        ['A', 53, 'S', 1, 1]
      ],
      gold: [['Y', 50, 'S', 1, 100, 0], ['Y', 55, 'S', 1, 300, 0]]
    }
    const gold = buildGuide(data, { view: 'gold', pick: 'A', by: 5, kept: false })
    assert.equal(gold.best.get('50-55')?.rate, 100)
    assert.equal(gold.best.get('55')?.rate, 300)
    const { bands } = routeBands(data.levels, 'A')
    assert.deepEqual(bands.map((b) => [b.from, b.to, b.zone]), [[51, 55, 'A']], 'the route runs on past 50 to the new cap')
  } finally {
    setEraClock(null)
  }
})

test('ten-level grouping is selectable and partitions ding milestones without overlap', () => {
  assert.equal(sanitizeGuidePrefs({ by: 10 }).by, 10)
  assert.equal(rangeOf(2, 10), '1-10')
  assert.equal(rangeOf(10, 10), '1-10')
  assert.equal(rangeOf(11, 10), '10-20')
  assert.equal(rangeOf(20, 10), '10-20')
  assert.equal(farmRange(10, 10), '10-20')
})

test('the run settings (PR #25) read from the one Guide key, and a broken value is the default', () => {
  const d = sanitizeGuidePrefs({})
  assert.equal(d.journey, false)
  assert.equal(d.timeMode, 'active')
  assert.deepEqual(d.runStarts, {})
  const p = sanitizeGuidePrefs({ journey: true, timeMode: 'real', runStarts: { 'drywrought_oggok:enc/mnk/pal': 5, bad: 'x', neg: -1 } })
  assert.equal(p.journey, true)
  assert.equal(p.timeMode, 'real')
  assert.deepEqual(p.runStarts, { 'drywrought_oggok:enc/mnk/pal': 5 })
  assert.equal(sanitizeGuidePrefs({ timeMode: 'wall' }).timeMode, 'active')
  assert.equal(sanitizeGuidePrefs({ by: 10 }).by, 10, 'groups of 10 sit beside 1, 2, 3 and 5')
  assert.deepEqual(Object.keys(DEFAULT_GUIDE_PREFS).filter((k) => !(k in sanitizeGuidePrefs({}))), [])
})
