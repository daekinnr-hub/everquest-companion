// THE ONE ZONE LINK (src/renderer/src/features/maps/zoneArrival.ts; owner, 2026-12-04: "We need all links that
// previously went to the MAPS root tab to go to the ZONE tab instead for that zone. I clicked on Northern Karana
// from a faction item in the factions tab and it took me to the world map.").
//
// The arrival itself (the pick, the mob to ring, the Zone view parked), then the scans that keep every zone link
// on it: no tab writes a zone pick or switches to Maps by hand (the Factions and Achievements tabs did, parked no
// view, and landed on the World map), and the router's every door onto Maps either arrives at a zone or asks for
// the World map out loud. Last, the Quests NPC panel's "Show on map": the NPC's own pin, else the zone.
// Pure modules and source text only, so this suite never skips.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { arriveAtZone } from '../src/renderer/src/features/maps/zoneArrival'
import { resetMapFocus, takeMapFocus } from '../src/renderer/src/features/maps/mapFocus'
import { parkMapsView, takeMapsView } from '../src/renderer/src/features/maps/mapsSubView'
import { loadZoneSelection, type ZoneStore } from '../src/renderer/src/features/maps/zoneFollow'
import { questNpcPin } from '../src/renderer/src/features/quests/questNpcPin'
import questNpcs from '../src/renderer/src/data/eqlegends/questNpcs.json' with { type: 'json' }
import type { QuestNpcIndex } from '../src/shared/quests/types'
import type { MobEntry } from '../src/shared/types'

function store(): ZoneStore {
  const m = new Map<string, string>()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }
}

// ---- the arrival --------------------------------------------------------------------------------

test('a zone link pins that zone and parks the Zone view, once', () => {
  resetMapFocus()
  takeMapsView()
  const s = store()
  arriveAtZone('northkarana', s)
  assert.deepEqual(loadZoneSelection(s), { zone: 'northkarana', mode: 'pinned' })
  assert.equal(takeMapsView(), 'map')
  assert.equal(takeMapsView(), 'world', 'the park is one-shot: the next plain visit lands on the World map')
  assert.equal(takeMapFocus(), null, 'a bare zone carries no mob to ring')
})

test('a link that carries a mob rings it on that zone, on the Zone view', () => {
  resetMapFocus()
  const s = store()
  arriveAtZone({ zone: 'freportn', page: 'Amber (Merchant)' }, s)
  assert.deepEqual(loadZoneSelection(s), { zone: 'freportn', mode: 'pinned' })
  assert.deepEqual(takeMapFocus(), { zone: 'freportn', page: 'Amber (Merchant)' })
  assert.equal(takeMapsView(), 'map')
})

test('a zone link replaces a World view parked before it', () => {
  parkMapsView('world')
  arriveAtZone('qey2hh1', store())
  assert.equal(takeMapsView(), 'map')
})

// ---- the scans ----------------------------------------------------------------------------------

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const RENDERER = join(ROOT, 'src', 'renderer', 'src')

/** Every renderer source file, as [repo-relative path with forward slashes, text]. */
function rendererSources(): [string, string][] {
  const files = readdirSync(RENDERER, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f))
  return files.map((f) => [relative(ROOT, join(RENDERER, f)).split(sep).join('/'), readFileSync(join(RENDERER, f), 'utf8')])
}

/** Comments are prose about the calls, not calls. */
const code = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')

/** `file: callee` for each call of a name in `names`, outside comments. */
function callers(names: readonly string[]): string[] {
  const re = new RegExp(`\\b(${names.join('|')})\\(`, 'g')
  const out: string[] = []
  for (const [path, text] of rendererSources()) {
    for (const m of code(text).matchAll(re)) out.push(`${path}: ${m[1] ?? ''}`)
  }
  return [...new Set(out)].sort()
}

test('only the one arrival writes a zone pick, parks a mob to ring or parks the Zone view', () => {
  assert.deepEqual(callers(['saveZoneSelection', 'parkMapFocus', 'parkMapsView']), [
    // `openWorldMap`: the one door that asks for the World map
    'src/renderer/src/appRouting.ts: parkMapsView',
    // the Maps tab's own toolbar pick, on screen
    'src/renderer/src/features/maps/MapsView.tsx: saveZoneSelection',
    'src/renderer/src/features/maps/mapFocus.ts: parkMapFocus',
    'src/renderer/src/features/maps/mapsSubView.ts: parkMapsView',
    'src/renderer/src/features/maps/zoneArrival.ts: parkMapFocus',
    'src/renderer/src/features/maps/zoneArrival.ts: parkMapsView',
    'src/renderer/src/features/maps/zoneArrival.ts: saveZoneSelection',
    'src/renderer/src/features/maps/zoneFollow.ts: saveZoneSelection'
  ])
})

test('no tab switches to Maps by hand: only the router links there', () => {
  const found: string[] = []
  for (const [path, text] of rendererSources()) {
    for (const m of code(text).matchAll(/\b(\w+)\??\.?\(\s*['"]maps['"]/g)) found.push(`${path}: ${m[1] ?? ''}`)
  }
  assert.deepEqual([...new Set(found)].sort(), [
    'src/renderer/src/appRouting.ts: linkTo',
    // the tab's own Era chip's "Show" (lib/useEraFilter.ts): ticks every release, no navigation
    'src/renderer/src/features/maps/MapPaneHidden.tsx: useEraShowAll',
    'src/renderer/src/features/maps/MapVoidlings.tsx: useEraShowAll',
    // the Zone view's switches registered with its "Clear filters" (lib/viewHistory.ts): no navigation
    'src/renderer/src/features/maps/MapsClearFilters.tsx: useResettable',
    // where the Maps tab was when it was left, for a Back (lib/viewHistory.ts), not a way onto it
    'src/renderer/src/features/maps/MapsTabs.tsx: useViewPart',
    'src/renderer/src/features/maps/useMapData.ts: useEraShowAll',
    // the tab's own Era choice, read (lib/useEraFilter.ts): no navigation
    'src/renderer/src/features/maps/useMapData.ts: useEraView'
  ])
})

test('every router door onto Maps arrives at a zone, anchored, or asks for the World map', () => {
  const routing = code(readFileSync(join(RENDERER, 'appRouting.ts'), 'utf8'))
  const body = (name: string): string => {
    const at = routing.indexOf(`const ${name} = useCallback`)
    assert.ok(at >= 0, name)
    return routing.slice(at, routing.indexOf('[linkTo]', at))
  }
  for (const name of ['openMapZone', 'openMapAt']) {
    assert.match(body(name), /arriveAtZone\(/, name)
    assert.match(body(name), /linkTo\('maps', true\)/, `${name} is anchored: Back returns to where the link was`)
  }
  assert.match(body('openWorldMap'), /parkMapsView\('world'\)/)
  // Leveling's "Where to level" tab (owner, 2026-12-09) names the view it wants, as the World map door does
  assert.match(body('openWhereToLevel'), /parkMapsView\('advice'\)/)
  const doors = routing.match(/linkTo\('maps'/g)?.length ?? 0
  assert.equal(doors, 4, 'a new door onto Maps goes through arriveAtZone or names the view it wants')
  assert.doesNotMatch(routing, /openMapZoneBack/, 'one zone opener, not two')
})

test('the tabs that switched to Maps by hand now take the zone opener from the router', () => {
  const read = (p: string): string => readFileSync(join(RENDERER, p), 'utf8')
  assert.match(read('unreleasedFactions.tsx'), /onOpenMapZone=\{routing\.openMapZone\}/)
  assert.match(read('unreleasedSlayer.tsx'), /onOpenMapZone=\{routing\.openMapZone\}/)
  assert.match(read('features/pets/PetsView.tsx'), /openZone: routing\.openMapZone\b/)
  assert.match(read('features/quests/QuestsTab.tsx'), /onOpenMapZone=\{routing\.openMapZone\}/)
})

// ---- the Quests tab's NPC panel (owner, 2026-12-04: "sure why not", on ringing the NPC's pin) -------

test("the Quests NPC panel's Show on map rings the NPC's own pin, else opens the zone alone", () => {
  // The committed data: Zimel's Blades' giver has a mob page in North Freeport with a stated loc.
  const npcs = questNpcs as QuestNpcIndex
  assert.deepEqual(questNpcPin('Kalatrina Plossen', npcs['Kalatrina Plossen'], true), { zone: 'freportn', page: 'Kalatrina Plossen' })
  // No page, or two pinned pages for one in-game name: no pin, the zone link stands.
  const row = (page: string): MobEntry => ({ page, name: 'Guard Ext', zones: ['North Freeport'], loc: [{ ns: -176, ew: 207 }] })
  const info = { zones: ['North Freeport'] }
  assert.equal(questNpcPin('Guard Ext', { ...info, noPage: true }, true, [row('Guard Ext')]), null)
  assert.equal(questNpcPin('Guard Ext', info, true, [row('Guard Ext (North)'), row('Guard Ext (South)')]), null)
  assert.deepEqual(questNpcPin('Guard Ext', info, true, [row('Guard Ext (North)'), { ...row('Guard Ext (South)'), loc: undefined }]), { zone: 'freportn', page: 'Guard Ext (North)' })
  // Through the router's anchored openMapAt (Back returns to Quests), the zone opener when there is no pin.
  assert.match(readFileSync(join(RENDERER, 'features/quests/QuestsTab.tsx'), 'utf8'), /onOpenMapAt=\{routing\.openMapAt\}/)
  const panel = code(readFileSync(join(RENDERER, 'features/quests/QuestSidePanel.tsx'), 'utf8'))
  assert.match(panel, /if \(pin !== null\) links\.onOpenMapAt\?\.\(pin\)\s+else links\.onOpenMap\?\.\(/)
})
