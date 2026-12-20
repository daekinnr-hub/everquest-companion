// The Auction House tab's By item list (src/shared/auctionItems.ts): trade chat's own numbers untouched, the player's
// trades and the merchant's price beside them. Run: `node --import tsx --test tests/auctionItems.test.mts`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { AhRow, AuctionHouseSnap } from '../src/shared/auctionHouse'
import { askingRange, itemVerdict, ledgerItem, ownItems, ownPriceText, ownTotals, pickedItem, summarizeAuctionItems, tradedItems, weekAverage, type AuctionShape } from '../src/shared/auctionItems'
import { ledgerLines, ledgerOf, type LedgerQuery } from '../src/shared/auctionLedger'
import { isOwn, offersIn, selectBazaarItems, summarizeBazaarItems, type BazaarItem, type BazaarQuery, type BazaarRow, type BazaarSnap, type OwnTrade } from '../src/shared/bazaar'
import { ownHoursOf } from '../src/shared/bazaarHours'
import { DEFAULT_TIER_RATE } from '../src/shared/bazaarTiers'

const offer = (day: string, item: string, tier: number, prices: number[]): BazaarRow => ({
  day,
  dir: 'sell',
  item,
  tier,
  n: prices.length,
  unpriced: 0,
  min: Math.min(...prices),
  max: Math.max(...prices),
  sum: prices.reduce((a, b) => a + b, 0),
  prices,
  quotes: []
})
const chat: BazaarSnap = { rows: [offer('2026-12-14', 'Cloak', 0, [1000, 1000]), offer('2026-12-15', 'Cloak', 2, [4000]), offer('2026-12-15', 'Rain Caller', 0, [500])] }
const own = (day: string, more: Partial<AhRow>): AhRow => ({ ts: 1, day, at: '21:00:00', kind: 'sale', tier: 0, count: 1, ...more })
const ah: AuctionHouseSnap = {
  rows: [
    own('2026-12-10', { item: 'Cloak', gross: 800, net: 760 }),
    own('2026-12-15', { item: 'Cloak', count: 2, gross: 2000, net: 1900 }),
    own('2026-12-15', { kind: 'buy', item: 'Cloak', tier: 2, gross: 3000, who: 'Leric' }),
    own('2026-12-16', { net: 950, count: undefined, tier: undefined }),
    own('2026-12-16', { kind: 'buy', item: 'Bone Chips', count: 10, gross: 20, at: '02:00:00', who: 'Leric' }),
    own('2026-12-16', { kind: 'down', item: 'Gold Ring', tier: 1 })
  ],
  merchant: [
    { item: 'Cloak +2', copper: 53_569, ts: 1 },
    { item: 'bone chips', copper: 3000, ts: 1 }
  ],
  listed: 0
}
const shape: AuctionShape = { src: 'both', today: '2026-12-16' }
const everything: BazaarQuery = { text: '', dir: 'all', sort: { key: 'item', desc: false } }
const list = (s: Partial<AuctionShape> = {}, q: Partial<BazaarQuery> = {}): BazaarItem[] => selectBazaarItems(summarizeAuctionItems(chat, ah, { ...shape, ...s }), { ...everything, ...q }).items
const keys = (xs: readonly BazaarItem[]): string[] => xs.map((x) => x.key)
const one = (key: string, s: Partial<AuctionShape> = {}): BazaarItem => {
  const x = list(s).find((i) => i.key === key)
  assert.ok(x, key)
  return x
}

test('one row per item and tier from either side, his trades beside the chat prices', () => {
  const rows = list()
  const last = (trades: readonly OwnTrade[] | undefined): number | undefined => trades?.[0]?.price
  assert.deepEqual(
    rows.map((x) => [x.key, x.asking, last(x.own?.sold), last(x.own?.paid), x.own?.merchant]),
    [
      ['Bone Chips|0', null, undefined, 2, 3],
      ['Cloak|0', 1000, 1000, undefined, null],
      ['Cloak|2', 4000, undefined, 3000, 53.569],
      ['Gold Ring|1', null, undefined, undefined, null],
      ['Rain Caller|0', 500, undefined, undefined, null]
    ]
  )
  assert.deepEqual(rows.map(isOwn), [true, true, true, true, false])
  assert.deepEqual(rows.map(offersIn), [0, 2, 1, 0, 1])
})

test('no chat number moves for his own trades being there', () => {
  const alone = summarizeBazaarItems(chat, {}).items.find((x) => x.key === 'Cloak|0')
  for (const k of ['asking', 'askingAvg', 'askingPredicted', 'askingMove', 'sellOffers', 'outliers', 'points'] as const) assert.deepEqual(one('Cloak|0')[k], alone?.[k], k)
})

test('each side alone: only its items, and chat alone is the Bazaar as it was', () => {
  const mine = list({ src: 'ah' })
  assert.deepEqual(keys(mine), ['Bone Chips|0', 'Cloak|0', 'Cloak|2', 'Gold Ring|1'])
  assert.ok(mine.every((x) => x.asking === null))
  assert.deepEqual(summarizeAuctionItems(chat, ah, { ...shape, src: 'chat' }), summarizeBazaarItems(chat, {}))
})

test('what he traded counts in the platinum traded and the last day seen, inside the 30 days', () => {
  assert.equal(one('Cloak|0').volume, 2 * 1000 + 2800)
  assert.equal(one('Cloak|0').lastDay, '2026-12-15')
  assert.equal(one('Cloak|0', { today: '2027-01-12' }).volume, 2 * 1000 + 2000, 'the first sale is 33 days old by then')
})

test('days count back from today, for both sides', () => {
  assert.deepEqual(keys(list({ sinceDays: 1 })), ['Bone Chips|0', 'Gold Ring|1'])
  assert.equal(one('Cloak|0', { sinceDays: 2 }).own?.sold.length, 1)
  assert.equal(one('Cloak|0', { sinceDays: 2 }).sellOffers, 0, 'chat offered it three days ago')
})

test('All tiers as one reads his prices at the asked tier too', () => {
  const at = (priceTier: number): BazaarItem => one('Cloak', { combineTiers: true, priceTier })
  assert.equal(at(2).combined?.rate, 2)
  assert.deepEqual([at(2).own?.sold[0]?.price, at(2).own?.paid[0]?.price], [4000, 3000], 'one sold at 1,000 is worth 4,000 at +2')
  assert.deepEqual([at(2).own?.sold[0]?.each, at(2).own?.merchant], [1000, 53.569])
  assert.deepEqual(at(0).combined?.tiers.map((t) => [t.tier, t.sold, t.paid]), [[0, 1000, null], [2, null, 3000]])
  // A price moved to another tier is an estimate and says so; one he really got or paid does not.
  const moved = at(2)
  assert.deepEqual([moved.own?.sold[0], moved.own?.paid[0]].map((t) => t && ownPriceText(t)), ['≈4,000p', '3,000p'])
  assert.ok(itemVerdict(moved).includes('After the 5% you got ≈3,800p each; a merchant pays 53.6p.'), itemVerdict(moved))
})

test('All tiers as one lists the tiers only he traded, and the items only he did', () => {
  // Chat only ever offered it at +0; he sold a +4, so the slider's tier is worth reading.
  const sold4 = { ...ah, rows: [own('2026-12-15', { item: 'Rain Caller', tier: 4, gross: 900, net: 855 })] }
  const rain = summarizeAuctionItems(chat, sold4, { ...shape, combineTiers: true, priceTier: 4 }).items.find((x) => x.item === 'Rain Caller')
  assert.equal(rain?.combined?.at, 4)
  assert.deepEqual(rain.combined.tiers.map((t) => t.tier), [0, 4])
  assert.equal(rain.own?.sold[0].price, 900)
  // An item chat never offered has no rate of its own.
  assert.equal(one('Bone Chips', { combineTiers: true, priceTier: 4 }).combined?.rate, DEFAULT_TIER_RATE)
})

test('the filters and columns reach his side: direction, price floor, sort', () => {
  assert.deepEqual(keys(list({}, { dir: 'sold' })), ['Cloak|0'])
  assert.deepEqual(keys(list({}, { dir: 'bought' })), ['Bone Chips|0', 'Cloak|2'])
  assert.deepEqual(keys(list({}, { dir: 'down' })), ['Gold Ring|1'])
  assert.deepEqual(keys(list({ src: 'ah' }, { minPrice: 100 })), ['Cloak|0', 'Cloak|2'])
  assert.deepEqual(keys(list({}, { sort: { key: 'paid', desc: true } })).slice(0, 2), ['Cloak|2', 'Bone Chips|0'])
  assert.deepEqual(keys(list({}, { sort: { key: 'merchant', desc: false } })).slice(0, 2), ['Bone Chips|0', 'Cloak|2'])
  assert.equal(keys(list({}, { sort: { key: 'src', desc: false } })).at(-1), 'Rain Caller|0')
})

test('every item he traded, a taken down listing included, for Hide No Drop to leave alone', () => {
  assert.deepEqual([...ownItems(ah)], ['Cloak', 'Bone Chips', 'Gold Ring'])
  assert.equal(ownItems(null).size, 0)
})

test('a name in the ledger opens its item, whatever the By item list makes of the same filters', () => {
  // Asked at 5p in chat today, and he sold one for 1,000p: at 1K and up the ledger has his sale, By item has no row.
  const cheap: BazaarSnap = { rows: [offer('2026-12-16', 'Cloak', 0, [5]), offer('2026-12-16', 'Cloak', 2, [9000])] }
  const all = summarizeAuctionItems(cheap, ah, shape).items
  const asked = { text: '', dir: 'all' as const, minPrice: 1000 }
  const q: LedgerQuery = { ...asked, src: 'both', days: 0, today: '2026-12-16', asksItem: false }
  const rows = ledgerOf(ledgerLines(ah, cheap), q).rows
  const listed = selectBazaarItems({ items: all, days: 1, offers: 2, lastDay: '2026-12-16' }, { ...everything, ...asked }).items
  assert.deepEqual(keys(listed), ['Cloak|2'])
  assert.ok(rows.some((r) => r.item === 'Cloak' && r.tier === 0))
  assert.equal(ledgerItem(all, rows, 'Cloak|0')?.key, 'Cloak|0', 'not the +2 the list has')
  assert.equal(ledgerItem(all, rows, 'Bone Chips|0'), null, 'an item with no line listed closes')
  assert.equal(ledgerItem(all, rows, null), null)
  assert.equal(pickedItem(all, 'Cloak|7')?.item, 'Cloak', 'All tiers as one was switched')
})

test('a purchase with no payment line is never shown as paid 0p', () => {
  const unknown = { ...ah, rows: [own('2026-12-15', { kind: 'buy', item: 'Cloak', who: 'Leric' })] }
  for (const combineTiers of [false, true]) {
    const x = summarizeAuctionItems(chat, unknown, { ...shape, combineTiers }).items.find((i) => i.item === 'Cloak')
    assert.deepEqual(x?.own?.paid, [])
    assert.ok((x.combined?.tiers ?? []).every((t) => t.paid === null))
    assert.equal(itemVerdict(x), '')
  }
})

test('the panel: the week by copies sold, the totals, the range, and the sentences', () => {
  const cloak = one('Cloak|0')
  assert.equal(weekAverage(cloak.own?.sold ?? [], '2026-12-16'), 2800 / 3)
  assert.equal(weekAverage(cloak.own?.sold ?? [], '2026-12-17'), 1000, 'the first is a week old')
  assert.equal(weekAverage([], '2026-12-16'), null)
  assert.deepEqual(ownTotals(cloak.own), { sold: 3, soldNet: 2660, bought: 0, boughtFor: 0 })
  assert.deepEqual(askingRange(cloak), [1000, 1000])
  assert.equal(itemVerdict(cloak), 'Your last sale, 1,000p, was the same as what trade chat asks (1k).')
  assert.equal(itemVerdict(one('Cloak|2')), 'You last paid 3,000p; trade chat asks 4k and a merchant pays 53.6p.')
  assert.deepEqual([itemVerdict(one('Gold Ring|1')), askingRange(one('Gold Ring|1'))], ['', null])
})

test('his trades land in their own four hours', () => {
  const hours = ownHoursOf(one('Cloak|0'))
  assert.deepEqual(hours[5].sold, { median: 900, n: 2 })
  assert.deepEqual(hours[0], { sold: { median: null, n: 0 }, paid: { median: null, n: 0 } })
})

test("the item names asked about are both sides', once each", () => {
  assert.deepEqual(tradedItems(chat, ah), ['Cloak', 'Rain Caller', 'Bone Chips', 'Gold Ring'])
  assert.deepEqual(tradedItems(null, null), [])
})
