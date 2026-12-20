// Best in slot's least card width from its names (features/gear/sheetCardWidth.ts; owner, 2026-12-13: "it's like the
// panel doesn't realize the 2 icons are inside it cause the text to not have enough size").

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NAME_CAP, SHEET_CARD_FLOOR, sheetCardMin } from '../src/renderer/src/features/gear/sheetCardWidth'

/** 7 px a letter at 14 px, 6 at 12, whatever the weight. */
const measure = (text: string, size: number): number => text.length * (size === 14 ? 7 : 6)

test('short names keep the old 220 px', () => {
  assert.equal(sheetCardMin([{ head: ['Cap'], rows: [{ name: 'Hat', score: '1.0' }] }], measure), SHEET_CARD_FLOOR)
  assert.equal(sheetCardMin([], measure), SHEET_CARD_FLOOR)
})

test('the widest line sets the width: icon, name, score and both buttons', () => {
  const name = 'Enchanted Dwarven Plate Helm' // 28 letters: 168 px + letter spacing 11.2
  const w = sheetCardMin([{ head: [], rows: [{ name, score: '12.5' }] }], measure)
  // 22 + 6 + 179.2 + 6 + (24 + 1.6) + 6 + 20 + 6 + 20 = 290.8, + 18 sides + 4 slack
  assert.equal(w, Math.ceil(290.8 + 22))
})

test('the worn mark counts with its name; a long name counts only to the cap', () => {
  const plain = sheetCardMin([{ head: [], rows: [{ name: 'Mantle of Inoculation', score: '9.0' }] }], measure)
  const worn = sheetCardMin([{ head: [], rows: [{ name: 'Mantle of Inoculation', mark: 'worn', score: '9.0' }] }], measure)
  assert.ok(worn > plain)
  const long = sheetCardMin([{ head: ['x'.repeat(200)], rows: [] }], measure)
  assert.equal(long, Math.ceil(22 + 6 + NAME_CAP + 6 + 20 + 6 + 20 + 22))
})

test('the "$" after a Next best name (2026-12-14) counts with the name, as the worn mark does', () => {
  const name = 'Mantle of Inoculation'
  const plain = sheetCardMin([{ head: [], rows: [{ name, score: '9.0' }] }], measure)
  const dollar = sheetCardMin([{ head: [], rows: [{ name, badge: '$', score: '9.0' }] }], measure)
  const both = sheetCardMin([{ head: [], rows: [{ name, mark: 'worn', badge: '$', score: '9.0' }] }], measure)
  const worn = sheetCardMin([{ head: [], rows: [{ name, mark: 'worn', score: '9.0' }] }], measure)
  assert.ok(dollar > plain && both > worn, `${String(plain)} ${String(dollar)} ${String(worn)} ${String(both)}`)
})

test('a third button (the Gear sheet\'s lock, 2026-12-14) widens the line by one button and its gap', () => {
  const name = 'Enchanted Dwarven Plate Helm'
  const two = sheetCardMin([{ head: [name], rows: [{ name, score: '12.5' }] }], measure)
  const three = sheetCardMin([{ head: [name], rows: [{ name, score: '12.5' }], buttons: 3 }], measure)
  assert.equal(three - two, 26)
})

test('the place chip after a Next best name (Raid / Dungeon Crawl loot, 2026-12-15) counts with the name: its word, padding, border and gap', () => {
  const name = 'Enchanted Dwarven Plate Helm'
  const plain = sheetCardMin([{ head: [], rows: [{ name, score: '12.5' }] }], measure)
  const raid = sheetCardMin([{ head: [], rows: [{ name, place: 'Raid', score: '12.5' }] }], measure)
  // 4 letters at 6 px + 4 x 9 x 0.0444 letter spacing, 2 x 3 padding, 2 x 1 border, 4 gap = 37.6
  assert.equal(raid - plain, Math.ceil(290.8 + 22 + 37.6) - Math.ceil(290.8 + 22))
})
