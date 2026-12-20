// HOW TO GET TO KUNARK (owner, 2026-12-08, Rulers of Kunark launch day): players kept asking how to reach
// Kunark zones; the travel graph must cover Kunark: the docks into it (Butcherblock and Oasis of Marr to
// Timorous Deep, Timorous Deep to The Field of Bone, The Overthere and Firiona Vie), the Kunark port spells
// and the zone lines within it. `shared/seamFixes.ts` drops Timorous Deep's old boat stops (read as walks:
// "Port to The Greater Faydark → walk to Timorous Deep") and adds the dock translocators the packs label in
// a form the parser cannot split, each with its source.
//
// The first half runs everywhere on graphs shaped like the packs' own labels; the second reads the
// player's own map files and skips without them (map files are Daybreak's and are never committed).

import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { ADDED_SEAMS, TIMOROUS_FIREPOTS, seamRule, withSeamFixes } from '../src/shared/seamFixes'
import { landings, nearestPorts, zoneHops, zoneExits, type ZoneExit, type ZoneGraph, type ZonePort } from '../src/shared/zoneTravel'
import { routeLine } from '../src/shared/travelRoute'
import { worldNet } from '../src/shared/worldMap/net'
import { zoneInEraAt } from '../src/shared/zoneTravel'
import { createMapLibrary } from '../src/main/maps/packs'

const exit = (zone: string, name: string, kind: ZoneExit['kind'], label: string): ZoneExit => ({ zone, name, kind, label })
const walk = (zone: string, name: string): ZoneExit => exit(zone, name, 'walk', `to_${name.replace(/ /g, '_')}`)
const kunarkOn = (e: { era?: string }): boolean => e.era !== undefined && zoneInEraAt(e as never, 'kunark')

/** Timorous Deep as the packs label it: every old boat stop as a walk, its docks in the slash form. */
const RAW: ZoneGraph = new Map([
  [
    'timorous',
    [
      walk('cabeast', 'Cabilis'),
      walk('freporte', 'East Freeport'),
      walk('halas', 'Halas'),
      walk('gfaydark', 'The Greater Faydark'),
      walk('sro', 'The Southern Desert of Ro'),
      walk('butcher', 'Butcherblock Mountains'),
      walk('overthere', 'The Overthere'),
      walk('firiona', "Tomar's Terrorfields")
    ]
  ],
  ['butcher', [exit('timorous', 'Timorous Deep', 'translocator', 'to_Timorous_Deep_(translocator)'), walk('gfaydark', 'The Greater Faydark')]],
  ['fieldofbone', [walk('cabeast', 'Cabilis'), walk('emeraldjungle', 'The Emerald Jungle')]],
  ['oasis', [walk('nro', 'The Northern Desert of Ro')]],
  ['veeshan', [walk('skyfire', 'Skyfire Mountains'), walk('freporte', 'East Freeport')]],
  ['skyfire', [walk('burningwood', 'The Burning Wood'), walk('overthere', 'The Overthere')]],
  ['burningwood', [walk('chardok', 'Chardok'), walk('dreadlands', 'The Dreadlands')]],
  ['dreadlands', [walk('firiona', "Tomar's Terrorfields")]]
])

const port = (zone: string, via: ZonePort['via'], spell: string, more: { level?: number; item?: string } = {}): ZonePort => ({
  zone,
  zoneName: zone,
  via,
  spell,
  group: false,
  ...more
})

/** The Kunark ports the app's spell and item data state (zonePorts.ts), plus two classic ones. */
const PORTS: ZonePort[] = [
  port('dreadlands', 'wizard', 'Combine Gate', { level: 24 }),
  port('dreadlands', 'druid', 'Ring of the Combines', { level: 24 }),
  port('skyfire', 'wizard', "Tishan's Relocation", { level: 36 }),
  port('skyfire', 'druid', 'Wind of the North', { level: 39 }),
  port('emeraldjungle', 'wizard', "Markar's Relocation", { level: 37 }),
  port('fieldofbone', 'item', 'Field of Bone Port', { item: '10 Dose Potion of the Bone Field' }),
  port('butcher', 'druid', 'Ring of Butcher', { level: 16 }),
  port('gfaydark', 'wizard', 'Fay Gate', { level: 20 })
]

test('the firepots are one-way portals, the docks are translocators, and the unlabelled docks are added', () => {
  const fixed = withSeamFixes(RAW)
  const tim = (fixed.get('timorous') ?? []).map((e) => `${e.zone}:${e.kind}`).sort()
  assert.deepEqual(tim, ['butcher:translocator', 'cabeast:portal', 'fieldofbone:translocator', 'freporte:portal', 'gfaydark:portal', 'halas:portal', 'oasis:translocator'])
  // only brewall, made for live, states these two; the client's maps and the dock's translocator do not (owner, 2026-12-17)
  assert.deepEqual([seamRule('timorous', 'overthere'), seamRule('firiona', 'timorous')], ['drop', 'drop'])
  assert.equal(seamRule('timorous', 'halas'), 'portal')
  assert.equal(seamRule('timorous', 'sro'), 'drop', 'an old boat stop is no firepot')
  assert.equal(seamRule('freporte', 'timorous'), 'drop', 'a firepot has no way back')
  assert.equal(seamRule('butcher', 'timorous'), 'translocator')
  assert.ok(!(fixed.get('veeshan') ?? []).some((e) => e.zone === 'freporte'), "Veeshan's Peak's click-out is no seam")
  assert.ok((fixed.get('freporte') ?? []).some((e) => e.zone === 'oot' && e.kind === 'translocator'), 'East Freeport docks to the Ocean of Tears')
  assert.ok(RAW.get('timorous')?.some((e) => e.zone === 'halas'), 'the input is not touched')
  for (const s of ADDED_SEAMS) assert.ok(s.source.length > 20, `${s.from} to ${s.to} names its source`)
})

test('Kunark top routes: Chardok, Timorous Deep and Cabilis read as sensible trips', () => {
  const g = withSeamFixes(RAW)
  const top = (zone: string): string[] => landings(nearestPorts(g, PORTS, zone)).slice(0, 3).map(routeLine)
  // both two zone lines out; which leads is the graph's order, so the pair is compared as a set
  assert.deepEqual(top('chardok').sort(), [
    'Port to dreadlands (Wizard L24, Druid L24) → walk to The Burning Wood → walk to Chardok',
    'Port to skyfire (Wizard L36, Druid L39) → walk to The Burning Wood → walk to Chardok'
  ])
  const tim = top('timorous')
  assert.equal(tim[0], 'Port to butcher (Druid L16) → translocator to Timorous Deep')
  assert.equal(tim[1], 'Port to fieldofbone (item: 10 Dose Potion of the Bone Field) → translocator to Timorous Deep')
  assert.ok(!tim.some((l) => /gfaydark \(Wizard L20\) → walk to Timorous/.test(l)), 'no walk from The Greater Faydark to Timorous Deep')
  const cab = top('cabeast')
  assert.equal(cab[0], 'Port to fieldofbone (item: 10 Dose Potion of the Bone Field) → walk to Cabilis')
  assert.ok(!cab.some((l) => l.includes('Timorous Deep → walk to Cabilis')), 'no walk from Timorous Deep to Cabilis')
})

test('the World map draws the same docks: Oasis and The Field of Bone to Timorous Deep, not East Freeport', () => {
  const net = worldNet(withSeamFixes(RAW), kunarkOn)
  const link = (a: string, b: string): string | undefined => net.links.find((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a))?.kind
  assert.equal(link('timorous', 'fieldofbone'), 'd')
  assert.equal(link('timorous', 'oasis'), 'd')
  assert.equal(link('timorous', 'butcher'), 'd')
  // The firepots (owner, 2026-12-12): out of Timorous Deep only, and drawn only for the zone under the pointer.
  assert.equal(link('timorous', 'freporte'), 'p')
  assert.ok(net.links.every((l) => (l.quiet === true) === (l.kind === 'p' && [l.a, l.b].includes('timorous'))))
  assert.ok(net.adj.get('timorous')?.some((h) => h.to === 'cabeast' && h.kind === 'p'))
  assert.ok(!net.adj.get('cabeast')?.some((h) => h.to === 'timorous'), 'no way back from Cabilis')
})

// ---- the player's own map packs ----------------------------------------------------------------

const EQ = process.env.EQ_ROOT ?? 'C:/Users/Public/Daybreak Game Company/Installed Games/EverQuest Legends'
const skip = !existsSync(`${EQ}/maps`) && 'no client maps directory'

/** One pack's exits for a zone, each (zone, kind) once. */
function addExits(exits: ZoneExit[], pts: Parameters<typeof zoneExits>[0] | null): void {
  for (const e of pts === null ? [] : zoneExits(pts)) if (!exits.some((h) => h.zone === e.zone && h.kind === e.kind)) exits.push(e)
}

/** The graph main builds (zoneGraph.ts): every pack's labels, deduped, then the corrections. */
function packGraph(): ZoneGraph {
  const lib = createMapLibrary({ eqRoot: EQ })
  const packIds = lib.packs().map((p) => p.id)
  const memo = new Map()
  const out = new Map<string, ZoneExit[]>()
  for (const stem of lib.zones()) {
    const exits: ZoneExit[] = []
    for (const labels of packIds) addExits(exits, lib.labels(stem, { labels }, memo))
    if (exits.length > 0) out.set(stem, exits)
  }
  return withSeamFixes(out)
}

const KUNARK = [
  'fieldofbone', 'cabeast', 'cabwest', 'lakeofillomen', 'warslikswood', 'overthere', 'skyfire', 'burningwood', 'chardok', 'dreadlands',
  'karnor', 'frontiermtns', 'trakanon', 'sebilis', 'swampofnohope', 'emeraldjungle', 'citymist', 'kaesora', 'droga', 'nurga', 'charasis',
  'veeshan', 'firiona', 'timorous', 'kurn', 'dalnir'
]

test('on the packs: every Kunark zone is reached from North Freeport, and through a real dock', { skip }, () => {
  const g = packGraph()
  const net = worldNet(g, kunarkOn)
  const hops = zoneHops(g, 'freportn', { maxHops: 12, eraOnly: false })
  for (const z of KUNARK) assert.ok(hops.has(z), `${z} is reachable from North Freeport`)
  const tim = new Set((g.get('timorous') ?? []).map((e) => e.zone))
  assert.deepEqual([...tim].sort(), [...TIMOROUS_FIREPOTS, 'butcher', 'fieldofbone', 'oasis'].sort(), 'the client map labels all twelve firepots')
  for (const z of ['butcher', 'oasis', 'fieldofbone']) {
    assert.ok(net.adj.get(z)?.some((h) => h.to === 'timorous' && h.kind === 'd'), `${z} docks to Timorous Deep`)
  }
  // the zone lines within Kunark the owner named, as the maps state them
  for (const [a, b] of [['burningwood', 'chardok'], ['skyfire', 'burningwood'], ['dreadlands', 'burningwood'], ['fieldofbone', 'cabeast'], ['cabwest', 'lakeofillomen'], ['overthere', 'warslikswood'], ['trakanon', 'sebilis'], ['emeraldjungle', 'citymist'], ['frontiermtns', 'droga'], ['dreadlands', 'karnor']]) {
    assert.ok(net.adj.get(a)?.some((h) => h.to === b), `${a} joins ${b}`)
  }
})
