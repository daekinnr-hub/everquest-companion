// The Inventory tab's four price columns (src/shared/itemPrice.ts; owner 2026-12-17: "VENDOR | WIKI | BAZAAR |
// Manual"): each column's price for one from its own source, the log's sales and merchant prices by item, and the typed
// price kept in the Auction House watchlist.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { AuctionHouseSnap } from '../src/shared/auctionHouse'
import { EMPTY_WATCHLIST, findWatch, normalizeBazaarWatchlist, setWatch } from '../src/shared/bazaarWatch'
import { logPrices, NO_PRICE_FACTS, priceCell, priceEach, priceKey, priceTitle, typedPrice, vendorCopper, withTypedPrice, type PriceFacts } from '../src/shared/itemPrice'

const sale = (each: number, day = '2026-12-12', count = 1) => ({ day, at: '16:04:43', each, count })
const facts = (f: Partial<PriceFacts>): PriceFacts => ({ ...NO_PRICE_FACTS, ...f })
const DAY = new Date(2026, 11, 10, 12).getTime()
const paid = (copper: number, ts = DAY, count?: number) => ({ copper, ts, ...(count === undefined ? {} : { count }) })
const all = (f: PriceFacts) => [priceEach(f, 'vendor'), priceEach(f, 'wiki'), priceEach(f, 'bazaar'), priceEach(f, 'manual')]

test('Manual is the typed price, and no other column takes it', () => {
  const f = facts({ typed: 50, sales: [sale(900)], vendor: { offered: paid(2_000_000) }, wiki: 3000 })
  assert.deepEqual(all(f), [2000, 3, 900, 50])
  assert.deepEqual(all(facts({ typed: 50 })), [null, null, null, 50])
  assert.equal(priceEach(facts({ typed: 0 }), 'manual'), null)
})

test('Vendor is the highest of what a merchant paid and offered for one, both ways', () => {
  assert.equal(priceEach(facts({ vendor: { sold: paid(4000, DAY, 3), offered: paid(2500) } }), 'vendor'), 4, 'the sale is higher')
  assert.equal(priceEach(facts({ vendor: { sold: paid(4000, DAY, 1), offered: paid(5250) } }), 'vendor'), 5.25, 'the offer is higher')
  assert.equal(priceEach(facts({ vendor: { sold: paid(14) } }), 'vendor'), 0.014, 'a sale alone')
  assert.equal(priceEach(facts({ vendor: { offered: paid(0) } }), 'vendor'), null, 'an offer of nothing is no price')
  assert.equal(vendorCopper(null), null)
})

test('Vendor across several of each: the highest sale and offer over the whole log, joined across logs', () => {
  const ah: AuctionHouseSnap = {
    listed: 0,
    rows: [],
    merchant: [{ item: 'Rusty Axe', copper: 1000, ts: 9 }, { item: 'Pearl', copper: 3906, ts: 8 }],
    vendor: [
      { item: 'Rusty Axe', offered: paid(5000, 1), sold: paid(3000, 2, 1) },
      { item: 'rusty axe', offered: paid(4000, 3), sold: paid(4500, 4, 1) },
      { item: 'Bone Chips', sold: paid(10, 5, 20) }
    ]
  }
  const lp = logPrices(ah)
  assert.deepEqual(lp.vendor.get(priceKey('Rusty Axe')), { offered: paid(5000, 1), sold: paid(4500, 4, 1) })
  assert.equal(priceEach(facts({ vendor: lp.vendor.get(priceKey('Rusty Axe')) ?? null }), 'vendor'), 5)
  assert.deepEqual(lp.vendor.get(priceKey('Pearl')), { offered: { copper: 3906, ts: 8 } }, "a merchant's latest offer stands in where vendor has none")
  assert.equal(priceEach(facts({ vendor: lp.vendor.get(priceKey('Bone Chips')) ?? null }), 'vendor'), 0.01)
})

test('Auction House sales never set the Vendor price; they are Bazaar, his newest sale for one', () => {
  const f = facts({ sales: [sale(900), sale(2000)] })
  assert.deepEqual(all(f), [null, null, 900, null])
  assert.equal(priceEach(facts({ sales: [sale(9000)], vendor: { offered: paid(5000) } }), 'vendor'), 5)
})

test('Wiki is the merchant value whatever else is known; absolutely nothing is no price', () => {
  assert.equal(priceEach(facts({ wiki: 195, vendor: { offered: paid(5000) } }), 'wiki'), 0.195)
  assert.equal(priceEach(facts({ wiki: 0 }), 'wiki'), null)
  assert.deepEqual(all(NO_PRICE_FACTS), [null, null, null, null], 'nothing known, nothing drawn')
})

test("the log's own Auction House sales (newest first, for one), keyed by name and tier", () => {
  const ah: AuctionHouseSnap = {
    listed: 0,
    rows: [
      { ts: 1, day: '2026-12-10', at: '20:35:37', kind: 'sale', item: "Mrylokar's Greaves", tier: 2, count: 1, gross: 1000, net: 950 },
      { ts: 2, day: '2026-12-12', at: '16:04:43', kind: 'sale', item: 'Spell: Aegis of Ro', tier: 0, count: 18, gross: 1350, net: 1282 },
      { ts: 3, day: '2026-12-13', at: '10:00:00', kind: 'sale', item: 'Spell: Aegis of Ro', tier: 0, count: 1, gross: 80, net: 76 },
      { ts: 4, day: '2026-12-13', at: '10:00:00', kind: 'sale', net: 95 },
      { ts: 5, day: '2026-12-13', at: '11:00:00', kind: 'buy', item: 'Bone Chips', tier: 0, count: 1, gross: 5 }
    ],
    merchant: []
  }
  const lp = logPrices(ah)
  assert.deepEqual(
    lp.sales.get(priceKey('Spell: Aegis of Ro'))?.map((s) => s.each),
    [80, 75]
  )
  assert.equal(lp.sales.get(priceKey("Mrylokar's Greaves +2"))?.[0].each, 1000)
  assert.equal(lp.sales.has(priceKey('Bone Chips')), false, 'a purchase is not a sale')
  assert.equal(lp.vendor.size, 0)
  assert.equal(priceKey('Gold Ring +0'), priceKey('gold ring'))
})

test('a typed price round-trips through the watchlist, on the tier it was typed for', () => {
  const one = withTypedPrice(EMPTY_WATCHLIST, 'Crown of Rile +4', 2500)
  const stored = normalizeBazaarWatchlist(JSON.parse(JSON.stringify(one)))
  assert.equal(typedPrice(stored, 'Crown of Rile +4'), 2500)
  assert.equal(typedPrice(stored, 'Crown of Rile'), null, 'another tier is not priced')
  const w = findWatch(stored, 'Crown of Rile', 4)
  assert.deepEqual([w?.wts, w?.wtb], [false, false], 'a new watch alerts on nothing')
  const off = withTypedPrice(stored, 'Crown of Rile +4', null)
  assert.equal(typedPrice(off, 'Crown of Rile +4'), null)
  assert.equal(off.entries.length, 1, 'taking the price off keeps the watch')
  assert.equal(withTypedPrice(EMPTY_WATCHLIST, 'Bone Chips', null), EMPTY_WATCHLIST)
})

test('a typed price keeps the watch it lands on, alerts and all', () => {
  const list = setWatch(EMPTY_WATCHLIST, { item: 'Gold Ring', tier: null, wts: true, wtb: false, wtsMax: 40, wtsShare: null, wtbMin: null })
  const priced = withTypedPrice(list, 'Gold Ring', 60)
  assert.deepEqual(priced.entries, [{ item: 'Gold Ring', tier: null, wts: true, wtb: false, wtsMax: 40, wtsShare: null, wtbMin: null, price: 60 }])
})

test('the cells and their hovers: the number for one, where it came from, the stack', () => {
  const f = facts({
    typed: 2500,
    sales: [sale(1350, '2026-12-12', 18), sale(900, '2026-12-01')],
    vendor: { sold: paid(4000, DAY, 3), offered: paid(5250, DAY) },
    wiki: 195
  })
  assert.deepEqual([priceCell(f, 'vendor'), priceCell(f, 'wiki'), priceCell(f, 'bazaar'), priceCell(f, 'manual')], ['5.3p', '0.2p', '1,350p', '2,500p'])
  assert.equal(priceCell(NO_PRICE_FACTS, 'vendor'), '')
  assert.equal(
    priceTitle(f, 'vendor', 20),
    ['Most a merchant paid you for one: 4p (2026-12-10, 3 sold)', 'Most a merchant offered for one: 5.3p (2026-12-10)', '20 of them: 105p'].join('\n')
  )
  assert.equal(priceTitle(f, 'wiki', 1), 'Wiki merchant value: 1g 9s 5c')
  assert.equal(priceTitle(facts({ wiki: 0 }), 'wiki', 1), 'Wiki merchant value: absolutely nothing')
  assert.equal(
    priceTitle(f, 'bazaar', 2),
    ['Your Auction House sales, for one (2 sales, 900p to 1,350p):', '2026-12-12: 18 at 1,350p each', '2026-12-01: 1 at 900p each', '2 of them: 2,700p'].join('\n')
  )
  assert.equal(priceTitle(f, 'manual', 1), 'Your price for one: 2,500p. Click to change it')
  assert.equal(priceTitle(NO_PRICE_FACTS, 'manual', 5), 'No price of your own. Click to type one')
  assert.equal(priceTitle(NO_PRICE_FACTS, 'vendor', 5), 'No merchant has paid or offered anything for it in your log')
  const many = facts({ sales: Array.from({ length: 8 }, () => sale(10)) })
  assert.ok(priceTitle(many, 'bazaar', 1).endsWith('and 2 more'))
})
