// The Auction House tab's one ledger (src/shared/auctionLedger.ts): the player's own trades and trade chat's offers in
// one list, with money that only his own trades can move. Run: `node --import tsx --test tests/auctionLedger.test.mts`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { AhRow, AuctionHouseSnap } from '../src/shared/auctionHouse'
import {
  AWAY_SALE,
  DEFAULT_LEDGER_SORT,
  awaySales,
  coinText,
  dirUnder,
  itemLines,
  ledgerBy,
  ledgerCsv,
  ledgerDirsOf,
  ledgerLines,
  ledgerOf,
  ledgerPeople,
  ledgerTotals,
  signedCoin,
  sortLedger,
  type Ledger,
  type LedgerQuery,
  type LedgerRow,
  type LedgerSortKey
} from '../src/shared/auctionLedger'
import type { BazaarSnap } from '../src/shared/bazaar'

const own = (at: string, more: Partial<AhRow>): AhRow => ({ ts: Date.parse(`${at.replace(' ', 'T')}Z`), day: at.slice(0, 10), at: at.slice(11), kind: 'sale', ...more })

const ah: AuctionHouseSnap = {
  rows: [
    own('2026-12-10 17:54:27', { kind: 'buy', item: 'Spell: Manastorm', tier: 0, count: 4, gross: 80, who: 'Leric' }),
    own('2026-12-12 16:04:43', { item: 'Spell: Aegis of Ro', tier: 0, count: 18, gross: 1350, net: 1282, paid: 1 }),
    own('2026-12-13 10:00:00', { net: 950, paid: 1 }),
    own('2026-12-15 20:04:55', { kind: 'down', item: 'Cobalt Gauntlets', tier: 1, count: 1 }),
    own('2026-12-16 00:19:45', { item: 'Cobalt Gauntlets', tier: 1, count: 1, gross: 100, net: 95 })
  ],
  merchant: [],
  listed: 3
}
const chat: BazaarSnap = {
  rows: [
    {
      day: '2026-12-12',
      dir: 'sell',
      item: 'Cobalt Gauntlets',
      tier: 1,
      n: 1,
      unpriced: 1,
      min: 20_000,
      max: 20_000,
      sum: 20_000,
      prices: [20_000],
      quotes: [
        { at: '16:04:43', who: 'Aaron', price: 20_000, msg: 'WTS Cobalt Gauntlets +1 20k' },
        { at: '18:00:00', who: 'Leric', price: null, msg: '=WTS Cobalt Gauntlets +1, "pst"' }
      ]
    }
  ]
}
const all: LedgerQuery = { src: 'both', dir: 'all', days: 0, today: '2026-12-16', minPrice: 0, text: '', asksItem: false }
const lines = ledgerLines(ah, chat)
const ledger = (q: Partial<LedgerQuery> = {}): Ledger => ledgerOf(lines, { ...all, ...q })

test('both sides in one list, oldest first, his own before a chat line of the same second', () => {
  assert.deepEqual(
    lines.map((r) => [r.src, r.dir, r.item, r.price, r.net]),
    [
      ['ah', 'bought', 'Spell: Manastorm', 20, -80],
      ['ah', 'sold', 'Spell: Aegis of Ro', 75, 1282],
      ['chat', 'sell', 'Cobalt Gauntlets', 20_000, null],
      ['chat', 'sell', 'Cobalt Gauntlets', null, null],
      ['ah', 'sold', null, 1000, 950],
      ['ah', 'down', 'Cobalt Gauntlets', null, null],
      ['ah', 'sold', 'Cobalt Gauntlets', 100, 95]
    ]
  )
  assert.equal(new Set(lines.map((r) => r.id)).size, lines.length, 'every line has an id of its own')
  assert.deepEqual(ledgerLines(null, null), [])
})

test('the running total and the tiles move on his own money alone, never on what chat asked', () => {
  const l = ledger()
  assert.deepEqual(l.rows.map((r) => r.balance), [-80, 1202, null, null, 2152, null, 2247])
  assert.deepEqual(ledgerTotals(l.rows), { in: 2327, out: 80, commission: 123, sales: 3, purchases: 1, bought: 4, offers: 2 })
  assert.deepEqual(ledgerTotals(ledger({ src: 'chat' }).rows), { in: 0, out: 0, commission: 0, sales: 0, purchases: 0, bought: 0, offers: 2 })
})

test('a purchase whose payment line is missing is a purchase of unknown price, not a free one', () => {
  const snap = { ...ah, rows: [own('2026-12-10 17:54:27', { kind: 'buy', item: 'Bone Chips', tier: 0, count: 2, who: 'Leric' })] }
  const l = ledgerOf(ledgerLines(snap, null), all)
  assert.deepEqual([l.rows[0].price, l.rows[0].net, l.rows[0].balance], [null, null, null])
  assert.equal(ledgerTotals(l.rows).purchases, 1)
})

test('side, direction, days and price each narrow it; the running total is over what is left', () => {
  assert.equal(ledger({ src: 'ah' }).rows.length, 5)
  assert.deepEqual(ledger({ dir: 'bought' }).rows.map((r) => r.balance), [-80])
  assert.deepEqual(ledger({ days: 1 }).rows.map((r) => r.day), ['2026-12-16'], 'one day is today')
  assert.deepEqual(ledger({ days: 2 }).rows.map((r) => r.day), ['2026-12-15', '2026-12-16'])
  assert.deepEqual(ledger({ minPrice: 100 }).rows.map((r) => r.price), [20_000, 1000, 100], 'at that much for one')
})

test('a filter on what the item is leaves the nameless sales out and says how many and how much', () => {
  for (const q of [{ text: 'gauntlets' }, { asksItem: true, itemKept: (i: string) => i === 'Cobalt Gauntlets' }]) {
    const l = ledger(q)
    assert.deepEqual([l.rows.length, l.leftOut, l.leftOutNet], [4, 1, 950])
    assert.equal(awaySales(l), 1)
  }
  const shown = ledger({ itemKept: (i) => i !== 'Spell: Manastorm' })
  assert.deepEqual([shown.leftOut, awaySales(shown)], [0, 1], 'hiding No Drop asks nothing of them')
  assert.equal(ledger({ dir: 'bought', text: 'mana' }).leftOut, 0, 'nor does a filter they fail anyway')
})

test('every column sorts both ways, a line with nothing in it last', () => {
  const order = (key: LedgerSortKey, dir: 'asc' | 'desc'): LedgerRow[] => sortLedger(ledger().rows, { key, dir })
  assert.equal(sortLedger(ledger().rows, DEFAULT_LEDGER_SORT)[0].day, '2026-12-16')
  assert.deepEqual(order('price', 'desc').map((r) => r.price), [20_000, 1000, 100, 75, 20, null, null])
  assert.deepEqual(order('net', 'asc').map((r) => r.net), [-80, 95, 950, 1282, null, null, null])
  assert.equal(order('item', 'asc').at(-1)?.item, null)
  assert.equal(order('item', 'desc').at(-1)?.item, null)
  assert.deepEqual(order('src', 'asc').map((r) => r.src).slice(0, 5), ['ah', 'ah', 'ah', 'ah', 'ah'])
  assert.equal(order('dir', 'asc')[0].dir, 'bought')
  assert.equal(order('who', 'asc')[0].who, 'Aaron')
  assert.equal(order('count', 'desc')[0].count, 18)
})

test('the Who list names everyone once, busiest first, sellers he bought from included', () => {
  assert.deepEqual(ledgerPeople(ledger().rows), ['Leric', 'Aaron'])
  assert.deepEqual(ledgerBy(ledger().rows, 'Leric').map((r) => r.dir), ['bought', 'sell'])
  assert.equal(ledgerBy(ledger().rows, null).length, 7)
})

test('one item: its own lines, at its tier or at every tier', () => {
  const q = { src: 'both' as const, days: 0, today: '2026-12-16' }
  assert.deepEqual(itemLines(lines, 'Cobalt Gauntlets', 1, q).map((r) => r.dir), ['sell', 'sell', 'down', 'sold'])
  assert.equal(itemLines(lines, 'Cobalt Gauntlets', 0, q).length, 0)
  assert.equal(itemLines(lines, 'Cobalt Gauntlets', null, { ...q, src: 'ah' }).length, 2)
})

test('the directions follow the side; one the new side lacks goes back to All', () => {
  assert.deepEqual(ledgerDirsOf('chat').map((d) => d.label), ['Selling', 'Buying', 'Trading'])
  assert.equal(ledgerDirsOf('both').length, 6)
  assert.equal(dirUnder('sold', 'chat'), 'all')
  assert.equal(dirUnder('sold', 'both'), 'sold')
  assert.equal(dirUnder('all', 'ah'), 'all')
})

test('the CSV opens in Excel, with nothing a chat line says read as a formula, and no price for one where the count is not known', () => {
  const csv = ledgerCsv(ledger().rows)
  assert.equal(csv.charCodeAt(0), 0xfeff)
  assert.deepEqual(csv.slice(1).split('\r\n'), [
    'Date,Time,Type,Direction,Item,Tier,Count,Price each (plat),Total (plat),Who,Message',
    '2026-12-10,17:54:27,Auction House,Purchase,Spell: Manastorm,0,4,20,-80,Leric,',
    '2026-12-12,16:04:43,Auction House,Sale,Spell: Aegis of Ro,0,18,75,1282,,',
    '2026-12-12,16:04:43,Trade chat,Selling,Cobalt Gauntlets,1,,20000,,Aaron,WTS Cobalt Gauntlets +1 20k',
    '2026-12-12,18:00:00,Trade chat,Selling,Cobalt Gauntlets,1,,,,Leric,"\'=WTS Cobalt Gauntlets +1, ""pst"""',
    `2026-12-13,10:00:00,Auction House,Sale,${AWAY_SALE},0,,,950,,`,
    '2026-12-15,20:04:55,Auction House,Taken down,Cobalt Gauntlets,1,1,,,,',
    '2026-12-16,00:19:45,Auction House,Sale,Cobalt Gauntlets,1,1,100,95,,',
    ''
  ])
})

test('his money is written in full, with its sign', () => {
  assert.equal(coinText(270_363), '270,363p')
  assert.equal(coinText(53.569), '53.6p')
  assert.equal(coinText(0.003), '3c')
  assert.deepEqual([950, -80, 0].map(signedCoin), ['+950p', '-80p', '0p'])
})
