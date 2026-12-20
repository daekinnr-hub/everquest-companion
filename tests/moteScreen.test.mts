// The mote calculator's Read screen (Malkil, relayed by the owner, 2026-12-16): what one capture of the game's window
// becomes, on the owner's and players' own window pictures (shared/moteScreen.ts over shot/captureRead.ts), and the
// words for it. Text readers only, as main reads them (ipc/moteScreen.ts).

import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readCapture, type CaptureRead } from '../src/main/shot/captureRead.ts'
import { stopOcr } from '../src/main/shot/ocr.ts'
import { tierBar } from '../src/shared/itemDelevel.ts'
import { moteScreenItems, moteScreenLine, moteScreenSays } from '../src/shared/moteScreen.ts'
import { readPng } from './shotPng.mts'
import { font, NO_GDI, SHOTS, textOnly } from './shotReaders.mts'

after(() => stopOcr())

const capture = (file: string): Promise<CaptureRead> => readCapture(readPng(join(SHOTS, file)), { ...textOnly, ...font })
const itemsOf = async (file: string): Promise<ReturnType<typeof moteScreenItems>> => moteScreenItems((await capture(file)).windows.map((w) => w.reply))

test('one window: its name, +8 and 43 of 256', { skip: NO_GDI }, async () => {
  const items = await itemsOf('bloodstar-pendant-8.png')
  assert.deepEqual(items, [{ name: 'Bloodstar Pendant', tier: 8, fraction: 43 }])
  assert.equal(moteScreenLine(items[0]), '+8, 43 / 256')
})

test('every window open is listed; one with no bar (a linked item) asks for its progress', { skip: NO_GDI }, async () => {
  const two = await itemsOf('mud-stained-tunic-and-rusty-axe.png')
  assert.deepEqual(two.map((i) => [i.name, i.tier]), [['Mud Stained Skin Tunic', 0], ['Rusty Battle Axe', 0]])
  assert.equal(moteScreenLine(two[0]), '+0')
  const four = await itemsOf('capture-four-linked-items.png')
  assert.equal(four.length, 4)
  const band = four.find((i) => i.name === 'Helical Band of the Unyielding')
  assert.deepEqual(band, { name: 'Helical Band of the Unyielding', tier: 2 })
  assert.equal(moteScreenLine({ name: 'x', tier: 2 }), '+2, progress not read, you type it')
})

test('what takes no upgrade is listed, not offered; a +10 is offered for +11', { skip: NO_GDI }, async () => {
  assert.equal((await itemsOf('void-fragment-of-the-beyond.png'))[0].fixed, true)
  assert.deepEqual(await itemsOf('wus-fist-of-mastery-10-augmented.png'), [{ name: "Wu's Fist of Mastery", tier: 10 }])
})

test('the rules on plain reads: one near catalog name wins, a bar that does not add up is not used', () => {
  const read = (name: string, lines: string[], o: { tier?: number; known?: string[] } = {}): Parameters<typeof moteScreenItems>[0][number] => ({
    read: { name, statsblock: 'Slot: NECK', unread: [], ...(o.tier === undefined ? {} : { tier: o.tier }) },
    lines,
    ...(o.known === undefined ? {} : { known: o.known })
  })
  assert.equal(moteScreenItems([read('Bloodsoaked Guantlets', [], { known: ['Bloodsoaked Gauntlets'] })])[0].name, 'Bloodsoaked Gauntlets')
  assert.equal(moteScreenItems([read('Mud Stained Skin Tunic', [], { known: ['Mud Stained Skin Tunic*'] })])[0].name, 'Mud Stained Skin Tunic')
  assert.deepEqual(moteScreenItems([read('A', ['Tier 5 16 / 64'], { tier: 5 })]), [{ name: 'A', tier: 5 }])
  assert.deepEqual(moteScreenItems([read('A', ['Tier 6 2 / 64'], { tier: 5 })]), [{ name: 'A', tier: 5 }], "another tier's bar is not this item's")
  assert.deepEqual(moteScreenItems([read('A', ['Tier 6 2 / 64'])]), [{ name: 'A', tier: 6, fraction: 2 }], 'a +N lost off the name is the bar’s')
  assert.deepEqual(tierBar(['Tier 10 512/1024']), { tier: 10, fraction: 512 })
  assert.equal(moteScreenItems([read('A', [], { tier: 11 })])[0].fixed, true)
  assert.equal(moteScreenItems([read('Mote of Major Potential', [])])[0].fixed, true)
  assert.equal(moteScreenItems([read('A', ['Tier 0 0/1', 'This item cannot be upgraded.'])])[0].fixed, true)
  assert.equal(moteScreenItems([read('A', ['Tier 5 1/32'], { tier: 5 }), read('A', ['Tier 5 1/32'], { tier: 5 })]).length, 1)
})

test('what the player is told: what was found, or what to open', () => {
  assert.equal(moteScreenSays({ items: [{ name: 'A', tier: 1 }] }), 'Found 1 item. Pick one.')
  assert.match(moteScreenSays({ items: [] }), /^No item window found\. Open the item in the game/)
  assert.equal(moteScreenSays({ items: [], currencyRows: 4 }), 'Your counts are filled in from your Currencies window.')
  assert.match(moteScreenSays({ items: [], currencyRows: 0 }), /scroll to them/)
  assert.equal(moteScreenSays({ items: [], error: 'No EverQuest window was found to capture.' }), 'No EverQuest window was found to capture.')
})
