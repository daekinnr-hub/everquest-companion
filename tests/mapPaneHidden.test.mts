// NOTHING IS HIDDEN WITHOUT A WAY BACK (owner, 2026-12-15) on the Maps mob list: the "a"/"an" commons ("Hide unnamed",
// on by default), what is not out yet (the Era chip's not out yet row) and the Era chip's unticked releases each say
// how many they keep off ("N hidden: <reason>"), counted alone on the rows the list's other filters would show, and
// switching the rule off lists them.

import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import type { MobEntry } from '../src/shared/types'
import { eraView } from '../src/shared/eraView'
import { setExpansionPrefs } from '../src/shared/eraScope'
import { zoneExpansion } from '../src/shared/planner/era'
import { mobRows, paneHiddenRows, paneMobRows } from '../src/renderer/src/features/maps/mobPins'
import { paneHiddenCounts } from '../src/renderer/src/features/maps/paneHidden'

afterEach(() => {
  setExpansionPrefs({ ticked: [], decided: [] })
})

const ZONE = 'Najena'
const CATALOG: MobEntry[] = [
  { page: 'Rathyl', name: 'Rathyl', level: '20', zones: [ZONE], loc: [{ ns: 1, ew: 1 }] },
  { page: 'a skeleton (Najena)', name: 'a skeleton', level: '15', zones: [ZONE], loc: [{ ns: 2, ew: 2 }] },
  { page: 'an ogre guard', name: 'an ogre guard', level: '18', zones: [ZONE] },
  { page: 'Revamp One', outOfEra: true, name: 'Revamp One', level: '22', zones: [ZONE] },
  { page: 'a revamp rat', outOfEra: true, name: 'a revamp rat', level: '5', zones: [ZONE] }
]
const ids = (rows: { id: string }[]): string[] => rows.map((r) => r.id).sort()
const same = <T,>(rows: T[]): T[] => rows

test('unnamed: counted, and Hide unnamed off lists them (and pins them)', () => {
  const gate = { era: eraView(false) }
  assert.deepEqual(ids(mobRows(ZONE, CATALOG, undefined, gate.era)), ['Rathyl'])
  const hidden = paneHiddenRows(ZONE, CATALOG, gate)
  assert.deepEqual(ids(hidden.commons), ['a skeleton (Najena)', 'an ogre guard'])
  assert.deepEqual(paneHiddenCounts(hidden, same, ''), { unnamed: 2, notOut: 1, releases: 0 }, 'the not-out-yet common is the article rule\'s and an era rule\'s: in neither')
  const off = { ...gate, commons: true }
  const listed = paneMobRows(ZONE, CATALOG, off)
  assert.deepEqual(ids(listed), ['Rathyl', 'a skeleton (Najena)', 'an ogre guard'])
  assert.equal(listed.find((r) => r.id === 'a skeleton (Najena)')?.pins.length, 1, 'its stated spot pins')
  assert.deepEqual(paneHiddenCounts(paneHiddenRows(ZONE, CATALOG, off), same, ''), { unnamed: 0, notOut: 2, releases: 0 })
})

test('unnamed: a common that drops a wished item is listed, so not counted', () => {
  const catalog: MobEntry[] = [{ page: 'a bandit', name: 'a bandit', level: '9', zones: [ZONE], drops: ['Rusty Dagger'] }]
  assert.equal(paneHiddenRows(ZONE, catalog, { era: true }).commons.length, 1)
  assert.equal(paneHiddenRows(ZONE, catalog, { era: true, wished: new Set(['rusty dagger']) }).commons.length, 0)
})

test('not out yet: counted, and the switch off lists them', () => {
  const hidden = paneHiddenRows(ZONE, CATALOG, { era: eraView(false) })
  assert.deepEqual(ids(hidden.notOut), ['Revamp One'])
  assert.deepEqual(ids(paneMobRows(ZONE, CATALOG, { era: eraView(true) })), ['Rathyl', 'Revamp One'])
  assert.equal(paneHiddenRows(ZONE, CATALOG, { era: eraView(true) }).notOut.length, 0)
})

test('the list\'s other filters narrow the counts first: a search miss is not counted', () => {
  const hidden = paneHiddenRows(ZONE, CATALOG, { era: eraView(false) })
  assert.deepEqual(paneHiddenCounts(hidden, same, 'skeleton'), { unnamed: 1, notOut: 0, releases: 0 })
  assert.deepEqual(paneHiddenCounts(hidden, () => [], ''), { unnamed: 0, notOut: 0, releases: 0 }, 'a view that shows none of them')
})

test('unticked releases: a revamp of another release in this zone is counted, ticked it is listed', () => {
  assert.equal(zoneExpansion(ZONE), 'classic', 'the probe zone is classic')
  const catalog: MobEntry[] = [
    { page: 'Rathyl', name: 'Rathyl', level: '20', zones: [ZONE] },
    { page: 'Kunark Revamp', outOfEra: true, eraTag: 'Kunark', name: 'Kunark Revamp', level: '50', zones: [ZONE] }
  ]
  const unticked = eraView(true, ['kunark'])
  const hidden = paneHiddenRows(ZONE, catalog, { era: unticked })
  assert.deepEqual(ids(hidden.releases), ['Kunark Revamp'])
  assert.deepEqual(ids(paneMobRows(ZONE, catalog, { era: eraView(true) })), ['Kunark Revamp', 'Rathyl'])
  assert.equal(paneHiddenRows(ZONE, catalog, { era: eraView(true) }).releases.length, 0)
})
