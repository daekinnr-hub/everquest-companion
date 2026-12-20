// The Inventory tab's Currencies place (owner, 2026-12-17: "maybe loot currencies should move to inventory and
// incorporated into that ?"; requirements/inventory.md, loot-currencies.md): a currency row as an Inventory row, its
// count's words and hover, the never-read prompt ("if we have NONE Of the currency information ... on those rows say
// 'take sreenshot of currendcies tab and paste here, or click the picture icon on event log'"), and the place's buttons
// and counts. The rows themselves are tests/currencyWindow.test.mts.
// Run: `node --import tsx --test tests/currencyPlace.test.mts`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { currencyRows, type CurrencyInputs, type CurrencyRow } from '../src/shared/currencyWindow'
import {
  asksForRead,
  CURRENCY_LANE,
  currencyAcquired,
  currencyCount,
  currencyFrom,
  currencyHeld,
  currencyNote,
  currencySearchText,
  currencySortValue,
  NEVER_READ_COUNT,
  NEVER_READ_NOTE,
  NEVER_READ_PROMPT,
  neverRead
} from '../src/shared/currencyPlace'
import { filterHeld, judge, placeName, type JudgedItem } from '../src/renderer/src/features/inventory/heldItems'
import { itemCountKey } from '../src/renderer/src/lib/itemName'

const base: CurrencyInputs = { screen: {}, runes: {}, exported: null, voidGiven: [], raidsDone: [], weekStart: 0 }
const rows = (x: Partial<CurrencyInputs> = {}): CurrencyRow[] => currencyRows({ ...base, ...x }, itemCountKey)
const row = (rs: readonly CurrencyRow[], item: string): CurrencyRow => {
  const r = rs.find((c) => c.item === item)
  assert.ok(r, item)
  return r
}
const time = (ms: number): string => `t${String(ms)}`

test('never read: no stored read of the currency window at all', () => {
  assert.equal(neverRead({}), true)
  assert.equal(neverRead({ 'mote of lesser potential': { count: 3, at: 1 } }), false)
})

test('never read: a mote asks for a first screenshot, on its count and beside its name', () => {
  const mote = row(rows(), 'Mote of Major Potential')
  assert.equal(asksForRead(mote, true), true)
  assert.deepEqual(currencyCount(mote, true, time), { text: NEVER_READ_COUNT, hint: NEVER_READ_PROMPT })
  assert.equal(currencyNote(mote, true), NEVER_READ_NOTE)
  assert.match(NEVER_READ_PROMPT, /screenshot of your Currencies tab and paste it here/)
  assert.match(NEVER_READ_PROMPT, /camera on the Event Log overlay/)
})

test('once any read exists, a row it did not see keeps "Unknown" and its hover, and no prompt', () => {
  const rs = rows({ screen: { 'mote of lesser potential': { count: 3, at: 5 } } })
  const major = row(rs, 'Mote of Major Potential')
  assert.equal(asksForRead(major, false), false)
  assert.deepEqual(currencyCount(major, false, time), { text: 'Unknown', hint: 'Paste a screenshot of your Currencies window to fill this in' })
  assert.equal(currencyNote(major, false), undefined)
  const lesser = row(rs, 'Mote of Lesser Potential')
  assert.deepEqual(currencyCount(lesser, false, time), { text: '3', hint: 'Screen read · t5' })
  assert.equal(currencyFrom(lesser, time), 'Screen read · t5')
})

test('a token never asks for a picture: its count comes from the export', () => {
  const tok = row(rows(), 'Token of Reincarnation')
  assert.equal(asksForRead(tok, true), false)
  assert.deepEqual(currencyCount(tok, true, time), { text: 'Unknown', hint: 'Run /outputfile inventory in game to fill this in' })
  const held = row(rows({ exported: { 'token of reincarnation': 2 }, exportAt: 9 }), 'Token of Reincarnation')
  assert.deepEqual(currencyCount(held, true, time), { text: '2', hint: 'Inventory export · t9' })
})

test('a rune counts from the log even never read: its hover says so and how to correct it', () => {
  const rune = row(rows({ runes: { 'wind rune azia': { held: 4, in: 6, moves: [{ ts: 7, n: 4 }] } } }), 'Wind Rune Azia')
  assert.equal(asksForRead(rune, true), false)
  assert.deepEqual(currencyCount(rune, true, time), { text: '4', hint: 'From your log · t7\nCounted from loot and hand-ins. Paste a screenshot to correct it.' })
  assert.equal(currencyAcquired(rune), '6')
})

test('a void mote keeps its raid-week note, never the prompt', () => {
  const vm = row(rows({ raidsDone: [1, 2], weekStart: 0 }), 'Void-Touched Potential')
  assert.equal(currencyNote(vm, true), 'Raid tasks this week: 2 of 3')
  assert.equal(currencyAcquired(vm), 'at least 0')
})

test('total acquired: a dash where no line tells', () => {
  assert.equal(currencyAcquired(row(rows(), 'Token of Reclamation')), '-')
})

test('a currency row is an Inventory row in the Currencies place, by the window name, keyed by its item', () => {
  const r = row(rows(), 'Wind Rune Azia')
  const h = currencyHeld(r)
  assert.equal(h.lane, CURRENCY_LANE)
  assert.equal(h.name, 'Azia Wind Runes')
  assert.equal(h.item, 'Wind Rune Azia')
  assert.equal(placeName(CURRENCY_LANE), 'Currencies')
  assert.match(currencySearchText(r), /plane of sky tests/)
})

test('an unknown count and total sort with the empty cells, not as 0', () => {
  const mote = row(rows(), 'Mote of Major Potential')
  assert.equal(currencyHeld(mote).count, 0)
  assert.equal(currencySortValue(mote, 'count'), undefined)
  assert.equal(currencySortValue(row(rows(), 'Token of Reclamation'), 'acquired'), undefined)
  assert.equal(currencySortValue(mote, 'from'), undefined)
})

test('the place lane: a Currencies button with its count, the rows counted in Everywhere and found by search', () => {
  const bag: JudgedItem = { ...judge({ id: 'b|bone chips', name: 'Bone Chips', item: 'Bone Chips', lane: 'bags', count: 20, spots: ['General1'], hosts: [] }, undefined, new Map(), new Map()) }
  const cur = rows().map((r) => {
    const it = judge(currencyHeld(r), undefined, new Map(), new Map())
    return { ...it, searchKey: `${it.searchKey}\n${currencySearchText(r)}` }
  })
  const all = [bag, ...cur]
  const every = filterHeld(all, { query: '', place: null, use: null })
  assert.equal(every.everywhere, 1 + cur.length)
  assert.equal(every.places.at(-1)?.id, CURRENCY_LANE, 'the Currencies button comes after the export places')
  assert.equal(every.places.find((p) => p.id === CURRENCY_LANE)?.count, cur.length)
  const pressed = filterHeld(all, { query: '', place: CURRENCY_LANE, use: null })
  assert.equal(pressed.shown.length, cur.length)
  assert.ok(pressed.shown.every((it) => it.lane === CURRENCY_LANE))
  const found = filterHeld(all, { query: 'azia', place: null, use: null })
  assert.deepEqual(found.shown.map((it) => it.item), ['Wind Rune Azia'])
  const byUse = filterHeld(all, { query: 'upgrades', place: null, use: null })
  assert.equal(byUse.shown.length, 20, 'every mote and fragment tier is found by what it is for')
})
