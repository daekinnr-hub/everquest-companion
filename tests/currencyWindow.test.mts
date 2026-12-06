// The Currencies table (owner, 2026-12-06: "we add currencies tab to the loot ... everything that normally shows up in
// the currencies tab, and also, class/race/reincarnation tokens"; void motes "based on completing the weekly raids (3
// max per week)"): shared/currencyWindow.ts. Numbers from the owner's own window and log that day (MEASURED.md).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CURRENCY_WINDOW, currencyRows, VOID_MOTE, type CurrencyInputs } from '../src/shared/currencyWindow'
import { itemCountKey } from '../src/renderer/src/lib/itemName'

const T = 1_765_000_000_000
const H = 3_600_000
const base: CurrencyInputs = { screen: {}, runes: {}, exported: null, voidGiven: [], weekStart: T }
const rows = (x: Partial<CurrencyInputs>) => currencyRows({ ...base, ...x }, itemCountKey)
const row = (x: Partial<CurrencyInputs>, item: string) => rows(x).find((r) => r.item === item)

test('the window lists 15 runes, 10 motes, 10 fragments, reclamation tokens and delivery vouchers', () => {
  assert.equal(CURRENCY_WINDOW.length, 37)
  assert.equal(CURRENCY_WINDOW.filter((c) => c.group === 'rune').length, 15)
  assert.ok(CURRENCY_WINDOW.some((c) => c.shown === 'Motes of Potential' && c.item === 'Mote of Potential'))
  assert.ok(CURRENCY_WINDOW.some((c) => c.shown === 'Fragments of Infinitesimal Potential'))
})

test('a mote no read has seen is unknown, never a log guess (0.1.65 said 1,057, the game 0)', () => {
  const r = row({}, 'Mote of Major Potential')
  assert.equal(r?.count, null)
  assert.equal(r?.source, 'unknown')
})

test('a rune with no read is the ledger: looted less handed in', () => {
  const r = row({ runes: { 'wind rune caza': { held: 9, moves: [{ ts: T, n: 10 }, { ts: T + H, n: -1 }] } } }, 'Wind Rune Caza')
  assert.deepEqual([r?.count, r?.source, r?.at], [9, 'ledger', T + H])
})

test('a read is the game number: a rune adds the ledger moves after it, a mote adds nothing', () => {
  const x = {
    screen: { 'wind rune caza': { count: 10, at: T + 2 * H }, 'mote of lesser potential': { count: 3, at: T + 2 * H } },
    runes: { 'wind rune caza': { held: 9, moves: [{ ts: T, n: 10 }, { ts: T + H, n: -1 }, { ts: T + 3 * H, n: 1 }] } }
  }
  assert.deepEqual([row(x, 'Wind Rune Caza')?.count, row(x, 'Wind Rune Caza')?.source], [11, 'screen'])
  assert.deepEqual([row(x, 'Mote of Lesser Potential')?.count, row(x, 'Mote of Lesser Potential')?.source], [3, 'screen'])
})

test('tokens read the export, unknown with none loaded', () => {
  assert.equal(row({}, 'Token of Reincarnation')?.source, 'unknown')
  const x = { exported: { 'token of reincarnation': 2, 'dungeon crawlers reincarnation token': 1 }, exportAt: T }
  assert.deepEqual([row(x, 'Token of Reincarnation')?.count, row(x, 'Token of Reincarnation')?.source], [2, 'export'])
  assert.equal(row(x, 'Race Unlock Token')?.count, 0)
})

test('void motes: the week counts given lines since the reset; held is the export plus given since, at most 3', () => {
  const given = [T - 5 * H, T + H, T + 2 * H]
  const r = row({ exported: { 'void-touched potential': 3 }, exportAt: T - H, voidGiven: given }, VOID_MOTE)
  assert.equal(r?.source, 'estimate')
  assert.equal(r?.count, 3, 'capped at three')
  assert.match(r?.note ?? '', /This week: 2 of 3/)
  const quiet = row({ exported: { 'void-touched potential': 1 }, exportAt: T + 3 * H, voidGiven: given }, VOID_MOTE)
  assert.deepEqual([quiet?.count, quiet?.source], [1, 'export'])
})

test('a read updates only the rows it saw, and an older read never overwrites a newer one', async () => {
  const { mergeCurrencyRead, parseCurrencyReads } = await import('../src/renderer/src/features/loot/currencyReads')
  const first = mergeCurrencyRead({}, { 'wind rune azia': 7, 'mote of lesser potential': 3 }, T)
  const second = mergeCurrencyRead(first, { 'wind rune neza': 13, 'mote of lesser potential': 2 }, T + H)
  assert.deepEqual(second, { 'wind rune azia': { count: 7, at: T }, 'mote of lesser potential': { count: 2, at: T + H }, 'wind rune neza': { count: 13, at: T + H } })
  assert.deepEqual(mergeCurrencyRead(second, { 'mote of lesser potential': 9 }, T)['mote of lesser potential'], { count: 2, at: T + H })
  assert.deepEqual(parseCurrencyReads(JSON.stringify({ a: { count: 1, at: T }, b: { count: -1, at: T }, c: 'x' })), { a: { count: 1, at: T } })
})

test('void motes at the boundaries: one given at the reset instant is this week; one given at the export instant is in it', () => {
  const atReset = row({ exported: { 'void-touched potential': 0 }, exportAt: T - H, voidGiven: [T] }, VOID_MOTE)
  assert.match(atReset?.note ?? '', /This week: 1 of 3/)
  const atExport = row({ exported: { 'void-touched potential': 1 }, exportAt: T + H, voidGiven: [T + H] }, VOID_MOTE)
  assert.deepEqual([atExport?.count, atExport?.source], [1, 'export'], 'the export already holds it')
})
