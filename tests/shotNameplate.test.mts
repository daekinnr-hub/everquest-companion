// Screenshot to wiki, the nameplate (split from tests/shotScreenshots.test.mts on 2026-12-14 so the groups
// run side by side): a mob's or merchant's nameplate is found in the owner's pictures by the real OCR
// (tesseract.js, local), in any con colour, and a merchant's role is read under its name.

import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readNameplate, showsName } from '../src/main/shot/nameplate.ts'
import { stopOcr } from '../src/main/shot/ocr.ts'
import { imageGaps } from '../src/shared/gapImages.ts'
import { pictureFile } from '../src/shared/mobPicture.ts'
import { readPng } from './shotPng.mts'

const SHOTS = join(import.meta.dirname, 'fixtures', 'shots')

after(() => stopOcr())

test("A LIZARDMAN SCOUT (THE OWNER'S PICTURE): THE NAMEPLATE IS FOUND, AND THE FILE IS NAMED AFTER THE IN-GAME NAME, NOT THE PAGE TITLE", async () => {
  // As mobs.json holds the page: title "A lizard man scout", its own imagefilename npc_a_lizard_man_scout.png.
  const page = { page: 'A lizard man scout', name: 'a lizardman scout', image: 'npc_a_lizard_man_scout.png', noImage: true as const }
  const [row] = imageGaps({ 'a lizardman scout': { display: 'a lizardman scout', count: 3 } } as never, [], [page])
  assert.equal(pictureFile(row), 'npc_a_lizardman_scout.png')
  // Read as it stands the busy scene gives noise; the near-white nameplate reading finds the name.
  const img = readPng(join(SHOTS, 'a-lizardman-scout-npc.png'))
  assert.equal(await showsName(img, row.name), true)
  assert.equal(await showsName(img, 'a gnoll pup'), false)
})

/**
 * The owner's merchants (2026-10-23: "why don't the vendors have descriptions ... 1. screenshot"): the
 * role under the name, white on Trooni Thimblethumb's plate and green on Raul's, whose plain reading
 * is junk (`LT Raul rs b`) until the green fill is read. A mob's plate has none.
 */
test("A MERCHANT'S NAMEPLATE GIVES THE ROLE UNDER ITS NAME (Trooni Thimblethumb, Raul)", async () => {
  assert.deepEqual(await readNameplate(readPng(join(SHOTS, 'trooni-thimblethumb-npc.png')), 'Trooni Thimblethumb', true), { shown: true, subtitle: 'Tailoring Supplies' })
  assert.deepEqual(await readNameplate(readPng(join(SHOTS, 'raul-npc.png')), 'Raul', true), { shown: true, subtitle: 'Tailoring Supplies' })
  assert.deepEqual(await readNameplate(readPng(join(SHOTS, 'a-white-wolf-npc.png')), 'a white wolf', true), { shown: true })
})

/** The owner's white wolf over snow (2026-10-22): a grey-con nameplate, grey letters, dark outline. */
test('A GREY NAMEPLATE OVER SNOW IS FOUND (a white wolf)', async () => {
  const img = readPng(join(SHOTS, 'a-white-wolf-npc.png'))
  assert.equal(await showsName(img, 'a white wolf'), true)
  assert.equal(await showsName(img, 'a gnoll pup'), false)
})

/** The wolf's grey letters recoloured (test only): the con colour can be any of seven (owner, 2026-10-22). */
function recolour(img: { w: number; h: number; data: Uint8Array }, rgb: readonly [number, number, number]): { w: number; h: number; data: Uint8Array } {
  const d = new Uint8Array(img.data)
  for (let y = 55; y < 115; y++) {
    for (let x = 100; x < 470; x++) {
      const i = (y * img.w + x) * 4
      const [r, g, b] = [d[i], d[i + 1], d[i + 2]]
      if (Math.max(r, g, b) - Math.min(r, g, b) > 18 || Math.min(r, g, b) < 90 || Math.max(r, g, b) > 190) continue
      const k = r / 160
      d.set([Math.min(255, rgb[0] * k), Math.min(255, rgb[1] * k), Math.min(255, rgb[2] * k)], i)
    }
  }
  return { w: img.w, h: img.h, data: d }
}

test('A NAMEPLATE IN ANY CON COLOUR IS FOUND (red, blue, green)', async () => {
  const img = readPng(join(SHOTS, 'a-white-wolf-npc.png'))
  for (const rgb of [[230, 40, 40], [40, 60, 240], [40, 220, 40]] as const) {
    assert.equal(await showsName(recolour(img, rgb), 'a white wolf'), true, String(rgb))
  }
})
