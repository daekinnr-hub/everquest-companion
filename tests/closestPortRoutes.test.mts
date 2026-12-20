// THE CLOSEST PORT LIST INTO CHARDOK (owner, 2026-12-16, Maps > Zone > Chardok showed only "Port to The Dreadlands →
// walk to The Burning Wood → walk to Chardok"): "why didn't this say Skyfire Mountains > The Burning Woods > Chardok
// also?", then "much faster [via Skyfire], The Dreadlands is a HUGE zone and the port is at the OPPOSITE side of the
// zone". Two causes, two halves here: the patched client renamed the Skyfire ports and the client-name check dropped
// them (`zonePorts.portsInClient`), and routes with the same zone count were not ranked by the walk
// (`shared/routeTime.ts`, `travelRoute.rankLandings` / `routeChoices`).
//
// The first part runs everywhere on the label positions the owner's default pack states (map files are Daybreak's and
// are never committed; the numbers are copied); the last test reads the player's own map files and skips without them.

import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { landings, mergeSpots, nearestPorts, zoneExits, type ZoneExit, type ZoneGraph, type ZonePort } from '../src/shared/zoneTravel'
import { landingEstimate } from '../src/shared/routeTime'
import { castTitle, rankLandings, routeChoices, tripText, tripWhy } from '../src/shared/travelRoute'
import { landingSpot, portsInClient, zonePorts } from '../src/main/zonePorts'
import { spellCanonKey } from '../src/shared/spellKey'
import { withSeamFixes } from '../src/shared/seamFixes'
import { createMapLibrary } from '../src/main/maps/packs'
import type { SpellResistTable } from '../src/shared/resistTypes'
import type { MapPoint } from '../src/shared/maps'

const walk = (zone: string, name: string, x: number, y: number): ZoneExit => ({ zone, name, kind: 'walk', label: `to_${name.replace(/ /g, '_')}`, at: [{ x, y }] })

/** The zone lines as the owner's default pack places them (dreadlands.txt, skyfire.txt, burningwood.txt, chardok.txt). */
const GRAPH: ZoneGraph = new Map([
  ['dreadlands', [walk('burningwood', 'The Burning Woods', 748.1314, -3150.6938), walk('firiona', "Tomar's Terrorfields", 6113.4888, -297.4873)]],
  ['skyfire', [walk('burningwood', 'The Burning Woods', -1701.5132, 5540.1533), walk('overthere', 'The Overthere', 4260.0288, 1144.28)]],
  [
    'burningwood',
    [
      walk('dreadlands', 'The Dreadlands', 766.6312, 4606.4272),
      walk('skyfire', 'Skyfire Mountains', -1735.2186, -5039.7461),
      walk('chardok', 'Chardok', 4147.5684, -7039.6011)
    ]
  ],
  ['chardok', [walk('burningwood', 'The Burning Woods', -853.2383, -120.9186)]]
])

const port = (zone: string, via: ZonePort['via'], spell: string, cast: { level: number; effect: string }): ZonePort => ({
  zone,
  zoneName: zone,
  via,
  spell,
  level: cast.level,
  group: true,
  ...(landingSpot(cast.effect) === undefined ? {} : { at: landingSpot(cast.effect) })
})

/** The two landings' ports with the coordinates spells.json states. */
const PORTS: ZonePort[] = [
  port('dreadlands', 'wizard', 'Combine Gate', { level: 24, effect: '3047,9658,1052' }),
  port('dreadlands', 'druid', 'Ring of the Combines', { level: 24, effect: '2484,7717,1051' }),
  port('skyfire', 'wizard', "Tishan's Relocation", { level: 36, effect: '-3097,787,-158' }),
  port('skyfire', 'druid', 'Wind of the North', { level: 39, effect: '-3186,2732,-161' })
]

const routesInto = (graph: ZoneGraph, ports: readonly ZonePort[], zone: string): ReturnType<typeof landings> =>
  landings(nearestPorts(graph, ports, zone, { eraOnly: false })).map((l) => ({ ...l, estimate: landingEstimate(l, graph) }))

test("a port's coordinates are a /loc: the map spot is (-second, -first)", () => {
  assert.deepEqual(landingSpot('3047,9658,1052'), { x: -9658, y: -3047 })
  assert.deepEqual(landingSpot('-3186, 2732, -161'), { x: -2732, y: 3186 })
  assert.equal(landingSpot(undefined), undefined)
  const wind = zonePorts().find((p) => p.spell === 'Wind of the North')
  assert.deepEqual(wind?.at, { x: -2732, y: 3186 }, 'the corpus row carries its landing spot')
})

test('a renamed port survives a client that only knows the new name, under its game name', () => {
  const all = zonePorts().filter((p) => p.zone === 'skyfire' && p.via !== 'item')
  assert.ok(all.length >= 2, 'the corpus holds the Skyfire ports')
  // The patched client (2026-12-15) carries spell ids 1736 and 1738 as the new names, and not the old ones.
  const client: SpellResistTable = {
    [spellCanonKey('Circle of Skyfire Mountains')]: {} as never,
    [spellCanonKey('Skyfire Mountains Portal')]: {} as never
  }
  const kept = portsInClient(all, client)
  assert.deepEqual(kept.map((p) => `${p.spell} -> ${p.gameName ?? ''}`).sort(), ["Tishan's Relocation -> Skyfire Mountains Portal", 'Wind of the North -> Circle of Skyfire Mountains'])
  const wind = kept.find((p) => p.spell === 'Wind of the North')
  assert.ok(wind)
  assert.equal(castTitle('Druid', wind), 'Circle of Skyfire Mountains, was Wind of the North (Druid level 39, group)')
  // A client with the old name keeps it as it was.
  const old = portsInClient(all, { [spellCanonKey('Wind of the North')]: {} as never })
  assert.equal(old.length, 1)
  assert.equal(old[0].gameName, undefined)
})

test('a seam labelled twice keeps both places', () => {
  const pt = (x: number, label: string): MapPoint => ({ x, y: 0, z: 0, r: 0, g: 0, b: 0, size: 3, label, display: label, layer: 0 as never })
  const exits = zoneExits([pt(1, 'to_Chardok'), pt(2, 'to_Chardok'), pt(1, 'to_Chardok')])
  assert.equal(exits.length, 1)
  assert.deepEqual(exits[0].at, [{ x: 1, y: 0 }, { x: 2, y: 0 }])
  mergeSpots(exits[0], [{ x: 3, y: 0 }])
  assert.equal(exits[0].at?.length, 3)
})

test('Chardok lists both two-walk routes, Skyfire first: the Dreadlands port is across a huge zone', () => {
  const routes = routesInto(GRAPH, PORTS, 'chardok')
  assert.deepEqual(routes.map((l) => l.zone), ['dreadlands', 'skyfire'], 'the search finds both, the Dreadlands first by name order')
  const dread = routes[0].estimate
  const sky = routes[1].estimate
  assert.ok(dread && sky)
  // Dreadlands: druid ring (-7717,-2484) to the Burning Woods line (748,-3151), then across The Burning Wood.
  assert.equal(Math.round(dread.units), 20618)
  assert.deepEqual(dread.legs.map((l) => [l.zone, Math.round(l.units)]), [['dreadlands', 8491], ['burningwood', 12127]])
  // Skyfire, on the default pack's labels alone (the owner's two packs together place the Chardok line nearer: 8,727).
  assert.equal(Math.round(sky.units), 8783)
  const ranked = rankLandings(routes, { classes: ['WAR', 'MNK', 'SHM'] })
  assert.deepEqual(ranked.map((r) => r.landing.zone), ['skyfire', 'dreadlands'], 'the quicker route first')
  assert.deepEqual(ranked.map((r) => r.need), ['caster', 'caster'])
  const { near, rest } = routeChoices(ranked)
  assert.deepEqual(near.map((r) => r.landing.zone), ['skyfire', 'dreadlands'])
  assert.equal(rest.length, 0)
  assert.equal(tripText(ranked[0].landing, { ups: 39, measured: false }), '~3:45 run')
  assert.equal(tripText(ranked[1].landing, { ups: 39, measured: false }), '~8:49 run')
  assert.equal(tripText(ranked[0].landing, { ups: 64, measured: true }), '~2:17 at 64/s')
  assert.match(tripWhy(ranked[1].landing, { ups: 39, measured: false }), /The Dreadlands 3:38 \+ The Burning Wood 5:11/)
})

test('what the player casts himself still ranks first, and a far route is listed below the near ones', () => {
  const far: ZoneGraph = new Map([...GRAPH, ['firiona', [walk('dreadlands', 'The Dreadlands', 0, 0)]], ['karnor', [walk('firiona', 'Firiona Vie', 0, 0)]]])
  const ports = [...PORTS, port('firiona', 'druid', 'Ring of Firiona', { level: 30, effect: '0,0,0' }), port('karnor', 'druid', 'Ring of Karnor', { level: 30, effect: '0,0,0' })]
  const ranked = rankLandings(routesInto(far, ports, 'chardok'), { classes: ['WIZ'] })
  assert.deepEqual(ranked.map((r) => [r.landing.zone, r.need]), [['skyfire', 'self'], ['dreadlands', 'self'], ['firiona', 'caster'], ['karnor', 'caster']])
  const { near, rest } = routeChoices(ranked)
  assert.deepEqual(near.map((r) => r.landing.zone), ['skyfire', 'dreadlands', 'firiona'], 'three walks is one past the closest two')
  assert.deepEqual(rest.map((r) => r.landing.zone), ['karnor'], 'four walks is two past')
})

test('no estimate without the zone line on the map: the route ranks by zones walked, and says why', () => {
  const blind: ZoneGraph = new Map([...GRAPH, ['burningwood', (GRAPH.get('burningwood') ?? []).map((e) => (e.zone === 'chardok' ? { ...e, at: undefined } : e))]])
  const routes = routesInto(blind, PORTS, 'chardok')
  assert.ok(routes.every((l) => l.estimate === null))
  assert.equal(tripText(routes[0], { ups: 39, measured: false }), null)
  assert.match(tripWhy(routes[0], { ups: 39, measured: false }), /ranked by the zones walked/)
  // A port that states no landing starts from the middle of its zone's zone lines, and says so.
  const unknown = routesInto(GRAPH, PORTS.map((p) => ({ ...p, at: undefined })), 'chardok')
  assert.ok(unknown.every((l) => l.estimate?.landingGuessed === true))
  assert.match(tripText(unknown[0], { ups: 39, measured: false }) ?? '', /landing spot unknown/)
})

const EQ = process.env.EQ_ROOT ?? 'C:/Users/Public/Daybreak Game Company/Installed Games/EverQuest Legends'
const skip = (!existsSync(`${EQ}/maps`) || !existsSync(`${EQ}/spells_us.txt`)) && 'no client maps or spell file'

test("the owner's maps and client: Chardok lists Skyfire above the Dreadlands", { skip }, () => {
  const lib = createMapLibrary({ eqRoot: EQ })
  const packIds = lib.packs().map((p) => p.id)
  const memo = new Map()
  const out = new Map<string, ZoneExit[]>()
  for (const stem of lib.zones()) {
    const exits: ZoneExit[] = []
    const found = packIds.flatMap((labels) => zoneExits(lib.labels(stem, { labels }, memo) ?? []))
    for (const e of found) {
      const held = exits.find((h) => h.zone === e.zone && h.kind === e.kind)
      if (held) mergeSpots(held, e.at)
      else exits.push(e)
    }
    if (exits.length > 0) out.set(stem, exits)
  }
  const graph = withSeamFixes(out)
  const table: SpellResistTable = {}
  for (const line of readFileSync(`${EQ}/spells_us.txt`, 'latin1').split('\n')) {
    const name = line.split('^')[1]
    if (name) table[spellCanonKey(name)] = {} as never
  }
  const ranked = rankLandings(routesInto(graph, portsInClient(zonePorts(), table), 'chardok'), { classes: ['WAR', 'MNK', 'SHM'] })
  const near = routeChoices(ranked).near.map((r) => r.landing.zone)
  assert.ok(near.includes('skyfire') && near.includes('dreadlands'), `both routes listed: ${near.join(', ')}`)
  assert.ok(near.indexOf('skyfire') < near.indexOf('dreadlands'), 'Skyfire ranks first')
})

test('a route without an estimate keeps the place the search gave it; the timed ones trade places around it', () => {
  const est = (units: number) => ({ units, legs: [], landingGuessed: false })
  const l = (zone: string, hops: number, estimate: ReturnType<typeof est> | null) => ({ zone, zoneName: zone, path: Array.from({ length: hops }, (_, i) => ({ zone: `z${String(i)}`, name: 'z', kind: 'walk' as const })), wizard: [], druid: [port(zone, 'druid', `Ring ${zone}`, { level: 20, effect: '0,0,0' })], items: [], estimate })
  const ranked = rankLandings([l('a', 1, est(900)), l('b', 1, null), l('c', 2, est(100))], { classes: ['WAR'] })
  assert.deepEqual(ranked.map((r) => r.landing.zone), ['c', 'b', 'a'])
})
