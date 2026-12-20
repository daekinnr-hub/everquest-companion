// NOTHING IS HIDDEN WITHOUT A WAY BACK (owner, 2026-12-15) on the Mobs tab: the zone roster's "not out yet" rule has
// a switch (useRosterEra, the Era chip's "Also show what is not out yet" row) and a count, "N hidden: not out yet";
// the search counts the matches an unticked release keeps off it, "N hidden: unticked releases".

import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import type { MobEntry } from '../src/shared/types'
import { rosterInZone, rosterNotOutYet, rosterUnticked } from '../src/renderer/src/features/mobs/mobZone'
import { MOB_CATALOG, searchLeftOut, searchMobs } from '../src/renderer/src/features/mobs/mobSearch'
import { zoneExpansion } from '../src/shared/planner/era'
import { mobHidden, eraView } from '../src/shared/eraView'
import { setExpansionPrefs } from '../src/shared/eraScope'

afterEach(() => {
  setExpansionPrefs({ ticked: [], decided: [] })
})

const CATALOG: MobEntry[] = [
  { page: 'r1', outOfEra: true, name: 'a revamp fiend', level: '55', zones: ['Plane of Fear'] },
  { page: 'r2', outOfEra: true, name: 'a revamp ghoul', level: '56', zones: ['Plane of Fear'] },
  { page: 'r3', name: 'a fright', level: '50', zones: ['Plane of Fear'] },
  { page: 'r4', name: 'a froglok', level: '30', zones: ['Innothule Swamp'] }
]

test('roster: the count is the mobs left out only as not out yet, and the switch off lists them', () => {
  const on = eraView(false)
  const off = eraView(true)
  assert.deepEqual(rosterInZone('Plane of Fear', CATALOG, on).map((m) => m.page), ['r3'])
  assert.equal(rosterNotOutYet('Plane of Fear', CATALOG, on), 2)
  // Switched off: both are back on the roster, and nothing is counted.
  assert.deepEqual(rosterInZone('Plane of Fear', CATALOG, off).map((m) => m.page), ['r3', 'r1', 'r2'])
  assert.equal(rosterNotOutYet('Plane of Fear', CATALOG, off), 0)
  assert.equal(rosterNotOutYet('Innothule Swamp', CATALOG, on), 0, 'a zone with nothing hidden says nothing')
})

test('roster: a not-out-yet mob of an unticked release is the Era menu\'s, not counted here', () => {
  const kunarkZone = 'Old Sebilis'
  assert.equal(zoneExpansion(kunarkZone), 'kunark', 'the probe zone left Kunark')
  const catalog: MobEntry[] = [{ page: 'k1', outOfEra: true, name: 'a sebilite revamp', level: '55', zones: [kunarkZone] }]
  assert.equal(rosterNotOutYet(kunarkZone, catalog, eraView(false)), 1)
  assert.equal(rosterNotOutYet(kunarkZone, catalog, eraView(false, ['kunark'])), 0, 'the unticked release hides it either way')
})

test('search: the count is every match an unticked release keeps off, and ticking it lists them', () => {
  const kunark = MOB_CATALOG.find((m) => (m.zones ?? []).some((z) => zoneExpansion(z) === 'kunark') && mobHidden(m, eraView(true, ['kunark'])))
  assert.ok(kunark, 'a Kunark mob in the catalog')
  const query = kunark.name
  const unticked = eraView(true, ['kunark'])
  const all = eraView(true)
  const left = searchLeftOut(query, unticked)
  assert.ok(left >= 1, 'the Kunark mob is counted')
  assert.equal(searchMobs(query, 0).length - searchMobs(query, 0, (m) => !mobHidden(m, unticked)).length, left, 'the count is exactly what the menu keeps off')
  assert.equal(searchLeftOut(query, all), 0, 'every release ticked: nothing hidden')
  assert.ok(searchMobs(query, 0, (m) => !mobHidden(m, all)).some((h) => h.entry.page === kunark.page), 'ticked, it is listed')
})

test('roster: the mobs of an unticked release are counted too, and ticking every release lists them (review 2026-12-16)', () => {
  // Lake Rathetear is a classic zone that also lists mobs the catalog places in Kunark.
  const zone = 'Lake Rathetear'
  const all = rosterInZone(zone, MOB_CATALOG, eraView(false))
  const unticked = eraView(false, ['kunark'])
  const shown = rosterInZone(zone, MOB_CATALOG, unticked)
  const count = rosterUnticked(zone, MOB_CATALOG, unticked)
  assert.ok(shown.length < all.length, 'unticking Kunark takes mobs off this roster')
  assert.equal(count, all.length - shown.length, `the line counts every mob the menu took off (${String(shown.length)} of ${String(all.length)})`)
  assert.equal(rosterUnticked(zone, MOB_CATALOG, eraView(false)), 0, 'every release ticked: nothing to count')
  // With "not out yet" also on, the two counts together are every mob the roster leaves out.
  const both = eraView(false, ['kunark'])
  const every = rosterInZone(zone, MOB_CATALOG, eraView(true)).length
  assert.equal(rosterInZone(zone, MOB_CATALOG, both).length + rosterNotOutYet(zone, MOB_CATALOG, both) + rosterUnticked(zone, MOB_CATALOG, both), every)
})
