// NOTHING IS HIDDEN WITHOUT A WAY BACK (owner, 2026-12-15) on the Maps tab's era-limited lists: the Zone picker and the
// Voidlings table say how many rows the Era chip's unticked releases keep off ("N hidden: unticked releases"), and
// ticking every release (the line's Show) lists them. The picker's count leaves the client-files rule ("Show all maps")
// its own count.

import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { eraView, listedHere, zoneHiddenHere } from '../src/shared/eraView'
import { setExpansionPrefs } from '../src/shared/eraScope'
import { eraHiddenZoneCount, zoneLabel } from '../src/renderer/src/features/maps/zoneOptions'

afterEach(() => {
  setExpansionPrefs({ ticked: [], decided: [] })
})

const NO_KUNARK = eraView(true, ['kunark'])
const ALL = eraView(true)
// Najena (classic), Old Sebilis and Karnor's Castle (Kunark), and a stem the client has no zone file for.
const ZONES = ['najena', 'sebilis', 'karnor', 'oldzone']
const offeredBy = (view: typeof ALL): string[] => ZONES.filter((z) => !zoneHiddenHere(zoneLabel(z), view))

test('zone picker: the Kunark zones are counted; ticked, they are offered and nothing is counted', () => {
  assert.deepEqual(offeredBy(NO_KUNARK), ['najena', 'oldzone'], 'the probe stems name their zones')
  const every = (): boolean => true
  assert.equal(eraHiddenZoneCount(ZONES, offeredBy(NO_KUNARK), every), 2)
  assert.equal(eraHiddenZoneCount(ZONES, offeredBy(ALL), every), 0)
  assert.deepEqual(offeredBy(ALL), ZONES)
})

test('zone picker: a zone the client-files rule hides too is that rule\'s count, not this one', () => {
  const noKarnorFile = (z: string): boolean => z !== 'karnor'
  assert.equal(eraHiddenZoneCount(ZONES, offeredBy(NO_KUNARK), noKarnorFile), 1)
})

test('voidlings: the table\'s count is the spots of the unticked release; ticked, every spot is listed', () => {
  const spots = [{ zone: 'Najena' }, { zone: 'Old Sebilis' }, { zone: "Karnor's Castle" }]
  assert.equal(spots.length - listedHere(spots, NO_KUNARK).length, 2)
  assert.equal(listedHere(spots, ALL).length, spots.length)
})
