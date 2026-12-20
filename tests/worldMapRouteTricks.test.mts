// The World map route's one succor trick (fork #42 round 2: "sure we can include them, just maybe don't make it annoying").

import test from 'node:test'
import assert from 'node:assert/strict'
import type { ZoneExit, ZoneGraph } from '../src/shared/zoneTravel'
import { routeTrick, trickLine } from '../src/shared/worldMap/routeTricks'
import { worldStopRows } from '../src/shared/worldMap/panel'
import type { Route, RouteStop } from '../src/shared/worldMap/route'
import type { WorldNet } from '../src/shared/worldMap/net'
import { succorPointOf, type SuccorPoint } from '../src/shared/succor'
import { SUCCOR_SPELLS } from '../src/shared/succorSpells'
import type { SuccorTricks } from '../src/shared/routeTime'

const walk = (zone: string, name: string, x: number, y: number): ZoneExit => ({ zone, name, kind: 'walk', label: `to_${name}`, at: [{ x, y }] })

/** The owner's default pack's zone lines (as in succor.test.mts). */
const GRAPH: ZoneGraph = new Map([
  ['dreadlands', [walk('burningwood', 'The Burning Woods', 748.1314, -3150.6938), walk('karnor', "Karnor's Castle", 1864.5841, -599.1642)]],
  ['skyfire', [walk('burningwood', 'The Burning Woods', -1701.5132, 5540.1533)]],
  ['burningwood', [walk('dreadlands', 'The Dreadlands', 766.6312, 4606.4272), walk('skyfire', 'Skyfire Mountains', -1735.2186, -5039.7461)]],
  ['karnor', [walk('dreadlands', 'The Dreadlands', -370.0889, -117.9271)]]
])

const route = (stops: RouteStop[]): Route => ({ stops, at: new Map(), hops: 0, ports: 0, done: 0, unlockedBy: new Map() })
const TO_KARNOR: RouteStop = { zone: 'karnor', steps: ['k'], via: ['skyfire', 'burningwood', 'dreadlands', 'karnor'] }
const PICK: SuccorTricks = { at: succorPointOf, pick: true, spells: [] }
const HERE = { zone: 'skyfire', at: { x: -2732, y: 3186 } }
const NAME = (z: string): string => ({ burningwood: 'The Burning Wood', dreadlands: 'The Dreadlands' })[z] ?? z

test("the route's walk across The Burning Wood gets Pick Difficulty, one short line with its hover", () => {
  const t = routeTrick(route([TO_KARNOR]), GRAPH, PICK, HERE)
  assert.ok(t)
  assert.deepEqual([t.stop, t.zone, t.hop.spell], [0, 'burningwood', undefined])
  const line = trickLine(t, NAME)
  assert.match(line.text, /^Pick Difficulty in The Burning Wood, saves ~3:4\d$/)
  assert.match(line.why, /^Pick Difficulty: you land at the succor point \(by the zone line to Dreadlands\)\. Saves about 3:4\d: 4:\d\d of running cut to 0:\d\d after a 20 s difficulty change \(run speed/)
})

test('one trick a route, the one that saves the most; a spell when the character has one', () => {
  const dl: SuccorPoint = { zone: 'dreadlands', loc: [599, -1800], note: 'x', page: 'x' }
  const t = routeTrick(route([TO_KARNOR]), GRAPH, { at: (z) => (z === 'dreadlands' ? dl : succorPointOf(z)), pick: true, spells: [SUCCOR_SPELLS[0]] }, HERE)
  assert.equal(t?.zone, 'burningwood')
  assert.equal(t?.hop.spell?.name, 'Lesser Succor')
  assert.ok(t !== null && trickLine(t, NAME).text.startsWith('Cast Lesser Succor in The Burning Wood'))
})

test('from where you stand: the first walk starts at your last /loc; after a stop with steps, its start is not known', () => {
  // only Skyfire has a (made-up) point: the walk out of Skyfire is the only candidate
  const sky: SuccorPoint = { zone: 'skyfire', loc: [-5400, 1700], note: 'x', page: 'x' }
  const only = { at: (z: string) => (z === 'skyfire' ? sky : undefined), pick: true, spells: [] }
  assert.equal(routeTrick(route([TO_KARNOR]), GRAPH, only, HERE)?.zone, 'skyfire', 'no step first: from your /loc')
  assert.equal(routeTrick(route([TO_KARNOR]), GRAPH, only, null), null, 'no /loc: not measured')
  const doneFirst = route([{ zone: 'skyfire', steps: ['s'], via: null }, { ...TO_KARNOR }])
  assert.equal(routeTrick(doneFirst, GRAPH, only, HERE), null, 'steps done in Skyfire first: where you leave from is not known')
})

test('a port leg walks nothing, and the walk after it starts where the port lands: neither is offered', () => {
  const port = { spell: 'Ring of the Combines', how: 'ritual' as const, mark: 'D' as const, to: 'burningwood', group: true }
  const t = routeTrick(route([{ zone: 'karnor', steps: ['k'], via: ['skyfire', 'burningwood', 'dreadlands', 'karnor'], legs: [port, null, null] }]), GRAPH, PICK, HERE)
  assert.equal(t, null)
})

test('the stop list carries the trick on its stop only', () => {
  const r = route([{ zone: 'skyfire', steps: [], via: null }, TO_KARNOR])
  const t = { stop: 1, zone: 'burningwood', hop: { point: succorPointOf('burningwood') as SuccorPoint, walk: 9965, run: 385 }, saves: 8800 }
  const net = { byId: new Map([['burningwood', { name: 'The Burning Wood' }]]) } as unknown as WorldNet
  const rows = worldStopRows(r, [], net, t)
  assert.equal(rows[0].trick, undefined)
  assert.equal(rows[1].trick?.text, 'Pick Difficulty in The Burning Wood, saves ~3:46')
})

test("the World map route honours the player's cutoff too", () => {
  assert.notEqual(routeTrick(route([TO_KARNOR]), GRAPH, { ...PICK, minSaveSeconds: 200 }, HERE), null)
  assert.equal(routeTrick(route([TO_KARNOR]), GRAPH, { ...PICK, minSaveSeconds: 300 }, HERE), null)
})
