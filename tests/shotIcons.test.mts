// Screenshot to wiki, the icon (split from tests/shotScreenshots.test.mts on 2026-12-14 so the groups run
// side by side): the icon each of the owner's and Malkil's windows shows is found in the game's own icon
// sheets, read by OCR alone and with the game's font merged in, as the app reads; a cropped icon alone is
// matched with no text read. The icon sheets are never committed: these run where an EverQuest install is
// found (EQ_ROOT, else the default install path) and skip elsewhere.

import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { stopOcr } from '../src/main/shot/ocr.ts'
import { readItemShot, type ItemShot } from '../src/main/shot/readItemShot.ts'
import type { Rgba } from '../src/main/shot/pixels.ts'
import { readPng } from './shotPng.mts'
import { font, NO_GDI, NO_INSTALL, read, readers, SHOTS } from './shotReaders.mts'

after(() => stopOcr())

/** The icon each picture shows (the owner's pages and items.json), and the rank it must reach. */
const ICONS: readonly [string, number, number][] = [
  ['ruined-robe.png', 1126, 1],
  ['ruined-robe-icon.png', 1126, 1],
  ['black-lizard-scale.png', 1225, 1],
  // OCR read the icon's edge as a word (`By Class: ALL`) and placed the box over the pane's border:
  // 6911 (the same lump in brown) won until the Class word itself placed it (owner, 2026-10-21).
  ['lizardman-mystic-scale.png', 1233, 1],
  // 95 against 1,015 for the runner-up (the owner's window, 2026-10-21)
  ['vial-of-swamp-water.png', 705, 1],
  // a translucent window over the scene at a larger UI scale (Malkil's): 212 against 1,020
  ['surefall-fletching-kit.png', 883, 1],
  // Ten classes wrap `BST` onto a row of its own between Class and Race: read as one line pitch, the
  // box was twice the size and took in the title bar (owner, 2026-11-18: no dagger offered). 305 against 1,112.
  ['jibbles-stiletto.png', 591, 1],
  // The same wrap, twelve classes (the owner's kept picture; 938 and 939 led, the belt 4th): 116 against 837.
  ['sergeants-leather-belt.png', 563, 1],
  // `CLASS` in the name: the box was placed from the title bar (602 led at 1,479). 123 against 663.
  ['class-1-steel-hooked-arrow.png', 598, 1],
  // 597 and 1104 are one bow in two colours: a tie the picker shows, top two.
  ['windstriker-ground.png', 1104, 2],
  ['windstriker-sky.png', 1104, 2],
  // The owner's icon alone, cropped from the window (2026-12-10): 168 against 429.
  ['broken-arrow-icon.png', 1039, 1]
]

const rankOf = (s: ItemShot, id: number): number => s.icons.findIndex((h) => h.id === id) + 1

for (const [file, id, within] of ICONS) {
  test(`ICON: ${file} FINDS ${String(id)} WITHIN THE TOP ${String(within)}`, { skip: NO_INSTALL }, async () => {
    const s = await read(file, readers)
    const rank = rankOf(s, id)
    assert.ok(rank >= 1 && rank <= within, `rank ${String(rank)}: ${JSON.stringify(s.icons)}`)
  })
  test(`ICON WITH THE FONT: ${file} FINDS ${String(id)} WITHIN THE TOP ${String(within)}`, { skip: NO_INSTALL || NO_GDI }, async () => {
    const s = await read(file, { ...readers, ...font })
    const rank = rankOf(s, id)
    assert.ok(rank >= 1 && rank <= within, `rank ${String(rank)}: ${JSON.stringify(s.icons.slice(0, 5))}`)
  })
}

/** Read as the app reads: the game's font merged into OCR's lines (shotIpc.ts READERS `font`). */
const ICONS_AS_THE_APP: readonly [string, number][] = [
  // The owner's window (2026-12-10): OCR read the diagonal arrow and `Class: ALL` as one junk word, the
  // font read the row, and the merged line kept the junk as its lead: the box fell on the title bar and
  // pants and shields were offered (4767 led at 591). Led from the font's `Class:` cell: 174 against 482.
  // 1039 is the wiki's arrow icon (Mithril Champion Arrows in items.json); the item itself (game id 1680) has no page.
  ['broken-arrow.png', 1039],
  // The read that worked the same day, at the same 1x scale: unchanged (287 against 4,775).
  ['cap-of-the-arcanist-1.png', 1121]
]

for (const [file, id] of ICONS_AS_THE_APP) {
  test(`ICON, READ AS THE APP READS (THE FONT MERGED): ${file} FINDS ${String(id)} FIRST`, { skip: NO_INSTALL || NO_GDI }, async () => {
    const s = await read(file, { ...readers, ...font })
    assert.equal(rankOf(s, id), 1, JSON.stringify(s.icons.slice(0, 5)))
  })
}

/** A picture scaled up by a whole factor, nearest neighbour (test only: a crop snipped at a larger zoom). */
function enlarged(img: Rgba, k: number): Rgba {
  const [w, h] = [img.w * k, img.h * k]
  const data = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const from = (Math.floor(y / k) * img.w + Math.floor(x / k)) * 4
      data.set(img.data.subarray(from, from + 4), (y * w + x) * 4)
    }
  }
  return { w, h, data }
}

test('SEARCH BY ICON IMAGE (OWNER, 2026-12-10): A CROPPED ICON IS MATCHED ALONE, NO TEXT READ, WHATEVER ITS SIZE', { skip: NO_INSTALL }, async () => {
  const s = await read('broken-arrow-icon.png', readers, 'icon')
  assert.deepEqual(s.lines, [])
  assert.equal(s.read.statsblock, '')
  assert.equal(rankOf(s, 1039), 1, JSON.stringify(s.icons.slice(0, 5)))
  // Twice the size (174 x 210) is past the "icon alone" size a plain paste goes by: the player's word decides.
  const big = await readItemShot(enlarged(readPng(join(SHOTS, 'broken-arrow-icon.png')), 2), readers, 'icon')
  assert.deepEqual(big.lines, [])
  assert.equal(rankOf(big, 1039), 1, JSON.stringify(big.icons.slice(0, 5)))
})
