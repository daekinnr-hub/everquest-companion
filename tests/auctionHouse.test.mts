// The `auctionHouse` module across an archived log and the live one (src/shared/auctionHouse.ts), and the price a
// sale made while away was listed at. What the module reads off each line is pinned by the engine's own test
// (engine/crates/fold/tests/auction_house_lines.rs). Run: `node --import tsx --test tests/auctionHouse.test.mts`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { listedPriceOf, mergeAuctionHouse, mergeVendor, type AhRow, type AuctionHouseSnap } from '../src/shared/auctionHouse'
import { CAPTURED_MODULES } from '../src/shared/logArchive/modules'
import { mergeModule } from '../src/shared/logArchive/mergeRules'

const sale = (ts: number, net: number, more: Partial<AhRow> = {}): AhRow => ({ ts, day: '2026-12-12', at: '16:04:43', kind: 'sale', item: 'Spell: Malo', tier: 0, count: 1, gross: listedPriceOf(net), net, ...more })
const away = (ts: number, net: number): AhRow => ({ ts, day: '2026-12-13', at: '10:00:00', kind: 'sale', net, paid: ts })
const snap = (rows: AhRow[], more: Partial<AuctionHouseSnap> = {}): AuctionHouseSnap => ({ rows, merchant: [], listed: 0, ...more })

test('the listed price is worked out from the money, at the amounts the log printed both of', () => {
  for (const [gross, net] of [[75, 71], [100, 95], [375, 356], [1350, 1282], [10_000, 9500]]) assert.equal(listedPriceOf(net), gross)
})

test('money picked up in the next log settles the sale the archived one saw, once', () => {
  const older = snap([sale(1, 95), sale(2, 95), sale(3, 71, { paid: 4 }), sale(4, 190, { sentTo: 'Soandso' })])
  const newer = snap([away(10, 95), away(11, 71), away(12, 190), sale(13, 475)])
  const merged = mergeAuctionHouse(older, newer)
  assert.deepEqual(
    merged?.rows.map((r) => [r.ts, r.net, r.paid, r.item !== undefined]),
    [
      [1, 95, 10, true],
      [2, 95, undefined, true],
      [3, 71, 4, true],
      [4, 190, undefined, true],
      [11, 71, 11, false],
      [12, 190, 12, false],
      [13, 475, undefined, true]
    ]
  )
  assert.equal(older.rows[0].paid, undefined, 'the archived state itself is not changed')
})

test('the newest merchant price per name wins, and the listed counts add up', () => {
  const older = snap([], { merchant: [{ item: 'Gold Ring', copper: 6000, ts: 5 }, { item: 'Rat Ear', copper: 3, ts: 1 }], listed: 4 })
  const newer = snap([], { merchant: [{ item: 'gold ring', copper: 6500, ts: 9 }], listed: 2 })
  const merged = mergeAuctionHouse(older, newer)
  assert.deepEqual(merged?.merchant.map((m) => [m.item, m.copper]), [['gold ring', 6500], ['Rat Ear', 3]])
  assert.equal(merged.listed, 6)
})

test('an archive captures the module and joins it to the live log; anything else is left out', () => {
  assert.ok(CAPTURED_MODULES.includes('auctionHouse'))
  const live = snap([away(10, 95)])
  assert.equal((mergeModule('auctionHouse', [snap([sale(1, 95)])], live).state as AuctionHouseSnap).rows.length, 1)
  assert.equal(mergeAuctionHouse({}, live), null)
  assert.equal(mergeAuctionHouse([], live), null)
})

test('vendor prices join across logs: each item keeps its highest offer and highest sale for one, an old archive none', () => {
  const older = snap([], { vendor: [{ item: 'Rusty Axe', offered: { copper: 5000, ts: 1 }, sold: { copper: 2000, ts: 1, count: 1 } }, { item: 'Pearl', offered: { copper: 3906, ts: 2 } }] })
  const newer = snap([], { vendor: [{ item: 'rusty axe', offered: { copper: 3000, ts: 9 }, sold: { copper: 3000, ts: 9, count: 1 } }] })
  const merged = mergeAuctionHouse(older, newer)
  assert.deepEqual(merged?.vendor, [
    { item: 'Rusty Axe', offered: { copper: 5000, ts: 1 }, sold: { copper: 3000, ts: 9, count: 1 } },
    { item: 'Pearl', offered: { copper: 3906, ts: 2 } }
  ])
  assert.deepEqual(mergeAuctionHouse(snap([]), newer)?.vendor, newer.vendor, 'an archive folded before the field joins as none')
  assert.deepEqual(mergeVendor([{ item: 'A', offered: { copper: 5, ts: 1 } }], [{ item: 'a', offered: { copper: 5, ts: 4 } }]), [{ item: 'A', offered: { copper: 5, ts: 4 } }], 'a tie keeps the newer date')
})
