import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guideJourneyHours, guideJourneyTotals, guideJourneyTime, guideJourneyTimeColumn, journeyBands, toggleGuideColumn, guideColumnAfterClick } from '../src/shared/guideJourneyTime.ts'
import { atCapColumn, buildGuide, pickColumn, guideLevelCap, type GuideData } from '../src/shared/levelingGuide.ts'

const data: GuideData = {
  levels: [], motes: [], dc: [],
  gold: [
    ['Zone B', 2, 'S', 0.5, 0, 0],
    ['Zone A', 9, 'S', 1, 0, 0],
    ['Zone A', 9, 'G', 2, 0, 0],
    ['Zone B', 5, 'G', 0.25, 0, 0],
    ['Zone A', 10, 'S', 4, 0, 0]
  ]
}

test('all mode sums solo and group active time by zone, even without completed levels or loot', () => {
  assert.deepEqual(guideJourneyTime(journeyBands(data, 10), '1-10', 'A'), {
    hours: 3.75,
    rows: [
      { zone: 'Zone A', hours: 3, soloHours: 1, groupHours: 2 },
      { zone: 'Zone B', hours: 0.75, soloHours: 0.5, groupHours: 0.25 }
    ]
  })
})

test('solo and group select their own durations while preserving each zone split', () => {
  const solo = guideJourneyTime(journeyBands(data, 10), '1-10', 'S')
  const group = guideJourneyTime(journeyBands(data, 10), '1-10', 'G')
  assert.equal(solo.hours, 1.5)
  assert.equal(group.hours, 2.25)
  assert.deepEqual(solo.rows.map((row) => row.hours), [1, 0.5])
  assert.deepEqual(group.rows.map((row) => row.hours), [2, 0.25])
  assert.equal(solo.hours + group.hours, guideJourneyTime(journeyBands(data, 10), '1-10', 'A').hours)
})

test('level ten belongs to the next segment, not the segment ending at ten', () => {
  assert.equal(guideJourneyTime(journeyBands(data, 10), '10-20', 'A').hours, 4)
  assert.equal(guideJourneyTime(journeyBands(data, 10), '1-10', 'A').hours, 3.75)
})

test('at-cap farming remains a distinct selected column', () => {
  const cap: GuideData = { levels: [], motes: [], dc: [], gold: [['Cap zone', guideLevelCap(), 'G', 1.5, 0, 0]] }
  assert.equal(guideJourneyTime(journeyBands(cap, 10), atCapColumn(), 'A').hours, 1.5)
  assert.equal(guideJourneyTime(journeyBands(cap, 10), atCapColumn(), 'S').hours, 0)
})

test('zero time and unmatched segments produce empty results', () => {
  const empty = { hours: 0, rows: [] }
  assert.deepEqual(guideJourneyTime(journeyBands(data, 10), '20-30', 'A'), empty)
  assert.deepEqual(guideJourneyTime(journeyBands({ ...data, gold: [] }, 10), '1-10', 'A'), empty)
  assert.deepEqual(guideJourneyTime(journeyBands({ ...data, gold: [['Zone A', 2, 'S', 0, 0, 0]] }, 10), '1-10', 'A'), empty)
  assert.deepEqual(guideJourneyTime(journeyBands({ ...data, gold: [['Zone A', 2, 'S', 1, 0, 0]] }, 10), '1-10', 'G'), empty)
})


test('new runs select the first supplied column with active time before any completed ding', () => {
  const ongoing: GuideData = { levels: [], motes: [], dc: [], gold: [['Zone', 35, 'S', 0.25, 0, 0]] }
  assert.equal(guideJourneyTimeColumn(journeyBands(ongoing, 10), ['1-10', '10-20', '20-30', '30-40'], null), '30-40')
  assert.equal(guideJourneyTimeColumn(journeyBands(data, 10), ['10-20', '1-10'], null), '10-20')
})

test('valid stored columns win and invalid selections fall back to active time', () => {
  const columns = ['1-10', '10-20', '20-30']
  assert.equal(guideJourneyTimeColumn(journeyBands(data, 10), columns, '20-30'), '20-30')
  assert.equal(guideJourneyTimeColumn(journeyBands(data, 10), columns, 'invalid'), '1-10')
})

test('column defaults obey supplied columns and ignore zero time', () => {
  const cap: GuideData = { levels: [], motes: [], dc: [], gold: [
    ['Cap zone', guideLevelCap(), 'G', 1.5, 0, 0], ['Zero zone', 15, 'S', 0, 0, 0]
  ] }
  assert.equal(guideJourneyTimeColumn(journeyBands(cap, 10), ['1-10', '10-20'], null), '1-10')
  assert.equal(guideJourneyTimeColumn(journeyBands(cap, 10), ['1-10', atCapColumn()], null), atCapColumn())
  assert.equal(guideJourneyTimeColumn(journeyBands(data, 10), [], null), null)
  assert.equal(guideJourneyTimeColumn(journeyBands({ ...data, gold: [] }, 10), ['20-30', '1-10'], null), '20-30')
})


test('heatmap hours include unranked zones and preserve every band and mode', () => {
  const all = guideJourneyHours(journeyBands(data, 10), 'A')
  assert.equal(all.get('Zone A')?.get('1-10'), 3)
  assert.equal(all.get('Zone A')?.get('10-20'), 4)
  assert.equal(all.get('Zone B')?.get('1-10'), 0.75)
  assert.equal(guideJourneyHours(journeyBands(data, 10), 'S').get('Zone A')?.get('1-10'), 1)
  assert.equal(guideJourneyHours(journeyBands(data, 10), 'G').get('Zone A')?.get('1-10'), 2)
  assert.equal(guideJourneyHours(journeyBands(data, 10), 'G').get('Zone A')?.has('10-20'), false)
})


test('clicking the selected band deselects in both guides, and a later click selects it again', () => {
  const table = buildGuide(data, { view: 'levels', pick: 'A', by: 10, kept: false })
  const initial = guideJourneyTimeColumn(journeyBands(data, 10), table.columns, null)
  assert.equal(initial, '1-10')
  const cleared = toggleGuideColumn(initial, '1-10')
  assert.equal(pickColumn(table, cleared), null)
  assert.equal(guideJourneyTimeColumn(journeyBands(data, 10), table.columns, cleared), null)
  const selected = toggleGuideColumn(null, '1-10')
  assert.equal(pickColumn(table, selected), '1-10')
  assert.equal(guideJourneyTimeColumn(journeyBands(data, 10), table.columns, selected), '1-10')
  assert.equal(toggleGuideColumn('1-10', '10-20'), '10-20')
})

test('a range head toggles its range; a cell picks its range and never closes it', () => {
  const table = buildGuide(data, { view: 'levels', pick: 'A', by: 10, kept: false })
  // the head: the open range closes, a closed or other range opens
  assert.equal(guideColumnAfterClick('1-10', '1-10', 'head'), '')
  assert.equal(guideColumnAfterClick('', '1-10', 'head'), '1-10')
  assert.equal(guideColumnAfterClick('1-10', '10-20', 'head'), '10-20')
  // the cell: the open range stays open, a closed range opens, another range moves the pick
  const kept = guideColumnAfterClick('1-10', '1-10', 'cell')
  assert.equal(kept, '1-10')
  assert.equal(pickColumn(table, kept), '1-10')
  assert.equal(guideJourneyTimeColumn(journeyBands(data, 10), table.columns, kept), '1-10')
  assert.equal(guideColumnAfterClick('', '1-10', 'cell'), '1-10')
  assert.equal(guideColumnAfterClick(null, '1-10', 'cell'), '1-10')
  assert.equal(guideColumnAfterClick('1-10', '10-20', 'cell'), '10-20')
})

test('band totals sum all included zones using the selected mode and raw durations', () => {
  assert.deepEqual([...guideJourneyTotals(guideJourneyHours(journeyBands(data, 10), 'A'))], [['1-10', 3.75], ['10-20', 4]])
  assert.equal(guideJourneyTotals(guideJourneyHours(journeyBands(data, 10), 'S')).get('1-10'), 1.5)
  assert.equal(guideJourneyTotals(guideJourneyHours(journeyBands(data, 10), 'G')).get('1-10'), 2.25)
  const filtered = { ...data, gold: data.gold.filter((row) => row[0] === 'Zone B') }
  assert.equal(guideJourneyTotals(guideJourneyHours(journeyBands(filtered, 10), 'A')).get('1-10'), 0.75)
  assert.equal(guideJourneyTotals(guideJourneyHours(journeyBands({ ...data, gold: [] }, 10), 'A')).size, 0)
})
