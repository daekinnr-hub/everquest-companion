// The currency window read on the owner's own pictures (tests/fixtures/shots/currency-window-1..6.png, 2026-12-06:
// "if their currencies tab is open we take an inventory of it as best we can, only updating what we see"). The text is
// read with the real OCR (tesseract.js, local); the quantities with the game's font (Windows GDI Arial), so the
// count checks skip where that font is not available. Expected numbers: the owner's window that day.

import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { arialAtlas } from '../src/main/shot/fontAtlas.ts'
import { readFont } from '../src/main/shot/fontReader.ts'
import { readCurrencyShot } from '../src/main/shot/currencyShot.ts'
import { stopOcr } from '../src/main/shot/ocr.ts'
import { currencyReadCounts, looksLikeCurrencyWindow, matchCurrencyName } from '../src/shared/currencyWindow.ts'
import { readCapture } from '../src/main/shot/captureRead.ts'
import { itemCountKey } from '../src/renderer/src/lib/itemName.ts'
import { readPng } from './shotPng.mts'

const SHOTS = join(import.meta.dirname, 'fixtures', 'shots')
const atlas = arialAtlas()
const NO_GDI = atlas === null ? 'no GDI Arial here (the font reader is Windows only)' : false

/** The owner's window, 2026-12-06, by the window's own names. */
const TRUTH: Record<string, number> = {
  'Azia Wind Runes': 7, 'Beza Wind Runes': 12, 'Caza Wind Runes': 10, 'Dena Wind Runes': 6, 'Ena Wind Runes': 16, 'Fana Wind Runes': 5,
  'Geza Wind Runes': 6, 'Heda Wind Runes': 13, 'Izah Wind Runes': 14, 'Jaka Wind Runes': 18, 'Kala Wind Runes': 16, 'Lena Wind Runes': 12,
  'Meda Wind Runes': 11, 'Neza Wind Runes': 13, 'Ozah Wind Runes': 13,
  'Fragments of Ascendant Potential': 1, 'Fragments of Infinitesimal Potential': 13, 'Fragments of Major Potential': 2, 'Fragments of Superior Potential': 1,
  'Fragments of Grand Potential': 0, 'Fragments of Greater Potential': 0, 'Fragments of Infinite Potential': 0, 'Fragments of Lesser Potential': 0,
  'Fragments of Minor Potential': 0, 'Fragments of Potential': 0,
  'Motes of Infinitesimal Potential': 1, 'Motes of Lesser Potential': 3, 'Motes of Minor Potential': 1, 'Motes of Superior Potential': 1,
  'Motes of Ascendant Potential': 0, 'Motes of Grand Potential': 0, 'Motes of Greater Potential': 0, 'Motes of Infinite Potential': 0,
  'Motes of Major Potential': 0, 'Motes of Potential': 0,
  'Tokens of Reclamation': 0, 'Expedient Delivery Vouchers': 0
}

/** How many rows each picture's read keeps: all 19 shown. In 4 and 6 the bottom row (Ozah, Tokens of Reclamation) sits
 *  on the window's frame, whose shading lifts the font's fit past exact; a looser font read that OCR agrees with counts
 *  (owner, 2026-12-06: "Tokens of Reclamation" was never read). */
const ROWS: Record<number, number> = { 1: 19, 2: 19, 3: 19, 4: 19, 5: 19, 6: 19 }

after(() => stopOcr())

test('names: the window cuts long names and OCR slips; each read still names one row', () => {
  assert.equal(matchCurrencyName('@Fragments of Ascendant Potent')?.item, 'Fragment of Ascendant Potential')
  assert.equal(matchCurrencyName('# Fragments of Infinitesimal Pote')?.item, 'Fragment of Infinitesimal Potential')
  assert.equal(matchCurrencyName('® lzah Wind Runes')?.item, 'Wind Rune Izah')
  assert.equal(matchCurrencyName('P Motes of Lesser Potential')?.item, 'Mote of Lesser Potential')
  assert.equal(matchCurrencyName('@Notes of Superior Potential')?.item, 'Mote of Superior Potential')
  assert.equal(matchCurrencyName('M Motes of Potential')?.item, 'Mote of Potential')
  assert.equal(matchCurrencyName('ESExpedient Delivery Vouchers ~~')?.item, 'Expedient Delivery Voucher')
  assert.equal(matchCurrencyName('Name'), undefined)
  assert.equal(matchCurrencyName('Show currencies that you')?.item, undefined)
})

for (const i of [1, 2, 3, 4, 5, 6]) {
  test(`currency-window-${String(i)}.png: every quantity read is the window's, and every row is read`, { skip: NO_GDI }, async () => {
    const shot = await readCurrencyShot(readPng(join(SHOTS, `currency-window-${String(i)}.png`)), (img) => Promise.resolve(atlas === null ? null : readFont(img, atlas)))
    const got = shot.rows.map((r) => ({ shown: matchCurrencyName(r.name)?.shown, count: r.count, exact: r.exact, read: r.name }))
    const wrong = got.filter((r) => r.shown === undefined || TRUTH[r.shown] !== r.count)
    assert.deepEqual(wrong, [], 'no row named wrong or counted wrong')
    assert.ok(got.every((r) => r.exact), 'every quantity from the game font')
    assert.equal(new Set(got.map((r) => r.shown)).size, ROWS[i], `rows read: ${got.map((r) => r.shown).join(', ')}`)
  })
}

test('the bottom row on the frame is read: Tokens of Reclamation 0 (currency-window-6.png)', { skip: NO_GDI }, async () => {
  const shot = await readCurrencyShot(readPng(join(SHOTS, 'currency-window-6.png')), (img) => Promise.resolve(atlas === null ? null : readFont(img, atlas)))
  assert.equal(currencyReadCounts(shot.rows, itemCountKey)['token of reclamation'], 0)
})

test("the owner's crop of one row is still the window: Tokens of Reclamation 0", { skip: NO_GDI }, async () => {
  const shot = await readCurrencyShot(readPng(join(SHOTS, 'currency-row-reclamation.png')), (img) => Promise.resolve(atlas === null ? null : readFont(img, atlas)))
  assert.deepEqual(currencyReadCounts(shot.rows, itemCountKey), { 'token of reclamation': 0 })
})

test('a picture that is not the currency window reads no rows', async () => {
  const shot = await readCurrencyShot(readPng(join(SHOTS, 'quest-journal-something-fishy.png')), undefined)
  assert.deepEqual(shot.rows, [])
})

test('the paste path knows the window from the popup read lines; a journal or an item window is not it', () => {
  const lines = ['Name Expansion | Quantity L {', '® Azia Wind Runes EverQuest 7 hi ¥', '® Beza Wind Runes EverQuest 12 ky', '@Fragments of Ascendant Potent EverQuest 1 i']
  assert.ok(looksLikeCurrencyWindow(lines))
  assert.ok(!looksLikeCurrencyWindow(['Azia Wind Runes EverQuest 7']), 'one row is not enough')
  assert.ok(!looksLikeCurrencyWindow(['Ruined Robe', 'MAGIC ITEM LORE ITEM', 'Slot: CHEST', 'AC: 3']))
})

test('a read keeps one count per item; two rows naming one item with two counts drop it', () => {
  const rows = [
    { name: '® Azia Wind Runes', count: 7, exact: true },
    { name: 'Name', count: 3, exact: true },
    { name: '® Meda Wind Runes', count: 11, exact: true },
    { name: '® Meda Wind Runes', count: 1, exact: false }
  ]
  assert.deepEqual(currencyReadCounts(rows, itemCountKey), { 'wind rune azia': 7 })
})

test('a capture with the Currencies tab open reads the window by its yellow label', { skip: NO_GDI }, async () => {
  const read = await readCapture(readPng(join(SHOTS, 'currency-window-1.png')), {
    index: () => Promise.resolve(null),
    cell: () => null,
    textures: () => [],
    font: (img) => Promise.resolve(atlas === null ? null : readFont(img, atlas))
  })
  const counts = currencyReadCounts(read.currency?.rows ?? [], itemCountKey)
  assert.equal(counts['wind rune meda'], 11)
  assert.equal(counts['fragment of major potential'], 2)
  assert.ok(Object.keys(counts).length >= 15, Object.keys(counts).join(', '))
  assert.equal(read.windows.length, 0, 'no item window in it')
})
