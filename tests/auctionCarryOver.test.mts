// The Bazaar tab became the Auction House tab (owner, 2026-12-16: everything the Bazaar does stays). What a player had
// saved under the old one, in the shapes it was stored in, read by the new one: pinned searches, watches, remembered
// sorts, and the prices kept since August. Run: `node --import tsx --test tests/auctionCarryOver.test.mts`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summarizeAuctionItems } from '../src/shared/auctionItems'
import { DEFAULT_LEDGER_SORT, ledgerLines } from '../src/shared/auctionLedger'
import { selectBazaarItems, summarizeBazaar, type BazaarRow, type BazaarSnap } from '../src/shared/bazaar'
import { bazaarSearchLabel, normalizeBazaarSavedSearch } from '../src/shared/bazaarSavedSearch'
import { findWatch, normalizeBazaarWatchlist, rowWatchChip } from '../src/shared/bazaarWatch'
import { mergeModule } from '../src/shared/logArchive/mergeRules'
import { OVERVIEW_LAYOUT_VERSION, normalizeOverviewLayout } from '../src/shared/overviewLayout'
import { TABLE_SORT_KEYS, sanitizeColumnSortOrNone } from '../src/shared/tableSort'

/** A pinned search exactly as 0.1.77 stored it: no side, class or item type. */
const PINNED = {
  title: '',
  text: 'rapier',
  dir: 'sell',
  show: 'watched',
  minPrice: 1000,
  hideNoTrade: false,
  combineTiers: true,
  priceTier: 6,
  sinceDays: 15,
  tradeskill: 'Tailoring',
  quest: 'Ring',
  ignoreOutliers: false,
  sort: { key: 'asking', desc: false },
  rows: 8
}
const READ = { ...PINNED, src: 'chat', cls: '', kind: '' }

test('a pinned search keeps every field, and goes on reading trade chat only', () => {
  assert.deepEqual(normalizeBazaarSavedSearch(PINNED), READ)
  const entry = { id: 'bazaar-k3f9', type: 'bazaar', on: true, width: 3 }
  const layout = normalizeOverviewLayout({ version: OVERVIEW_LAYOUT_VERSION, widgets: [{ id: 'coin', on: true, width: 2 }, { ...entry, settings: PINNED }] })
  assert.deepEqual(layout.widgets.find((w) => w.id === entry.id), { ...entry, settings: READ })
  assert.equal(bazaarSearchLabel(normalizeBazaarSavedSearch({ ...PINNED, title: 'My rapier' })), 'My rapier')
  // Stored again, it still says which side it reads.
  assert.equal(normalizeBazaarSavedSearch(JSON.parse(JSON.stringify(normalizeBazaarSavedSearch(PINNED)))).src, 'chat')
})

test('every watch keeps its boxes and prices, and chips the same rows', () => {
  const stored = {
    entries: [
      { item: 'Fine Steel Rapier', tier: 4, wts: true, wtb: false, wtsMax: 12_500, wtsShare: 0.8, wtbMin: null },
      { item: 'Cloak', tier: null, wts: false, wtb: true, wtsMax: null, wtsShare: null, wtbMin: 3000 }
    ]
  }
  const list = normalizeBazaarWatchlist(stored)
  assert.deepEqual(list.entries, stored.entries)
  assert.equal(findWatch(list, 'Fine Steel Rapier', 4)?.wtsMax, 12_500)
  assert.notEqual(rowWatchChip(list, 'Cloak', 2), null)
})

test('the remembered sorts stay under their keys; a column that went reads as newest first', () => {
  assert.equal(TABLE_SORT_KEYS.bazaarOffers, 'eq.bazaar.offers.sort')
  assert.equal(TABLE_SORT_KEYS.bazaarQuotes, 'eq.bazaar.quotes.sort')
  assert.equal(TABLE_SORT_KEYS.bazaarTiers, 'eq.bazaar.tiers.sort')
  const ledgerKeys = ['when', 'item', 'count', 'src', 'dir', 'price', 'net', 'who'] as const
  for (const key of ['when', 'who', 'dir', 'item', 'price'] as const) {
    assert.deepEqual(sanitizeColumnSortOrNone<(typeof ledgerKeys)[number]>({ key, dir: 'asc' }, ledgerKeys, null), { key, dir: 'asc' })
  }
  assert.deepEqual(sanitizeColumnSortOrNone({ key: 'msg', dir: 'asc' }, ['when', 'item'], { key: 'when', dir: 'desc' }), DEFAULT_LEDGER_SORT)
})

test('the prices kept since August read the same, rows from before the list of prices and quotes included', () => {
  const august: BazaarRow = { day: '2026-08-12', dir: 'sell', item: 'Cloak', tier: 0, n: 2, unpriced: 1, min: 900, max: 1100, sum: 2000 }
  const december: BazaarRow = {
    day: '2026-12-15',
    dir: 'buy',
    item: 'Cloak',
    tier: 0,
    n: 1,
    unpriced: 0,
    min: 800,
    max: 800,
    sum: 800,
    prices: [800],
    quotes: [{ at: '10:00:00', who: 'Leric', price: 800, msg: 'WTB Cloak 800' }]
  }
  const snap = mergeModule('bazaar', [{ rows: [august] }], { rows: [december], live: [] }).state as BazaarSnap
  const query = { text: '', dir: 'all' as const, sort: { key: 'item' as const, desc: false } }
  const before = summarizeBazaar(snap, query)
  const after = selectBazaarItems(summarizeAuctionItems(snap, { rows: [], merchant: [], listed: 0 }, { src: 'both', today: '2026-12-16' }), query)
  assert.deepEqual([after.days, after.offers, after.lastDay], [before.days, before.offers, before.lastDay])
  const same = ['asking', 'offered', 'askingAvg', 'askingPredicted', 'sellOffers', 'buyOffers', 'volume', 'lastDay', 'points', 'quotes'] as const
  for (const k of same) assert.deepEqual(after.items[0][k], before.items[0][k], k)
  assert.equal(ledgerLines(null, snap).length, 1, 'the ledger lists the offers that were kept as said')
})
