// Where to level's expansion chips (owner, 2026-12-09): "switch the Current Era toggle to two
// separate toggles, Classic and Kunark. If only one is toggled on, it will show zones only from that
// set. If both are toggled on, it will show zones from both sets. More toggle buttons can be added
// when new expansions are released." Since 2026-12-12 the toggles are the shared Era chip
// (`shared/eraView.ts`), which on this list may untick the base game, and the old stored choice is read.

import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { rankZones } from '../src/shared/zoneAdvice'
import { eraChoices, eraView, parseEraOff, toggleEraOff } from '../src/shared/eraView'
import { zoneLevelBand, type ZoneLevelBand } from '../src/shared/zoneLevels'
import { setExpansionPrefs } from '../src/shared/eraScope'
import type { ExpansionId } from '../src/shared/expansions'

after(() => setExpansionPrefs({ ticked: [], decided: [] }))

function band(low: number, high: number): ZoneLevelBand {
  const levels: number[] = []
  for (let l = low; l <= high; l++) for (let i = 0; i < 10; i++) levels.push(l)
  const made = zoneLevelBand(levels)
  assert.ok(made)
  return made
}

// Real zone-table spellings, invented bands: Old Sebilis is Kunark, The Hole classic, Lake Nerius
// classic side content (Nektropos, no era of its own), New Sebilis Expedition states no era.
const BANDS = new Map([
  ['Old Sebilis', band(40, 50)],
  ['The Hole', band(40, 50)],
  ['Lake Nerius', band(40, 50)],
  ['New Sebilis Expedition', band(40, 50)]
])
const zonesFor = (off: readonly ExpansionId[]): string[] =>
  rankZones(BANDS, 44, { goal: 'motes', eraOnly: eraView(false, off) })
    .map((r) => r.zone)
    .sort()

test('every box ticked: zones of each; one left: that one only; a zone with no stated era under every choice', () => {
  setExpansionPrefs({ ticked: [], decided: [] })
  assert.deepEqual(zonesFor([]), ['Lake Nerius', 'New Sebilis Expedition', 'Old Sebilis', 'The Hole'])
  assert.deepEqual(zonesFor(['classic', 'nektropos']), ['New Sebilis Expedition', 'Old Sebilis'], 'Kunark only')
  assert.deepEqual(zonesFor(['kunark']), ['Lake Nerius', 'New Sebilis Expedition', 'The Hole'], 'Classic and its side content')
})

test('the list is never emptied: the last box stays ticked, and nothing left ticked reads as all ticked', () => {
  const kunarkOnly = eraView(false, ['classic', 'nektropos'])
  assert.equal(eraChoices(kunarkOnly, true).find((c) => c.x.id === 'kunark')?.fixed, 'last')
  assert.equal(eraView(false, ['classic', 'nektropos', 'kunark']), eraView(false))
  setExpansionPrefs({ excluded: ['kunark'] })
  assert.equal(eraView(false, ['classic', 'nektropos']).off.size, 0, 'Kunark turned off everywhere since')
  setExpansionPrefs({ ticked: [], decided: [] })
})

test('the choice stored by the old chips is read: the eras taken off, side content with Classic', () => {
  assert.deepEqual(parseEraOff('["kunark"]', true), ['kunark'])
  assert.deepEqual(parseEraOff('["classic"]', true), ['classic', 'nektropos'])
  assert.deepEqual(parseEraOff('[]', true), [])
  assert.equal(toggleEraOff(parseEraOff('["kunark"]', true), 'kunark', true), null, 'every box ticked is the absent key')
})
