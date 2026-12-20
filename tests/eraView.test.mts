// ONE TAB'S ERA CHOICE (owner, 2026-12-12: "all tabs that show gear or mobs need an expandable chip for
// era, so i can limit it"): which releases a row belongs to, and whether the tab leaves it out. The last
// test holds the tab's untick to the app-wide one over the whole item corpus.

import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import itemsJson from '../src/main/data/items.json'
import type { ItemDbFile } from '../src/main/itemsDb'
import { buildGearIndex } from '../src/main/planner/gearIndex'
import { eraHides, eraUnconfirmed, leftOutHere, subjectExpansions } from '../src/renderer/src/features/planner/plannerData'
import { searchMobsAcrossZones } from '../src/renderer/src/features/maps/crossZone'
import { mobRows } from '../src/renderer/src/features/maps/mobPins'
import { zoneBandOf, zoneBands } from '../src/renderer/src/features/maps/zoneBands'
import { filterGuideData } from '../src/shared/levelingGuideZones'
import { nearestPorts } from '../src/shared/zoneTravel'
import { splitDropsByEra } from '../src/renderer/src/features/mobs/dropEra'
import { MOB_CATALOG, searchMobs } from '../src/renderer/src/features/mobs/mobSearch'
import { rosterInZone } from '../src/renderer/src/features/mobs/mobZone'
import { groupNeeds } from '../src/renderer/src/features/planner/plannerFarm'
import { expansionCounts, setExpansionPrefs } from '../src/shared/eraScope'
import { UNKNOWN_ERA, eraChoices, eraLimits, eraNames, eraSentence, eraView, hiddenHere, mobExpansions, mobHidden, newestMovable, parseEraOff, questExpansions, toggleEraOff, zoneHiddenHere } from '../src/shared/eraView'
import { itemExpansions } from '../src/shared/itemEra'
import { setMet } from '../src/shared/metInLog'
import type { GearRow } from '../src/shared/planner/gear'

const NO_KUNARK = eraView(false, ['kunark'])

afterEach(() => {
  setExpansionPrefs({ ticked: [], decided: [] })
  setMet('zones', [])
  setMet('items', [])
})

test('a view is one object per choice, and an unticked release out of play is not in it', () => {
  assert.equal(eraView(false, ['kunark']), NO_KUNARK)
  assert.notEqual(eraView(true, ['kunark']), NO_KUNARK)
  setExpansionPrefs({ ticked: [], decided: ['kunark'] })
  assert.equal(expansionCounts('kunark'), false)
  assert.equal(eraView(false, ['kunark']).off.size, 0, 'Preferences already leaves it out')
})

test('the stored choice: unknown words dropped, the base game only where the tab allows it, a tick clears it', () => {
  assert.deepEqual(parseEraOff('kunark,mars'), ['kunark'])
  assert.deepEqual(parseEraOff('classic,kunark'), ['kunark'])
  assert.deepEqual(parseEraOff('classic', true), ['classic'])
  assert.equal(toggleEraOff([], 'kunark', false), 'kunark')
  assert.equal(toggleEraOff(['kunark'], 'nektropos', false), 'nektropos,kunark')
  assert.equal(toggleEraOff(['kunark'], 'kunark', true), null)
})

test('the menu: every opened release, the base game fixed, an app-wide untick listed and fixed, Velious only once ticked', () => {
  const rows = (view = eraView(false), base = false): string[] => eraChoices(view, base).map((c) => `${c.x.id}:${String(c.ticked)}:${c.fixed ?? ''}`)
  assert.deepEqual(rows(), ['classic:true:always', 'nektropos:true:', 'kunark:true:'])
  assert.deepEqual(rows(NO_KUNARK, true), ['classic:true:', 'nektropos:true:', 'kunark:false:'])
  assert.deepEqual(rows(eraView(false, ['classic', 'nektropos']), true), ['classic:false:', 'nektropos:false:', 'kunark:true:last'])
  setExpansionPrefs({ ticked: ['velious'], decided: ['kunark'] })
  assert.deepEqual(rows(), ['classic:true:always', 'nektropos:true:', 'kunark:false:everywhere', 'velious:false:everywhere'])
})

test('the closed chip: limits only when a release that opened is left out', () => {
  assert.equal(eraLimits(eraView(false)), false)
  assert.equal(eraLimits(NO_KUNARK), true)
  assert.equal(eraNames(NO_KUNARK), 'Classic, Nektropos')
  assert.equal(eraSentence(eraView(false)), 'Classic, Nektropos Castle and Rulers of Kunark')
  assert.equal(newestMovable(eraChoices(NO_KUNARK))?.x.chipLabel, 'Kunark')
  setExpansionPrefs({ ticked: [], decided: ['kunark'] })
  assert.equal(eraLimits(eraView(false)), true, 'off everywhere is off here')
})

test('hidden here: every release unticked or out of play; unknown stays', () => {
  assert.equal(hiddenHere([], NO_KUNARK), false)
  assert.equal(hiddenHere(['kunark'], NO_KUNARK), true)
  assert.equal(hiddenHere(['classic', 'kunark'], NO_KUNARK), false)
  assert.equal(hiddenHere(['kunark', 'velious'], NO_KUNARK), true, 'Velious is not out yet')
  assert.equal(hiddenHere(['kunark', 'velious'], eraView(true, ['kunark'])), false, 'unless the tab lists what is not out')
  assert.equal(hiddenHere(['velious'], NO_KUNARK), false, "the Current era verdict's to hide")
})

test('a zone or a mob of the release goes, though the log has been there', () => {
  setMet('zones', ['Old Sebilis', 'Lower Guk'])
  assert.equal(zoneHiddenHere('Old Sebilis', NO_KUNARK), true)
  assert.equal(zoneHiddenHere('Lower Guk', NO_KUNARK), false)
  assert.equal(zoneHiddenHere('New Sebilis Expedition', NO_KUNARK), false, 'the table states no era')
  assert.equal(zoneHiddenHere('Nektropos Castle', eraView(false, ['nektropos'])), true)
  assert.deepEqual(mobExpansions({ name: 'a bat', zones: ['Lower Guk', 'Old Sebilis'] }), ['classic', 'kunark'])
  assert.deepEqual(mobExpansions({ name: 'a scarab', zones: ['Lower Guk'], outOfEra: true, eraTag: 'Kunark' }), ['kunark'])
  assert.equal(mobHidden({ name: 'a myconid', zones: ['Old Sebilis'] }, NO_KUNARK), true)
  assert.equal(mobHidden({ name: 'a myconid', zones: ['Old Sebilis'] }, true), false)
  assert.equal(mobHidden({ name: 'a giant', zones: ['Kael Drakkel'], outOfEra: true, eraTag: 'Velious' }, true), true)
  assert.equal(mobHidden({ name: 'a giant', zones: ['Kael Drakkel'], outOfEra: true, eraTag: 'Velious' }, false), false)
})

test('a quest: a later banner first, then its start zone', () => {
  assert.deepEqual(questExpansions({ eraTag: 'Epics', startZone: 'Rivervale' }), ['kunark'])
  assert.deepEqual(questExpansions({ eraTag: 'Classic', startZone: 'Lake Nerius' }), ['nektropos'])
  assert.deepEqual(questExpansions({ startZone: 'East Cabilis' }), ['kunark'])
  assert.deepEqual(questExpansions({}), [])
})

test('an item: the banner, the drop zones with side content, then layer 3', () => {
  const at = (...zones: string[]): { zones: string[] }[] => [{ zones }]
  assert.deepEqual(itemExpansions('Kunark', at('Lower Guk')), ['kunark'])
  assert.deepEqual(itemExpansions('Classic', at('Nektropos Castle')), ['nektropos'])
  assert.deepEqual(itemExpansions('Classic', at('Nektropos Castle', 'Lower Guk')), ['classic', 'nektropos'])
  assert.deepEqual(itemExpansions(undefined, at('Old Sebilis')), ['kunark'])
  assert.deepEqual(itemExpansions(undefined, [], 'kunark'), ['kunark'])
  assert.deepEqual(itemExpansions('Classic', [], 'kunark'), ['classic'])
  assert.deepEqual(itemExpansions(undefined, []), [])
})

test('a wish camps where the tab looks: the zone it leaves out is neither the heading nor an also', () => {
  const need = { zones: ['Old Sebilis', 'Lower Guk'], sources: [{ mob: 'a bat', zones: [] }] } as unknown as Parameters<typeof groupNeeds>[0][number]
  const [group] = groupNeeds([need], { eraOnly: NO_KUNARK })
  assert.equal(group.title, 'Lower Guk')
  assert.deepEqual(group.rows[0].also, [])
})

test("the tab's untick hides what the app-wide untick hides, over every gear row", () => {
  const file = itemsJson as unknown as ItemDbFile
  const now = buildGearIndex(file).rows
  const shown = now.filter((r) => !eraHides(r, true))
  const tab = new Set(shown.filter((r) => eraHides(r, NO_KUNARK)).map((r) => r.key))
  setExpansionPrefs({ ticked: [], decided: ['kunark'] })
  const off = new Map(buildGearIndex(file).rows.map((r): [string, GearRow] => [r.key, r]))
  const app = new Set(shown.filter((r) => eraHides(off.get(r.key) ?? r, true)).map((r) => r.key))
  assert.ok(tab.size > 1000, String(tab.size))
  assert.deepEqual([...tab].filter((k) => !app.has(k)), [], 'nothing more')
  // A Classic banner over Kunark drops: the page names its release, as the Loot tab's era chip reads it.
  const only = [...app].filter((k) => !tab.has(k))
  assert.ok(only.length <= 5, only.join(', '))
})

test('the Mobs tab: the roster and a search leave the release out, and a drop of it folds', () => {
  assert.ok(rosterInZone('Old Sebilis', MOB_CATALOG).length > 0)
  assert.equal(rosterInZone('Old Sebilis', MOB_CATALOG, NO_KUNARK).length, 0)
  assert.ok(rosterInZone('Lower Guk', MOB_CATALOG, NO_KUNARK).length > 0)
  const keep = (m: Parameters<typeof mobHidden>[0]): boolean => !mobHidden(m, eraView(true, ['kunark']))
  assert.ok(searchMobs('trakanon').length > 0)
  assert.equal(searchMobs('trakanon', 0, keep).some((h) => h.entry.name === 'Trakanon'), false)
  const drop = { item: 'Zz Nobody Drops', eraTag: 'Kunark' }
  assert.equal(splitDropsByEra([drop]).shown.length, 1)
  assert.equal(splitDropsByEra([drop], NO_KUNARK).out.length, 1)
})

test('Maps: a search and the wish counts leave the release out; the map on screen still lists its own mobs', () => {
  const found = (era = eraView(false)): string[] => searchMobsAcrossZones({ query: 'trakanon', catalog: MOB_CATALOG, here: null, installed: new Set(), era }).map((r) => r.zoneName)
  assert.ok(found().includes('Old Sebilis'))
  assert.equal(found(NO_KUNARK).includes('Old Sebilis'), false)
  const bands = zoneBands(NO_KUNARK)
  assert.equal(bands.has('Old Sebilis'), false)
  assert.ok(bands.has('The Ruins of Old Guk'))
  assert.deepEqual([...bands.keys()].filter((z) => zoneHiddenHere(z, NO_KUNARK)), [], 'a mob in both places counts for the classic one')
  assert.ok(mobRows('Old Sebilis', MOB_CATALOG, new Set(), NO_KUNARK).length > 0)
  assert.notEqual(zoneBandOf('Old Sebilis', NO_KUNARK), null)
})

test('Maps: no port lands in a zone of the release, and no walk goes through one', () => {
  const ports = [{ zone: 'sebilis', spell: 'Sebilis Gate', via: 'druid', level: 40 }] as unknown as Parameters<typeof nearestPorts>[1]
  const graph = new Map()
  assert.equal(nearestPorts(graph, ports, 'sebilis').length, 1)
  assert.equal(nearestPorts(graph, ports, 'sebilis', { eraOnly: NO_KUNARK }).length, 0)
  assert.equal(nearestPorts(graph, ports, 'sebilis', { eraOnly: eraView(true, ['kunark']) }).length, 0)
})

test('Leveling > Guide: every version of a zone of the release goes', () => {
  const data = { levels: [['Old Sebilis 2 (Enhanced)', 50, 'S', 1, 1], ['Lower Guk', 30, 'S', 1, 1]], gold: [], motes: [], dc: [] } as unknown as Parameters<typeof filterGuideData>[0]
  const rows = filterGuideData(data, { hidden: [], wishOnly: false, wishes: new Map(), merge: false, era: NO_KUNARK }).levels
  assert.deepEqual(rows.map((r) => r[0]), ['Lower Guk'])
})

test('what the log looted is still left out by the Era menu, and a recommender still asks for a positive in era', () => {
  const row = { key: 'zz kunark thing', eraTag: 'Kunark' }
  assert.deepEqual(subjectExpansions(row), ['kunark'])
  assert.equal(leftOutHere(row, NO_KUNARK), true)
  setMet('items', ['ZZ Kunark Thing'])
  assert.equal(leftOutHere(row, NO_KUNARK), true, 'looted, still out (owner, 2026-12-14)')
  assert.equal(eraHides(row, true), false, 'Current era alone still lets a looted item through')
  assert.equal(eraUnconfirmed({ key: 'zz nobody knows' }, NO_KUNARK), true)
  assert.equal(eraHides({ key: 'zz nobody knows' }, NO_KUNARK), false)
})

test('Unknown era: ticked by default; unticked, rows no release is known for go, and it is remembered (owner 2026-12-12)', () => {
  assert.equal(hiddenHere([], eraView(false)), false)
  assert.equal(hiddenHere([], NO_KUNARK), false, 'unknown stays while its box is ticked')
  const known = eraView(false, [UNKNOWN_ERA])
  assert.equal(hiddenHere([], known), true)
  assert.equal(hiddenHere(['kunark'], known), false, 'a known row stays')
  assert.equal(zoneHiddenHere('Nowhere Land', known), true)
  assert.equal(zoneHiddenHere('Nowhere Land', NO_KUNARK), false)
  assert.equal(eraLimits(known), true)
  assert.equal(eraView(false, [UNKNOWN_ERA]), known, 'one object per choice')
  assert.deepEqual(parseEraOff('kunark,unknown'), ['kunark', UNKNOWN_ERA])
  assert.equal(toggleEraOff([], UNKNOWN_ERA, false), 'unknown')
  assert.equal(toggleEraOff(['kunark', UNKNOWN_ERA], UNKNOWN_ERA, true), 'kunark')
  assert.equal(toggleEraOff(['kunark'], UNKNOWN_ERA, false), 'kunark,unknown')
})
