// The captured item window against the wiki page the data holds (owner, 2026-12-06, AH1: "a normal copy
// should just copy, but they need a <> compare"; shared/itemWindowDiff.ts). The real case: his Unjeweled
// Dragon Head Hilt window reads "No Trade, Quest" where the page says Magic Item, Lore Item, No Drop.

import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readItemShot, type ShotReaders } from '../src/main/shot/readItemShot.ts'
import { stopOcr } from '../src/main/shot/ocr.ts'
import { readPng } from './shotPng.mts'
import { hasWindowUpdate, itemWindowDiff, keptWindowUpdatesOf, windowDiffLine, windowIcon, windowUpdateOf, withWindowUpdate, withoutWindowUpdate, type WikiItemSide } from '../src/shared/itemWindowDiff.ts'
import { windowUpdateRows } from '../src/shared/gapWindowUpdates.ts'
import { gapJob } from '../src/shared/gapJob.ts'
import { fieldAction } from '../src/shared/gapFieldActions.ts'
import type { ItemWindowRead } from '../src/shared/itemWindow.ts'
import type { GapRow } from '../src/shared/gaps.ts'

const textOnly: ShotReaders = { index: () => Promise.resolve(null), cell: () => null, textures: () => [] }
after(() => stopOcr())

const items = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'src', 'main', 'data', 'items.json'), 'utf8')) as Record<string, unknown>
const db = ((items as { items?: Record<string, WikiItemSide> }).items ?? items) as Record<string, WikiItemSide>

const read = (statsblock: string, extra: Partial<ItemWindowRead> = {}): ItemWindowRead => ({ statsblock, unread: [], ...extra })
const page = (statsBlock: string, extra: Partial<WikiItemSide> = {}): WikiItemSide => ({ page: 'Test Item', statsBlock, ...extra })

test('his Unjeweled Dragon Head Hilt window: only the flags differ from the page', async () => {
  const shot = await readItemShot(readPng(join(import.meta.dirname, 'fixtures', 'shots', 'unjeweled-dragon-head-hilt.png')), textOnly)
  assert.equal(shot.read.name, 'Unjeweled Dragon Head Hilt')
  const wiki = db['unjeweled dragon head hilt']
  assert.ok(wiki !== undefined, 'the item data holds the page')
  const diffs = itemWindowDiff(wiki, shot.read)
  assert.deepEqual(diffs.map((d) => d.field), ['flags'])
  // The live page's flags move with the wiki (2026-12-18: "MAGIC ITEM, Lore Equipped, No Trade"), so against it
  // only the game side is exact; the exact line is pinned on the page as it read when he took the shot.
  assert.match(windowDiffLine(diffs), /^flags: wiki .+ · game No Trade, Quest$/)
  const then = page('MAGIC ITEM LORE ITEM NO DROP\n\nWT: 0.5 Size: SMALL\n\nClass: ALL\n\nRace: ALL', { page: 'Unjeweled Dragon Head Hilt' })
  assert.equal(windowDiffLine(itemWindowDiff(then, shot.read)), 'flags: wiki Magic Item, Lore Item, No Drop · game No Trade, Quest')
  const update = windowUpdateOf('Unjeweled Dragon Head Hilt', wiki, shot.read)
  assert.equal(update?.page, 'Unjeweled Dragon Head Hilt')
  assert.match(update?.gameStats ?? '', /No Trade, Quest/)
})

test('a window that agrees with its page is no update; No Drop and No Trade are one flag', () => {
  const wiki = page('NO DROP\n\nWT: 0.5 Size: SMALL\n\nClass: ALL\n\nRace: ALL')
  assert.deepEqual(itemWindowDiff(wiki, read('\nNo Trade<br>\nSize: SMALL WT: 0.5<br>\nClass: ALL<br>\nRace: ALL<br>')), [])
  assert.equal(windowUpdateOf('Test Item', wiki, read('\nNo Trade<br>\nSize: SMALL WT: .50<br>')), undefined)
})

test('a field the window did not read is never a difference; one the page lacks is', () => {
  const wiki = page('MAGIC ITEM\n\nWT: 1.0 Size: SMALL\n\nClass: ALL')
  // OCR missed the Size and Class lines: only what it read is compared.
  assert.deepEqual(itemWindowDiff(wiki, read('\nMagic<br>\nWT: 1.0<br>')), [])
  // The window shows a Race line the page lacks.
  assert.deepEqual(itemWindowDiff(wiki, read('\nMagic<br>\nRace: ALL<br>')), [{ field: 'race', wiki: '-', game: 'ALL' }])
})

test('stats and saves: each the window shows, against the page', () => {
  const wiki = page('MAGIC ITEM\n\nSlot: NECK\n\nSTR: +5 HP: +20\n\nSV FIRE: +5')
  const diffs = itemWindowDiff(wiki, read('\nMagic<br>\nSlot: NECK<br>\nSTR: +5 HP: +25<br>\nSV FIRE: +5<br>'))
  assert.deepEqual(diffs, [{ field: 'HP', wiki: '+20', game: '+25' }])
})

test('a +N window compares its +0 numbers, or only the non-number fields when it has none', () => {
  const wiki = page('MAGIC ITEM\n\nSTR: +5\n\nWT: 1.0 Size: SMALL')
  // The +3 numbers are that tier's: no +0 statsblock, so STR is not compared.
  assert.deepEqual(itemWindowDiff(wiki, read('\nMagic<br>\nSTR: +8<br>\nSize: SMALL WT: 1.0<br>', { tier: 3 })), [])
  // With the +0 inversion, the base number is compared.
  assert.deepEqual(itemWindowDiff(wiki, read('\nMagic<br>\nSTR: +8<br>', { tier: 3, baseStatsblock: '\nMagic<br>\nSTR: +6<br>' })), [{ field: 'STR', wiki: '+5', game: '+6' }])
})

test('the icon only when the match is trusted', () => {
  const wiki = page('MAGIC ITEM', { iconId: 1231 })
  const r = read('\nMagic<br>')
  assert.deepEqual(itemWindowDiff(wiki, r, windowIcon([{ id: 6772, score: 901 }], 900)), [])
  assert.deepEqual(itemWindowDiff(wiki, r, windowIcon([{ id: 6772, score: 400 }], 900)), [{ field: 'icon', wiki: '1231', game: '6772' }])
  assert.deepEqual(itemWindowDiff(wiki, r, windowIcon([{ id: 1231, score: 200 }], 900)), [])
})

test('the kept updates become Update page rows, one per item no other row names', () => {
  const update = windowUpdateOf('Unjeweled Dragon Head Hilt', page('MAGIC ITEM LORE ITEM NO DROP', { page: 'Unjeweled Dragon Head Hilt' }), read('\nNo Trade, Quest<br>'))
  assert.ok(update !== undefined)
  const kept = withWindowUpdate([], { name: 'Unjeweled Dragon Head Hilt', at: '2026-12-06T19:50:00Z', update }, 10)
  const rows = windowUpdateRows(kept, [])
  assert.equal(rows.length, 1)
  const row = rows[0]
  assert.equal(gapJob(row), 'update')
  const action = fieldAction(row)
  assert.equal(action?.label, 'Update item page')
  assert.match(action?.why ?? '', /flags: wiki Magic Item, Lore Item, No Drop · game No Trade, Quest/)
  // An item another row already names keeps that row.
  const other: GapRow = { domain: 'item', name: 'Unjeweled Dragon Head Hilt', kinds: ['looted'], count: 1, first: '', last: '', details: {} }
  assert.deepEqual(windowUpdateRows(kept, [other]), [])
  // A second capture replaces the first; removing forgets it.
  const again = withWindowUpdate(kept, { name: 'unjeweled dragon head hilt', at: '2026-12-06T20:00:00Z', update }, 10)
  assert.equal(again.length, 1)
  assert.deepEqual(withoutWindowUpdate(again, 'Unjeweled Dragon Head Hilt'), [])
  // the capture path asks whether a matched row is an Update page row, to take its diff again (review of 0.1.66)
  assert.equal(hasWindowUpdate(again, 'Unjeweled Dragon Head Hilt'), true)
  assert.equal(hasWindowUpdate(again, 'Bone Chips'), false)
})

test('kept updates read back from storage drop anything malformed', () => {
  const good = { name: 'X', at: '2026-12-06T00:00:00Z', update: { page: 'X', diffs: [{ field: 'flags', wiki: 'a', game: 'b' }], wikiStats: '', gameStats: '' } }
  assert.deepEqual(keptWindowUpdatesOf([good, { name: 'Y' }, null, 5, { name: 'Z', at: 'x', update: { page: 'Z', diffs: [{ field: 1 }], wikiStats: '', gameStats: '' } }]), [good])
  assert.deepEqual(keptWindowUpdatesOf('nope'), [])
})
