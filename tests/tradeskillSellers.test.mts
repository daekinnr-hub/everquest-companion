// A material's wiki sellers (shared/tradeskillSellers.ts): the era rule over `|soldby` rows, and nearest
// first by the World map's route from where the character stands, walking or by port. The rows are
// Lime Coated Meshing's and Vaashar's Sweet Treats' own (items.json); the zone graph is a small one
// written here, so the order is the route's and nothing else.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  inEraSellers,
  nearestSellers,
  sellerLoc,
  sellerOutOfEra,
  tripDetail,
  tripText,
  type SellerTravel
} from '../src/shared/tradeskillSellers'
import type { ItemSoldBy } from '../src/shared/types'
import type { WorldHop } from '../src/shared/worldMap/net'
import { PORT_COST, type PortHop } from '../src/shared/worldMap/routePorts'
import itemsJson from '../src/main/data/items.json'
import type { ItemDbFile } from '../src/main/itemsDb'

const ITEMS = (itemsJson as unknown as ItemDbFile).items
const LIME: ItemSoldBy[] = ITEMS['lime coated meshing']?.soldBy ?? []

// akanon - steamfont - lfaydark - gfaydark - butcher -dock- freporte -dock- tox - erudnext; freporte -dock- overthere
const LINKS: [string, string, number][] = [
  ['akanon', 'steamfont', 1],
  ['steamfont', 'lfaydark', 1],
  ['lfaydark', 'gfaydark', 1],
  ['gfaydark', 'butcher', 1],
  ['butcher', 'freporte', 2],
  ['freporte', 'tox', 2],
  ['tox', 'erudnext', 1],
  ['freporte', 'overthere', 2]
]
const adj = new Map<string, WorldHop[]>()
for (const [a, b, cost] of LINKS) {
  adj.set(a, [...(adj.get(a) ?? []), { to: b, kind: cost === 2 ? 'd' : 'w', cost }])
  adj.set(b, [...(adj.get(b) ?? []), { to: a, kind: cost === 2 ? 'd' : 'w', cost }])
}
const NAMES: Record<string, string> = { akanon: "Ak'Anon", steamfont: 'Steamfont Mountains', overthere: 'The Overthere', tox: 'Toxxulia Forest', erudnext: 'Erudin', gfaydark: 'Greater Faydark', freporte: 'East Freeport' }
const zoneName = (z: string): string => NAMES[z] ?? z
const from = (start: string, ports?: PortHop[]): SellerTravel => ({ start, adj, open: (z) => adj.has(z), ...(ports === undefined ? {} : { ports }) })
const TOX_PORT: PortHop = { to: 'tox', cost: PORT_COST, port: { spell: 'Tox Gate', how: 'ritual', mark: 'W', to: 'tox', group: false } }

test('the committed Lime Coated Meshing rows are the three the owner could not see', () => {
  assert.deepEqual(LIME.map((r) => r.vendor), ['Rylin Coil', 'Tin Merchant V', 'Bom Knotwood'])
})

test('no zone known: the wiki order, no trips', () => {
  const placed = nearestSellers(LIME, null)
  assert.deepEqual(placed.map((p) => p.row.vendor), ['Rylin Coil', 'Tin Merchant V', 'Bom Knotwood'])
  assert.ok(placed.every((p) => p.trip === null))
})

test('nearest first by zone lines crossed: from Greater Faydark, Steamfont (2), then Ak\'Anon and the Overthere (3 each) in the wiki order', () => {
  const placed = nearestSellers(LIME, from('gfaydark'))
  assert.deepEqual(placed.map((p) => p.row.vendor), ['Bom Knotwood', 'Rylin Coil', 'Tin Merchant V'])
  assert.deepEqual(placed.map((p) => tripText(p.trip, zoneName)), ['2 zones', '3 zones', '3 zones'])
  assert.equal(placed[2].trip?.cost, 3)
})

test('the seller in the character\'s own zone comes first and says so', () => {
  const placed = nearestSellers(LIME, from('akanon'))
  assert.equal(placed[0].row.vendor, 'Rylin Coil')
  assert.equal(tripText(placed[0].trip, zoneName), 'your zone')
  assert.equal(placed[0].trip === null ? '' : tripDetail(placed[0].trip, zoneName), 'Where you stand now.')
})

test('a port the character has replaces a long walk, and the words name its landing', () => {
  const rows: ItemSoldBy[] = [
    { vendor: 'Bom Knotwood', zone: 'Steamfont Mountains' },
    { vendor: 'Jagen Kindlor', zone: 'Erudin' }
  ]
  const walking = nearestSellers(rows, from('freporte'))
  assert.deepEqual(walking.map((p) => p.row.vendor), ['Jagen Kindlor', 'Bom Knotwood'])
  assert.deepEqual(walking.map((p) => tripText(p.trip, zoneName)), ['2 zones', '4 zones'])
  const porting = nearestSellers(rows, from('akanon', [TOX_PORT]))
  // Steamfont is one walk; Erudin is the Tox port and one zone line (3.5), not eight walks
  assert.deepEqual(porting.map((p) => p.row.vendor), ['Bom Knotwood', 'Jagen Kindlor'])
  assert.equal(tripText(porting[1].trip, zoneName), 'port to Toxxulia Forest + 1 zone')
  assert.equal(porting[1].trip === null ? '' : tripDetail(porting[1].trip, zoneName), "From Ak'Anon: Tox Gate to Toxxulia Forest, then Erudin.")
})

test('a seller the map does not place or the route cannot reach comes last, in the wiki order', () => {
  const rows: ItemSoldBy[] = [{ vendor: 'Nobody', zone: 'Nowhere At All' }, { vendor: 'Karey', zone: 'Thurgadin' }, { vendor: 'Rylin Coil', zone: "Ak'Anon" }]
  const placed = nearestSellers(rows, from('steamfont'))
  assert.deepEqual(placed.map((p) => p.row.vendor), ['Rylin Coil', 'Nobody', 'Karey'])
  assert.equal(tripText(placed[1].trip, zoneName), '')
})

test('era: an ItemWhereRowVel row is out of era until Velious; a classic row by its zone stays in', () => {
  const vel: ItemSoldBy = { vendor: 'Chef Kollof', zone: 'Skyshrine', velious: true }
  assert.equal(sellerOutOfEra(vel, null), true)
  assert.equal(sellerOutOfEra(LIME[0], null), false)
  // the mark alone, in a zone the table calls classic, still reads as the page's Velious banner
  assert.equal(sellerOutOfEra({ vendor: 'Someone', zone: 'Western Plains of Karana', velious: true }, null), true)
  // the merchant's own catalog page flagged out of era (no banner to re-read)
  assert.equal(sellerOutOfEra(LIME[0], { name: 'Rylin Coil', page: 'Rylin Coil', outOfEra: true }), true)
})

test('era setting: hidden and counted when on, every row when off', () => {
  // the classic rows only: the Overthere is Kunark, in or out by the date
  const classic = LIME.filter((r) => r.zone !== 'The Overthere')
  const rows: ItemSoldBy[] = [...classic, { vendor: 'Chef Kollof', zone: 'Skyshrine', velious: true }]
  assert.deepEqual(inEraSellers(rows, true, () => null), { kept: classic, outOfEra: 1 })
  assert.deepEqual(inEraSellers(rows, false, () => null), { kept: rows, outOfEra: 0 })
})

test('a (0, 0) position is the page placeholder, not a spot; a stated one is in /loc order', () => {
  assert.equal(sellerLoc({ vendor: 'Qilonie Stosus', zone: 'East Freeport', loc: { y: 0, x: 0 } }), null)
  assert.deepEqual(sellerLoc(LIME[0]), { ns: 1469, ew: -190 })
  assert.deepEqual(sellerLoc({ vendor: 'Praps Gemshard', loc: { y: -250, x: 370, z: -424 } }), { ns: -250, ew: 370, z: -424 })
})
