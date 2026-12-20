// What the Auction House tab's graphs draw (src/shared/auctionGraphs.ts), off the ledger's lines.
// Run: `node --import tsx --test tests/auctionGraphs.test.mts`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bargainsOf, bestSellers, chatWeeks, moneyDays, offersThisWeek } from '../src/shared/auctionGraphs'
import type { LedgerLine } from '../src/shared/auctionLedger'

const line = (day: string, dir: LedgerLine['dir'], more: Partial<LedgerLine> = {}): LedgerLine => ({
  id: `${day}${dir}`,
  src: dir === 'sell' || dir === 'buy' || dir === 'trade' ? 'chat' : 'ah',
  dir,
  day,
  at: '12:00:00',
  item: 'Cloak',
  tier: 0,
  count: 1,
  price: null,
  net: null,
  gross: null,
  who: null,
  msg: null,
  away: false,
  ...more
})
const buy = (item: string, count: number, gross: number): LedgerLine => line('2026-12-11', 'bought', { item, count, gross, price: gross / count, net: -gross })

const rows: LedgerLine[] = [
  line('2026-12-10', 'sold', { net: 950, gross: 1000 }),
  line('2026-12-10', 'sold', { item: null, net: 95, away: true }),
  buy('Bone Chips', 10, 20),
  buy('Bone Chips', 10, 40),
  buy('Gold Ring', 1, 9),
  buy('Nobody Offered', 1, 5),
  line('2026-12-11', 'down'),
  line('2026-12-13', 'sold', { tier: 2, count: 3, net: 190, gross: 200 }),
  line('2026-12-13', 'sell', { price: 99_000 })
]

test('every day from the first trade to today, the empty ones too, and no chat price in any', () => {
  assert.deepEqual(
    moneyDays(rows, '2026-12-14').map((d) => [d.day, d.sold, d.away, d.out, d.total]),
    [
      ['2026-12-10', 950, 95, 0, 1045],
      ['2026-12-11', 0, 0, 74, 971],
      ['2026-12-12', 0, 0, 0, 971],
      ['2026-12-13', 190, 0, 0, 1161],
      ['2026-12-14', 0, 0, 0, 1161]
    ]
  )
  assert.deepEqual(moneyDays([line('2026-12-13', 'sell', { price: 5 })], '2026-12-14'), [])
})

test('what sells, by platinum or by copies, each tier its own', () => {
  assert.deepEqual(bestSellers(rows, 'net'), [{ name: 'Cloak', net: 950, count: 1 }, { name: 'Cloak +2', net: 190, count: 3 }])
  assert.deepEqual(bestSellers(rows, 'count').map((s) => s.name), ['Cloak +2', 'Cloak'])
})

test('purchases against the merchant, and how many have no merchant price to set them against', () => {
  const b = bargainsOf(rows, [{ item: 'bone chips', copper: 3000, ts: 1 }, { item: 'Gold Ring', copper: 6000, ts: 1 }])
  assert.deepEqual(b.items, [
    { name: 'Bone Chips', merchant: 3, paid: 3, count: 20, gain: 0 },
    { name: 'Gold Ring', merchant: 6, paid: 9, count: 1, gain: -3 }
  ])
  assert.deepEqual([b.known, b.under, b.unknown, b.count, b.gain], [3, 1, 1, 21, -3])
})

test('offers by week from Monday, the silent weeks too', () => {
  const offers = [line('2026-11-30', 'sell'), line('2026-12-06', 'buy'), line('2026-12-14', 'trade'), line('2026-12-10', 'sold', { net: 5 })]
  assert.deepEqual(chatWeeks(offers, '2026-12-16'), [
    { day: '2026-11-30', sell: 1, buy: 1, trade: 0 },
    { day: '2026-12-07', sell: 0, buy: 0, trade: 0 },
    { day: '2026-12-14', sell: 0, buy: 0, trade: 1 }
  ])
  assert.deepEqual(chatWeeks([], '2026-12-16'), [])
  assert.equal(offersThisWeek(offers, '2026-12-16'), 1)
})
