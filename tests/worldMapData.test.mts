// The World map's hand tables (plan docs/community/plans/2026-12-03-quest-map.md): every zone a route can
// enter has a spot, and the net built from the app's zone graph keeps the seams EQ Legends has.

import test from 'node:test'
import assert from 'node:assert/strict'
import { ZONES } from '../src/shared/zones'
import { AREA, BESIDE, LAKES, OFFSHORE, POSTER, SEAS } from '../src/shared/worldMap/data'
import { placementOf, worldNet } from '../src/shared/worldMap/net'
import { layoutWorld, terrainOf, worldHomes } from '../src/shared/worldMap/layout'
import { worldPlainRows } from '../src/shared/worldMap/panel'
import type { ZoneGraph } from '../src/shared/zoneTravel'

const ROUTABLE = ZONES.filter((z) => z.era === 'classic' || z.era === 'kunark')
const STEMS = new Set(ZONES.map((z) => z.short))

test('every Classic and Kunark zone has a spot on the sheet or a zone it sits beside', () => {
  const missing = ROUTABLE.filter((z) => placementOf(z.short) === null).map((z) => z.short)
  assert.deepEqual(missing, [])
})

test('every table names real zones, and every BESIDE chain ends at a fixed spot', () => {
  for (const table of [POSTER, AREA, OFFSHORE, BESIDE]) for (const k of Object.keys(table)) assert.ok(STEMS.has(k), `${k} is a zone`)
  for (const l of LAKES) if (l.zone !== undefined) assert.ok(STEMS.has(l.zone), l.zone)
  for (const s of SEAS) if (s.zone !== undefined) assert.ok(STEMS.has(s.zone), s.zone)
  const ids = ROUTABLE.map((z) => z.short)
  const homes = worldHomes(ids)
  for (const id of ids) {
    const h = homes.get(id)
    assert.ok(h !== undefined && !(h[0] === 700 && h[1] === 600), `${id} placed by a table, not the fallback`)
  }
})

test('the layout keeps every bubble on the sheet and the poster spots near home', () => {
  const ids = ROUTABLE.map((z) => z.short)
  const l = layoutWorld({ ids, count: (id) => (id === 'freporte' ? 4 : 0), w: 1000, h: 800 })
  for (const id of ids) {
    const p = l.pos[id]
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), id)
  }
  const home = l.homes.get('halas') ?? [0, 0]
  const p = l.pos.halas
  assert.ok(Math.hypot(p.x - (l.sheet.ox + home[0] * l.sheet.s), p.y - (l.sheet.oy + home[1] * l.sheet.s)) < 30, 'Halas stays at its poster spot')
})

test('terrain comes from the hand table, then the name; dungeons and water have none', () => {
  assert.equal(terrainOf('lavastorm', 'Lavastorm Mountains'), 'volcanic')
  assert.equal(terrainOf('gfaydark', 'Greater Faydark'), 'forest')
  assert.equal(terrainOf('befallen', 'Befallen'), null)
  assert.equal(terrainOf('oot', 'Ocean of Tears'), null)
  assert.equal(terrainOf('northkarana', 'North Karana'), 'plains')
})

const exit = (zone: string, kind: 'walk' | 'translocator' | 'portal', label: string): { zone: string; kind: 'walk' | 'translocator' | 'portal'; name: string; label: string } => ({ zone, kind, name: zone, label })

test('the net: one link per pair, walk beats dock beats portal, one-way doors kept one-way, era respected', () => {
  const graph: ZoneGraph = new Map([
    ['ecommons', [exit('freporte', 'walk', 'to_East_Freeport'), exit('commons', 'walk', 'to_West_Commonlands')]],
    ['freporte', [exit('ecommons', 'portal', 'x_portal'), exit('airplane', 'portal', 'portal_to_The_Plane_of_Sky_(click)')]],
    ['oasis', [exit('hateplane', 'portal', 'to_The_Plane_of_Hate_(click)')]],
    ['timorous', [exit('halas', 'translocator', 'to_Halas_(boat)'), exit('butcher', 'translocator', 'to_Butcherblock_(boat)'), exit('overthere', 'walk', 'to_The_Overthere')]]
  ])
  const all = worldNet(graph, () => true)
  const link = (a: string, b: string): string | undefined => all.links.find((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a))?.kind
  assert.equal(link('ecommons', 'freporte'), 'w', 'the walk wins over the portal on the same pair')
  assert.equal(link('timorous', 'halas'), 'p', "Timorous Deep's firepot to Halas, one way (owner, 2026-12-12)")
  assert.equal(link('timorous', 'butcher'), 'd', 'the Butcherblock dock is kept as a dock')
  assert.equal(link('timorous', 'overthere'), undefined, 'no way there from Timorous Deep (owner, 2026-12-17)')
  const into = (from: string): string[] => (all.adj.get(from) ?? []).map((h) => h.to)
  assert.ok(into('timorous').includes('halas') && !into('halas').includes('timorous'), 'a firepot has no way back')
  assert.ok(into('oasis').includes('hateplane'))
  assert.ok(!into('hateplane').includes('oasis'), 'no walking out of Hate through the click')
  assert.ok(!into('airplane').includes('freporte'), 'nor out of Sky through the spire')
  const classic = worldNet(graph, (e) => e.era === 'classic')
  assert.ok(!classic.byId.has('timorous') && !classic.byId.has('overthere'), 'Kunark zones wait for Kunark')
  assert.equal(worldNet(null, () => true).links.length, 0, 'no map files: zones, no links')
  assert.equal(all.byId.get('timorous')?.era, 'kunark', 'each zone carries its era for the Expansion filter')
  assert.equal(all.byId.get('freporte')?.era, 'classic')
})

test('Plan quests off: the side panel lists the layers` best zones and how many zones the filters keep', () => {
  const net = worldNet(null, (e) => e.era === 'classic')
  const level = new Map<string, { best?: number }>([['highpass', { best: 2 }], ['befallen', { best: 1 }], ['qeytoqrg', {}], ['sebilis', { best: 3 }]])
  const wish = new Map<string, readonly unknown[]>([['befallen', [1]], ['unrest', [1, 2]], ['qeynos', []]])
  const rows = worldPlainRows(net, { level, wish, dim: new Set(['befallen', 'unrest']) })
  assert.deepEqual(rows.picks.map((r) => [r.id, r.best]), [['befallen', 1], ['highpass', 2]], 'best first; a zone the map does not draw (Kunark) is left out')
  assert.deepEqual(rows.wished.map((r) => [r.id, r.n]), [['unrest', 2], ['befallen', 1]], 'most wished first; empty lists left out')
  assert.equal(rows.shown, net.zones.length - 2)
  assert.deepEqual(worldPlainRows(net, { dim: new Set() }), { picks: [], wished: [], shown: net.zones.length })
})
