// THE INVENTORY'S USED FOR CELL (features/inventory/usedForCell.ts; owner, 2026-12-17, at a wide window: "things are cut
// off": the epic chip read "Necromancer E...", currency rows "PoSky Plane ..." and "quest Spell a..."). Its tags are
// measured at their drawn geometry and never cut; a currency row with a tag puts its own words in the hover.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cellPx, MUI_TABLE_METRICS, type FitColumn } from '../src/renderer/src/lib/columnFit'
import { currencyUseCell, tagPieces, TAG_WORDS } from '../src/renderer/src/features/inventory/usedForCell'
import type { JudgedItem } from '../src/renderer/src/features/inventory/heldItems'
import type { ItemUse } from '../src/shared/itemUse'

const item = (uses: readonly ItemUse[], other?: string): JudgedItem =>
  ({ uses, epics: [{ page: 'Necromancer Epic Quest', short: 'Necromancer Epic', count: 1 }], facts: other === undefined ? undefined : { other } }) as unknown as JudgedItem
const epicWords = (it: JudgedItem): string => it.epics[0]?.short ?? ''

test("every tag piece is whole, at its chip's own size and padding, with the gap before all but the first", () => {
  const pieces = tagPieces(item(['epic', 'quest', 'sky']), epicWords)
  assert.deepEqual(pieces, [
    { text: 'Necromancer Epic', size: 10, pad: 16, whole: true },
    { text: 'quest', size: 10, pad: 20, whole: true },
    { text: TAG_WORDS.sky, size: 11, pad: 18, whole: true }
  ])
})

test('an item with no tag measures its words, which may be cut short with the whole on hover', () => {
  assert.deepEqual(tagPieces(item([], 'Spell and gear upgrades'), epicWords), [{ text: 'Spell and gear upgrades', size: 12 }])
})

test("the epic chip's whole label is measured: 'Necromancer Epic' fits, not 'Necromancer E...'", () => {
  const measure = (text: string, size: number): number => text.length * size * 0.6
  const col: FitColumn<JudgedItem> = { id: 'use', label: 'Used for', kind: 'chip' }
  const w = cellPx(col, tagPieces(item(['epic']), epicWords), measure)
  assert.equal(w, 'Necromancer Epic'.length * 6 + 16 + MUI_TABLE_METRICS.pad)
})

test("a currency row with a tag draws the tags alone and its words on hover; with none, its words", () => {
  assert.deepEqual(currencyUseCell(['sky'], 'Plane of Sky tests'), { drawn: 'tags', title: 'Plane of Sky tests' })
  assert.deepEqual(currencyUseCell(['quest'], 'Spell and gear upgrades'), { drawn: 'tags', title: 'Spell and gear upgrades' })
  assert.deepEqual(currencyUseCell([], 'Reincarnation'), { drawn: 'words', title: 'Reincarnation' })
  assert.deepEqual(currencyUseCell(['quest'], ''), { drawn: 'tags', title: undefined })
})
