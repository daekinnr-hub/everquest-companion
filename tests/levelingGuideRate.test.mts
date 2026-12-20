// levelingGuideRate.test.mts — the Leveling guide's Rate and Since over My log
// (src/shared/levelingGuideRate.ts, levelingGuide.ts buildGuide, levelingGuideLog.ts visits; owner,
// 2026-11-29: "we need to see the "best"", "yes we want our best visit, probably an average excluding
// outliers right? then they can choose, default being best?", "perhaps also include some sort of last
// 30 days calculation to exclude OLD data as an option?"), and Either: solo and group never pooled
// ("solo and group need to be split that's not fair because if i suck, and i'm in a group with 4
// bards doing DDD at 3k dps... and i'm doing 300dps that's not valid").

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildGuide, DEFAULT_GUIDE_PREFS, rankColumn, routeBands, type GuideData, type GuideOptions } from '../src/shared/levelingGuide'
import { sanitizeGuidePrefs } from '../src/shared/levelingGuidePrefs'
import { iqrKeep, routeRows, sinceFrom } from '../src/shared/levelingGuideRate'
import { guideFromLog } from '../src/shared/levelingGuideLog'
import type { ProgressionSnap } from '../src/shared/progressionTypes'
import type { LevelEvent, LootEvent } from '../src/shared/types'

const empty: GuideData = { levels: [], gold: [], motes: [], dc: [] }
const MIN = 60_000
const T0 = new Date(2026, 9, 1, 12).getTime() // Oct 1: no XP event

const lv = (o: Partial<GuideOptions> = {}): GuideOptions => ({ view: 'levels', pick: 'S', by: 5, kept: true, ...o })

// ---- Either: solo and group are never pooled ----------------------------------------------------

test('Either shows the better side of a cell with both, its S / G badge set, never the two pooled', () => {
  const data: GuideData = {
    ...empty,
    levels: [
      ['Z', 46, 'S', 2, 1],
      ['Z', 47, 'G', 3, 1]
    ],
    gold: [
      ['Z', 46, 'S', 1, 300, 0],
      ['Z', 46, 'G', 2, 400, 0]
    ]
  }
  const c = buildGuide(data, lv({ pick: 'A' })).best.get('45-50')
  assert.equal(c?.rate, 3) // group 3 lv/hr, not 5 over 2 h
  assert.equal(c?.side, 'G')
  assert.equal(c?.amount, 3)
  assert.equal(c?.hours, 1)
  assert.deepEqual([c?.soloRate, c?.groupRate], [2, 3]) // the hover gives both
  const g = buildGuide(data, { view: 'gold', pick: 'A', by: 5, kept: true }).best.get('45-50')
  assert.deepEqual([g?.rate, g?.side], [300, 'S']) // solo 300 pp/hr beats group 200, not 700 / 3
  // Solo and Group stay that side only, no badge
  assert.deepEqual([buildGuide(data, lv({ pick: 'S' })).best.get('45-50')?.rate, buildGuide(data, lv({ pick: 'S' })).best.get('45-50')?.side], [2, null])
  // the minimums are per side: a group side under 5 minutes does not rank, solo shows
  const thin: GuideData = { ...empty, levels: [['Z', 46, 'S', 1, 1], ['Z', 46, 'G', 1, 0.05]] }
  assert.deepEqual([buildGuide(thin, lv({ pick: 'A' })).best.get('45-50')?.side, buildGuide(thin, lv({ pick: 'A' })).best.get('45-50')?.rate], ['S', 1])
})

test('Either on the route: each level takes its better side, the band says which', () => {
  const rows: GuideData['levels'] = [
    ['Z', 46, 'S', 1, 1],
    ['Z', 46, 'G', 1, 0.5],
    ['Z', 47, 'S', 1, 1],
    ['Z', 47, 'G', 1, 0.5]
  ]
  const band = routeBands(rows, 'A').bands[0]
  assert.deepEqual([band?.zone, band?.side, band?.rate, band?.hours], ['Z', 'G', 2, 1])
})

// ---- Best visit, Typical, Every visit -----------------------------------------------------------

/** Zone Z at ding 46 solo: three visits (1 lv in 1 h, 1 in 30 min, 1 in 15 min). */
const threeVisits: GuideData = {
  ...empty,
  levels: [['Z', 46, 'S', 3, 1.75]],
  visits: {
    levels: [
      ['Z', 46, 'S', 1, 1, 1000],
      ['Z', 46, 'S', 1, 0.5, 2000],
      ['Z', 46, 'S', 1, 0.25, 3000]
    ],
    farm: []
  }
}

test('Best visit: the fastest single visit passing the "Time in zone" pick, no fixed floor; Every visit pools them all', () => {
  // owner, 2026-11-29: "why would best have a 20 min rule that contradicts the drop down selection"
  const c = buildGuide(threeVisits, lv({ rateMode: 'best', minHours: 0 })).best.get('45-50')
  assert.equal(c?.rate, 4) // the 15-minute visit counts: only the player's pick is a floor
  assert.equal(c?.hours, 0.25)
  assert.deepEqual(c?.note, { mode: 'best', start: 3000, used: 1, dropped: 0, of: 3 })
  // with "Time in zone" 20+ min the 15-minute visit is out
  const c20 = buildGuide(threeVisits, lv({ rateMode: 'best', minHours: 20 / 60 })).best.get('45-50')
  assert.deepEqual([c20?.rate, c20?.note?.start], [2, 2000])
  const all = buildGuide(threeVisits, lv({ rateMode: 'all' })).best.get('45-50')
  assert.equal(all?.rate, 3 / 1.75)
  assert.equal(all?.note, null)
  // the default (no rateMode) is the pooled number, unchanged
  assert.equal(buildGuide(threeVisits, lv()).best.get('45-50')?.rate, 3 / 1.75)
  // the ranked list's bar carries the visit too
  assert.equal(rankColumn(buildGuide(threeVisits, lv({ rateMode: 'best', minHours: 0 })), '45-50', 'levels')[0]?.solo.note?.start, 3000)
})

test('Best visit in Major Potential needs 3+ looted in the visit, or the "Potential looted" pick when higher', () => {
  const data: GuideData = {
    ...empty,
    gold: [['Z', 55, 'G', 3.5, 0, 0]],
    motes: [['Z', 55, 12, 'G']],
    visits: {
      levels: [],
      farm: [
        ['Z', 55, 'G', 0.5, 0, 0, 2, 1], // 4/hr on 2 motes: under 3
        ['Z', 55, 'G', 1, 0, 0, 4, 2], // 4/hr
        ['Z', 55, 'G', 2, 0, 0, 6, 3] // 3/hr
      ]
    }
  }
  const pot = (minDrops?: number) => buildGuide(data, { view: 'potential', pick: 'G', by: 5, kept: true, rateMode: 'best', minDrops }).best.get('55')
  assert.deepEqual([pot()?.rate, pot()?.note?.start], [4, 2])
  assert.deepEqual([pot(5)?.rate, pot(5)?.note?.start], [3, 3]) // only the 6-mote visit has 5+
  // no visit has 10: the cell falls back to every visit pooled (12 in 3.5 h) rather than vanishing
  // (owner, 2026-11-29: "i did a lot of D4 new seb 1-10 and it's not showing up anymore?")
  assert.deepEqual([pot(10)?.rate, pot(10)?.note?.pooled], [12 / 3.5, true])
})

test('Typical: the visits time-weighted, outliers dropped by 1.5 x IQR from 4 visits up', () => {
  assert.deepEqual(iqrKeep([2, 2.2, 2.4, 2.1, 9]), [true, true, true, true, false])
  assert.deepEqual(iqrKeep([2, 2.2, 9]), [true, true, true]) // under 4: nothing dropped
  assert.deepEqual(iqrKeep([0.1, 2, 2.2, 2.4, 2.1]), [false, true, true, true, true]) // a slow one too
  const visit = (rate: number, start: number): readonly [string, number, 'S', number, number, number] => ['Z', 46, 'S', rate * 0.5, 0.5, start]
  const five: GuideData = {
    ...empty,
    levels: [['Z', 46, 'S', 8.85, 2.5]],
    visits: { levels: [visit(2, 1), visit(2.2, 2), visit(2.4, 3), visit(2.1, 4), visit(9, 5)], farm: [] }
  }
  const c = buildGuide(five, lv({ rateMode: 'typical' })).best.get('45-50')
  assert.ok(Math.abs((c?.rate ?? 0) - (1 + 1.1 + 1.2 + 1.05) / 2) < 1e-9)
  assert.deepEqual(c?.note, { mode: 'typical', start: null, used: 4, dropped: 1, of: 5 })
  const three: GuideData = { ...five, visits: { levels: [visit(2, 1), visit(2.2, 2), visit(9, 5)], farm: [] } }
  const t = buildGuide(three, lv({ rateMode: 'typical' })).best.get('45-50')
  assert.ok(Math.abs((t?.rate ?? 0) - (1 + 1.1 + 4.5) / 1.5) < 1e-9)
  assert.deepEqual([t?.note?.used, t?.note?.dropped], [3, 0])
})

test('Best and Typical are per side: Either picks the better best visit, never a visit pooled across sides', () => {
  const data: GuideData = {
    ...empty,
    levels: [
      ['Z', 46, 'S', 1, 1],
      ['Z', 46, 'G', 1.5, 1]
    ],
    visits: {
      levels: [
        ['Z', 46, 'S', 1, 0.5, 1], // solo 2/hr in visit 1
        ['Z', 46, 'G', 0.5, 0.5, 1], // group 1/hr in the same visit
        ['Z', 46, 'S', 0, 0.5, 2],
        ['Z', 46, 'G', 1, 0.5, 2] // group 2/hr ... and visit 1's two sides are not one 1.5 lv/hr visit
      ],
      farm: []
    }
  }
  const c = buildGuide(data, lv({ pick: 'A', rateMode: 'best' })).best.get('45-50')
  assert.deepEqual([c?.rate, c?.side, c?.soloRate, c?.groupRate], [2, 'S', 2, 2])
})

test('the Developer route has no visits: Best and Typical show its pooled rows', () => {
  const data: GuideData = { ...empty, levels: [['Z', 46, 'S', 3, 1.75]] }
  assert.equal(buildGuide(data, lv({ rateMode: 'best' })).best.get('45-50')?.rate, 3 / 1.75)
  assert.equal(routeRows(data.levels, undefined, { pick: 'S', mode: 'best' }), data.levels)
})

test('the route follows Best visit: per ding, the fastest qualifying visit', () => {
  const rows = routeRows(threeVisits.levels, threeVisits.visits?.levels, { pick: 'S', mode: 'best' })
  assert.deepEqual(rows, [['Z', 46, 'S', 1, 0.25]]) // no fixed floor: the 15-minute visit is fastest
  assert.deepEqual(routeRows(threeVisits.levels, threeVisits.visits?.levels, { pick: 'S', mode: 'best', minHours: 20 / 60 }), [['Z', 46, 'S', 1, 0.5]])
  const either = routeRows(threeVisits.levels, threeVisits.visits?.levels, { pick: 'A', mode: 'best' })
  assert.deepEqual(either, [['Z', 46, 'S', 1, 0.25]]) // a side with no visit has no row
})

test('Rate and Since are remembered: Best visit and every day by default', () => {
  assert.equal(DEFAULT_GUIDE_PREFS.rateMode, 'best')
  assert.equal(DEFAULT_GUIDE_PREFS.since, 0)
  assert.equal(sanitizeGuidePrefs({ rateMode: 'typical', since: 30 }).rateMode, 'typical')
  assert.equal(sanitizeGuidePrefs({ rateMode: 'typical', since: 30 }).since, 30)
  assert.equal(sanitizeGuidePrefs({ rateMode: 'mean', since: 14 }).rateMode, 'best')
  assert.equal(sanitizeGuidePrefs({ rateMode: 'mean', since: 14 }).since, 0)
  assert.equal(sinceFrom(0, T0), null)
  assert.equal(sinceFrom(30, new Date(2026, 10, 29, 15).getTime()), new Date(2026, 9, 30).getTime()) // "since Oct 30"
})

// ---- visits from the log --------------------------------------------------------------------------

/** A snapshot of solo XP lines (minutes after T0), each with a kill, over zone intervals. */
function snapOf(o: { samples: number[]; pct?: number; zones: [string, number, number][]; offline?: [number, number][] }): ProgressionSnap {
  const at = (m: number): number => T0 + m * MIN
  const ts = [...o.samples].sort((a, b) => a - b).map(at)
  return {
    expTs: ts,
    expPct: ts.map(() => o.pct ?? 1),
    expFlag: ts.map(() => 0),
    killTs: ts,
    killZone: ts.map(() => 0),
    killCredit: ts.map(() => 0),
    witnessTs: [],
    recentKills: [],
    lootTs: [],
    zoneStart: o.zones.map((z) => at(z[1])),
    zoneEnd: o.zones.map((z) => at(z[2])),
    zoneName: o.zones.map((z) => z[0]),
    offlineStart: (o.offline ?? []).map((x) => at(x[0])),
    offlineEnd: (o.offline ?? []).map((x) => at(x[1])),
    offlineCamped: (o.offline ?? []).map(() => 1),
    levelTs: [],
    levelValue: [],
    aaGainTs: [],
    aaGainAmount: [],
    coinTs: [],
    coinCopper: [],
    coinSold: [],
    lastTs: ts.at(-1) ?? 0,
    windowStart: 0,
    dropped: 0
  }
}

const every2 = (from: number, to: number): number[] => Array.from({ length: Math.floor((to - from) / 2) + 1 }, (_v, i) => from + 2 * i)
const ding = (m: number, level: number): LevelEvent => ({ ts: T0 + m * MIN, level })
const mote = (m: number, count: number): LootEvent => ({ ts: T0 + m * MIN, item: 'Mote of Major Potential', count })
/** Zone A, then B, then A again: two visits to A. */
const twoStays: [string, number, number][] = [
  ['A', -1, 40],
  ['B', 40, 50],
  ['A', 50, 120]
]
const samples = [...every2(2, 38), ...every2(42, 48), ...every2(52, 118)]

test('a visit is one stay in one zone: a zone line or a logout starts the next; the best stay wins', () => {
  const log = guideFromLog({ snap: snapOf({ samples, zones: twoStays }), dings: [ding(0, 20)], spends: [], loot: [mote(10, 3), mote(60, 10)], rate: 'base' })
  const farm = (log.data.visits?.farm ?? []).filter((r) => r[0] === 'A').map((r) => [r[7], Math.round(r[3] * 60), r[6]])
  assert.deepEqual(farm, [
    [T0 - MIN, 36, 3],
    [T0 + 50 * MIN, 66, 10]
  ])
  const pot = (rateMode: 'best' | 'all') => buildGuide(log.data, { view: 'potential', pick: 'S', by: 5, kept: true, rateMode }).best.get('20-25')
  assert.ok(Math.abs((pot('best')?.rate ?? 0) - 10 / 1.1) < 1e-9)
  assert.equal(pot('best')?.note?.start, T0 + 50 * MIN)
  assert.ok(Math.abs((pot('all')?.rate ?? 0) - 13 / 1.7) < 1e-9)
  // a logout inside one zone interval splits the stay too
  const camped = guideFromLog({
    snap: snapOf({ samples: [...every2(2, 38), ...every2(52, 118)], zones: [['A', -1, 120]], offline: [[40, 50]] }),
    dings: [ding(0, 20)],
    spends: [],
    loot: [],
    rate: 'base'
  })
  assert.deepEqual(
    camped.data.visits?.farm.map((r) => r[7]),
    [T0 - MIN, T0 + 50 * MIN]
  )
})

test("a ding's level is split over visits by the same stated percents: a zone's visits add up to its row", () => {
  const log = guideFromLog({ snap: snapOf({ samples, zones: twoStays }), dings: [ding(0, 20), ding(118, 21)], spends: [], loot: [], rate: 'raw' })
  const row = log.data.levels.find((r) => r[0] === 'A')
  const visits = (log.data.visits?.levels ?? []).filter((r) => r[0] === 'A')
  assert.equal(visits.length, 2)
  assert.ok(Math.abs(visits.reduce((a, r) => a + r[3], 0) - (row?.[3] ?? 0)) < 1e-9)
  assert.ok(Math.abs(visits.reduce((a, r) => a + r[4], 0) - (row?.[4] ?? 0)) < 1e-9)
  assert.ok(Math.abs((visits[0]?.[3] ?? 0) - 19 / 57) < 1e-9) // 19 of the ding's 57 stated lines
  const best = buildGuide(log.data, lv({ rateMode: 'best', minLevels: 0 })).cells.find((c) => c.zone === 'A' && c.col === '20-25')
  assert.ok(Math.abs((best?.rate ?? 0) - 19 / 57 / 0.6) < 1e-9) // the first stay: 0.556 lv/hr against 0.542
})

test('Since windows the log before any rate: active time, loot and dings before it are left out', () => {
  const snap = snapOf({ samples, zones: twoStays })
  const from = T0 + 50 * MIN
  const log = guideFromLog({ snap, dings: [ding(0, 20), ding(118, 21)], spends: [], loot: [mote(10, 3), mote(60, 10)], rate: 'base', window: { from, to: Infinity } })
  assert.equal(log.since, from)
  const gold = log.data.gold.filter((r) => r[0] === 'A')
  assert.equal(Math.round(gold.reduce((t, r) => t + r[3], 0) * 60), 66) // 64 min at 20, the gap ending on the ding at 21
  assert.deepEqual(log.data.motes, [['A', 20, 10, 'S']])
  assert.equal(log.data.levels.length, 0) // the ding's stretch began before the window
  assert.equal(Math.round(log.activeHours * 60), 66)
  assert.deepEqual([...new Set(log.data.visits?.farm.map((r) => r[7]))], [from])
})

test('Gold and Major Potential count a stay whole: a ding does not cut it into a seconds-long piece (owner, 2026-11-29: "there is no way i did 4 in 0 mins")', () => {
  const data: GuideData = {
    ...empty,
    gold: [['Z', 7, 'S', 1, 0, 0], ['Z', 8, 'S', 0.0005, 0, 0]],
    motes: [['Z', 7, 2, 'S'], ['Z', 8, 4, 'S']],
    visits: {
      levels: [],
      farm: [
        ['Z', 7, 'S', 1, 0, 0, 2, 100], // an hour at 7
        ['Z', 8, 'S', 0.0005, 0, 0, 4, 100] // the same stay, 2 seconds after the ding, a Reward Chest
      ]
    }
  }
  const t = buildGuide(data, { view: 'potential', pick: 'S', by: 1, kept: true, rateMode: 'best', minHours: 0, minDrops: 0 })
  const withVisit = t.cells.filter((c) => c.zone === 'Z' && c.note?.mode === 'best')
  assert.equal(withVisit.length, 1) // the stay sits in one column, the one it mostly was in
  assert.ok(Math.abs((withVisit[0]?.rate ?? 0) - 6 / 1.0005) < 1e-9) // 6 Major over the whole stay, not 4 in 0 min
})

test('A climb keeps its levels: only a piece under 5 minutes joins its neighbour, and Every visit reads the same pieces as Best (owner, 2026-11-29: "how is every visit showing better numbers than best?")', () => {
  const data: GuideData = {
    ...empty,
    gold: [['Z', 3, 'S', 1 / 3, 0, 0], ['Z', 4, 'S', 1 / 3, 0, 0], ['Z', 5, 'S', 0.01, 0, 0], ['Y', 3, 'S', 0.5, 0, 0]],
    motes: [['Z', 3, 10, 'S'], ['Z', 4, 12, 'S'], ['Z', 5, 4, 'S'], ['Y', 3, 6, 'S']],
    visits: {
      levels: [],
      farm: [
        ['Z', 3, 'S', 1 / 3, 0, 0, 10, 100], // 20 min at 3
        ['Z', 4, 'S', 1 / 3, 0, 0, 12, 100], // 20 min at 4, same stay
        ['Z', 5, 'S', 0.01, 0, 0, 4, 100], // seconds after the last ding: joins level 4
        ['Y', 3, 'S', 0.5, 0, 0, 6, 200]
      ]
    }
  }
  const at = (mode: 'best' | 'all', zone: string, col: string) =>
    buildGuide(data, { view: 'potential', pick: 'S', by: 1, kept: true, rateMode: mode, minHours: 0, minDrops: 3 }).cells.find((c) => c.zone === zone && c.col === col)
  const cols = buildGuide(data, { view: 'potential', pick: 'S', by: 1, kept: true, rateMode: 'best', minHours: 0, minDrops: 3 }).cells.filter((c) => c.zone === 'Z' && c.soloRate !== null)
  assert.equal(cols.length, 2) // levels 3 and 4 each keep their own 20 minutes
  const four = at('best', 'Z', cols[1]?.col ?? '')
  assert.ok(Math.abs((four?.soloRate ?? 0) - 16 / (1 / 3 + 0.01)) < 1e-9) // the Reward Chest seconds ride with level 4
  for (const c of buildGuide(data, { view: 'potential', pick: 'S', by: 1, kept: true, rateMode: 'all', minHours: 0, minDrops: 3 }).cells) {
    const b = at('best', c.zone, c.col)
    if (c.soloRate !== null) assert.ok((b?.soloRate ?? 0) >= c.soloRate - 1e-9, `${c.zone} ${c.col}`)
  }
})

test('Best never stars a cell with nothing looted in it', () => {
  const data: GuideData = {
    ...empty,
    gold: [['Z', 12, 'S', 0.5, 0, 0]],
    motes: [['Z', 12, 4, 'S']],
    visits: { levels: [], farm: [['Z', 12, 'S', 0.5, 0, 0, 0, 100]] }
  }
  const t = buildGuide(data, { view: 'potential', pick: 'S', by: 1, kept: true, rateMode: 'best', minHours: 0, minDrops: 3 })
  assert.equal(t.cells.filter((c) => c.soloRate !== null).length, 0)
})

// ---- Gold and Major Potential over active time (owner, 2026-12-06) ----------------------------------
// "If we are actively killing mobs, that should be the timeframe counted toward the motes timeframe.
// fix it. If we were in a zone, and we had 20 mins active time tracked on the exp tab, that same 20
// mins should apply towards the other gold and potentials tabs, not 4 hours."

test('owner, 2026-12-06: 20 active minutes inside a 4-hour stay: coin and motes divide by the 20 minutes', () => {
  const snap = { ...snapOf({ samples: every2(0, 20), zones: [['A', -1, 240]] }), coinTs: [T0 + 5 * MIN, T0 + 15 * MIN], coinCopper: [50_000, 50_000], coinSold: ['', ''] }
  snap.lastTs = T0 + 240 * MIN
  const log = guideFromLog({ snap, dings: [ding(0, 20)], spends: [], loot: [mote(10, 4)], rate: 'base' })
  const farm = log.data.visits?.farm ?? []
  assert.equal(farm.length, 1)
  assert.equal(Math.round((farm[0]?.[3] ?? 0) * 60), 20) // the visit's hours are the XP view's active time, not the stay
  assert.equal(Math.round(log.activeHours * 60), 20)
  for (const rateMode of ['best', 'typical', 'all'] as const) {
    const o = { pick: 'S' as const, by: 5 as const, kept: true, rateMode, minHours: 0, minDrops: 0 }
    const gold = buildGuide(log.data, { ...o, view: 'gold' }).best.get('20-25')
    const pot = buildGuide(log.data, { ...o, view: 'potential' }).best.get('20-25')
    assert.ok(Math.abs((gold?.rate ?? 0) - 100 / (20 / 60)) < 1e-6, `gold ${rateMode}: ${String(gold?.rate)}`) // 100 pp in 20 min = 300 pp/hr
    assert.ok(Math.abs((pot?.rate ?? 0) - 4 / (20 / 60)) < 1e-6, `potential ${rateMode}: ${String(pot?.rate)}`) // 4 motes in 20 min = 12/hr, not 1/hr
  }
})

test('owner, 2026-12-06: Typical Gold and Potential count a visit of active play that looted nothing as 0, not left out', () => {
  const data: GuideData = {
    ...empty,
    gold: [['Z', 46, 'S', 5, 300, 0]],
    motes: [['Z', 46, 6, 'S']],
    visits: {
      levels: [],
      farm: [
        ['Z', 46, 'S', 2.5, 0, 0, 0, 1], // 2.5 h of killing, nothing
        ['Z', 46, 'S', 2, 0, 0, 0, 2], // 2 h, nothing
        ['Z', 46, 'S', 0.5, 300, 0, 6, 3] // 0.5 h: 6 motes, 300 pp
      ]
    }
  }
  const o = { pick: 'S' as const, by: 5 as const, kept: true, minHours: 0, minDrops: 0 }
  const pot = buildGuide(data, { ...o, view: 'potential', rateMode: 'typical' }).best.get('45-50')
  assert.ok(Math.abs((pot?.rate ?? 0) - 6 / 5) < 1e-9, String(pot?.rate)) // 1.2 an hour, was 12
  assert.deepEqual([pot?.note?.used, pot?.note?.of], [3, 3])
  const gold = buildGuide(data, { ...o, view: 'gold', rateMode: 'typical' }).best.get('45-50')
  assert.ok(Math.abs((gold?.rate ?? 0) - 300 / 5) < 1e-9, String(gold?.rate)) // 60 pp/hr, was 600
  // Best is still the fastest single visit
  assert.equal(buildGuide(data, { ...o, view: 'potential', rateMode: 'best' }).best.get('45-50')?.rate, 12)
})

test('owner, 2026-12-06: Typical Potential keeps a visit under the "Potential looted" pick; the pick holds for the cell', () => {
  const data: GuideData = {
    ...empty,
    gold: [['Z', 46, 'S', 2, 0, 0]],
    motes: [['Z', 46, 6, 'S']],
    visits: { levels: [], farm: [['Z', 46, 'S', 1, 0, 0, 1, 1], ['Z', 46, 'S', 1, 0, 0, 5, 2]] }
  }
  const o = { view: 'potential' as const, pick: 'S' as const, by: 5 as const, kept: true, minHours: 0 }
  assert.equal(buildGuide(data, { ...o, rateMode: 'typical', minDrops: 3 }).best.get('45-50')?.rate, 3) // 6 over 2 h, was 5 (the 1-mote hour left out)
  assert.equal(buildGuide(data, { ...o, rateMode: 'best', minDrops: 3 }).best.get('45-50')?.rate, 5) // Best's single visit still needs the pick
  assert.equal(buildGuide(data, { ...o, rateMode: 'typical', minDrops: 7 }).best.get('45-50'), undefined) // the cell's 6 are under 7
})

test('a fence of no width drops nothing: 26 of 30 Lake Nerius visits looted no Major Potential (2026-12-06)', () => {
  assert.deepEqual(iqrKeep([0, 0, 0, 0, 0, 0, 6, 0]), [true, true, true, true, true, true, true, true])
  assert.deepEqual(iqrKeep([2, 2, 2, 2]), [true, true, true, true])
  assert.deepEqual(iqrKeep([2, 2.2, 2.4, 2.1, 9]), [true, true, true, true, false]) // spread: the fence still works
})
