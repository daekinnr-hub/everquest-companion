// The read-only Hotbars view (owner, 2026-12-07): what each of the game's hotbar buttons holds,
// decoded from real `[HotButtons*]` lines of the owner's files (macro labels replaced by
// placeholders) and checked against his screenshots: bar 1 page 1 reads Melee Attack, Disarm,
// Taunt, Heroic Leap, Rampage, Area Taunt, Dragon Force, Point Blank Fire, an item, Sneak, Mend,
// Feign Death; another bar holds Canni V, Quick Buff, Bind Wound, Origin, Forage; the third
// Judgement, Thrash, Perfect Self. MEASURED.md, "In-game macros". Nothing here writes.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aaName, decodeHotbarLine, hotbarBars, hotbarRow, parseHotbarEntries, shownEntry, unnamedSpellIds, type HotbarNames } from '../src/shared/macros/hotbarEntries'
import { parseHotbarLines, parseHotbarSlots } from '../src/shared/macros/hotbars'
import type { GameMacro } from '../src/shared/macros/types'

const FILE = [
  '[HotButtons]',
  'Page1Button2=J16,@-1,0000000000000000,0,Disarm,',
  'Page1Button10=J42,@-1,0000000000000000,0,Sneak,',
  'Page1Button11=J32,@-1,0000000000000000,0,Mend,',
  'Page1Button3=J73,@-1,0000000000000000,0,Taunt,',
  'Page1Button5=E229,@-1,0000000000000000,0,,',
  'Page1Button4=E2136,@-1,0000000000000000,0,,',
  'Page1Button12=J25,@-1,0000000000000000,0,Feign Death,',
  'Page1Button6=E230,@-1,0000000000000000,0,,',
  'Page1Button7=E236,@-1,0000000000000000,0,,',
  'Page1Button8=E134,@-1,0000000000000000,0,,',
  'Page1Button9=U-1,A1634,aI8000u0003pIG00,177934,,',
  'Page1Button1=B0,@-1,0000000000000000,0,Melee<BR>Attack,',
  'Page10Button1=E20,@-1,0000000000000000,0,MacroA,',
  'Page10Button2=E21,@-1,0000000000000000,0,MacroB,',
  'Page10Button3=E22,@-1,0000000000000000,0,,',
  '[Defaults]',
  'Page1Button1=E0,@-1,0000000000000000,0,,',
  '[HotButtons2]',
  'Page1Button9=E451,@-1,0000000000000000,0,,',
  'Page1Button11=J27,@-1,0000000000000000,0,Forage,',
  'Page1Button2=E124,@-1,0000000000000000,0,,',
  'Page1Button3=J9,@-1,0000000000000000,0,Bind Wound,',
  'Page1Button6=M-1,A624,aI8000u0001I7m00,4912,,Indicolite Breastplate +5',
  'Page1Button4=M-1,A659,aI8000u00001dW00,181051,,Cloak of Treason +5',
  'Page1Button5=E6120,@-1,0000000000000000,0,,',
  'Page2Button12=U-1,A664,aI8000u0001g2m00,177823,,Refugee Shroud +7',
  'Page2Button11=E17,@-1,0000000000000000,0,,',
  'Page10Button1=P4931,@-1,0000000000000000,0,Skull Bash,',
  'Page10Button2=P4928,@-1,0000000000000000,0,Tendon Slice,',
  'Page1Button1=E167,@-1,0000000000000000,0,,',
  '[Socials]',
  'Page2Button9Name=MacroA',
  '[HotButtons3]',
  'Page1Button12=E26144,@-1,0000000000000000,0,,',
  'Page1Button2=E26120,@-1,0000000000000000,0,,',
  'Page1Button1=E26156,@-1,0000000000000000,0,,',
  'Page1Button11=M-1,A770,aI8000u0001CPm00,1544,,Darkbrood Mask +10'
].join('\r\n')

const gm = (page: number, button: number, name: string): GameMacro => ({ page, button, name, color: 0, lines: [`/say ${name}`] })
const NAMES: HotbarNames = { macros: [gm(2, 9, 'MacroA'), gm(2, 10, 'MacroB'), gm(2, 11, 'MacroC'), gm(2, 6, 'MacroD')], spells: {} }
const ENTRIES = parseHotbarEntries(FILE)

const titles = (bar: number, page: number, names: HotbarNames = NAMES): string[] =>
  hotbarRow(ENTRIES, bar, page).map((e) => (e === null ? '' : shownEntry(e, names).title))

test('every [HotButtonsN] section is its bar; other sections are not read', () => {
  const lines = parseHotbarLines(FILE)
  assert.equal(lines.length, 31)
  assert.deepEqual(hotbarBars(ENTRIES), [
    { bar: 1, pages: [1, 10] },
    { bar: 2, pages: [1, 2, 10] },
    { bar: 3, pages: [1] }
  ])
  assert.ok(!lines.some((l) => l.value.startsWith('E0,')))
})

test('bar 1, page 1 reads as the owner screenshot does, button for button', () => {
  assert.deepEqual(titles(1, 1), [
    'Melee Attack',
    'Disarm',
    'Taunt',
    'Heroic Leap',
    'Rampage',
    'Area Taunt',
    'Dragon Force',
    'Point Blank Fire',
    'Item 177934',
    'Sneak',
    'Mend',
    'Feign Death'
  ])
})

test('E120 and up is the AA numbered 120 less, as /alt list numbers it', () => {
  const aa = (code: string) => decodeHotbarLine({ bar: 1, page: 1, button: 1, value: `${code},@-1,0000000000000000,0,,` })
  assert.deepEqual([aa('E229'), aa('E451'), aa('E124'), aa('E167')].map((e) => [e.kind, e.id]), [
    ['aa', 109],
    ['aa', 331],
    ['aa', 4],
    ['aa', 47]
  ])
  assert.equal(aaName(331), 'Origin')
  assert.equal(aaName(4), 'Quick Buff')
  assert.equal(aaName(47), 'Cannibalization')
  assert.equal(aaName(14), 'Point Blank Fire')
  const unknown = shownEntry(aa('E99999'), NAMES)
  assert.deepEqual(unknown, { title: 'AA 99879', detail: "Not in the app's AA list", slot: null })
})

test('the Reincarnation AAs show the ability their button fires, as the screenshot does', () => {
  assert.deepEqual(titles(3, 1).slice(0, 2), ['Judgement', 'Thrash'])
  assert.equal(titles(3, 1)[11], 'Perfect Self')
  const row = hotbarRow(ENTRIES, 3, 1)
  assert.ok(row[0])
  assert.equal(shownEntry(row[0], NAMES).detail, 'AA 26036, Class Reincarnation: Shaman')
})

test('bar 2 holds the AAs, skills and items of the second screenshot', () => {
  const row = titles(2, 1)
  assert.equal(row[0], 'Cannibalization')
  assert.equal(row[1], 'Quick Buff')
  assert.equal(row[2], 'Bind Wound')
  assert.equal(row[3], 'Cloak of Treason +5')
  assert.equal(row[4], 'Harm Touch')
  assert.equal(row[8], 'Origin')
  assert.equal(row[10], 'Forage')
  assert.equal(row[11], '')
})

test('a macro button shows the file macro on that page and button, and links to it', () => {
  const row = hotbarRow(ENTRIES, 1, 10)
  assert.deepEqual(
    row.slice(0, 3).map((e) => (e === null ? null : shownEntry(e, NAMES))),
    [
      { title: 'MacroA', detail: 'Macro, page 2 button 9', slot: '2:9' },
      { title: 'MacroB', detail: 'Macro, page 2 button 10', slot: '2:10' },
      { title: 'MacroC', detail: 'Macro, page 2 button 11', slot: '2:11' }
    ]
  )
  const empty = shownEntry(decodeHotbarLine({ bar: 1, page: 1, button: 1, value: 'E50,@-1,0,0,,' }), NAMES)
  assert.deepEqual(empty, { title: 'Empty macro button', detail: 'Macro, page 5 button 3', slot: '5:3' })
  const builtIn = shownEntry(decodeHotbarLine({ bar: 1, page: 1, button: 1, value: 'E3,@-1,0,0,,' }), NAMES)
  assert.deepEqual(builtIn, { title: 'Built-in', detail: "The game's own macro, page 1 button 4", slot: null })
})

test('a combat ability is a spell id: its label, else the name main found, else the number', () => {
  assert.deepEqual(titles(2, 10).slice(0, 2), ['Skull Bash', 'Tendon Slice'])
  const bare = decodeHotbarLine({ bar: 1, page: 1, button: 1, value: 'P4928,@-1,0000000000000000,0,,' })
  assert.deepEqual(shownEntry(bare, NAMES), { title: 'Spell 4928', detail: 'Ability, spell 4928', slot: null })
  assert.equal(shownEntry(bare, { ...NAMES, spells: { '4928': 'Tendon Slice' } }).title, 'Tendon Slice')
  assert.deepEqual(unnamedSpellIds([...ENTRIES, bare, bare]), [4928])
})

test('items: the id and the name the game wrote, a name with a comma kept whole', () => {
  const e = decodeHotbarLine({ bar: 2, page: 1, button: 6, value: 'M-1,A624,aI8000u0001I7m00,4912,,Indicolite Breastplate +5' })
  assert.deepEqual([e.kind, e.id, e.label], ['item', 4912, 'Indicolite Breastplate +5'])
  const comma = decodeHotbarLine({ bar: 2, page: 1, button: 7, value: 'M0,A606,tok,11644,,Ring, of Things' })
  assert.deepEqual([comma.kind, comma.id, comma.label], ['item', 11644, 'Ring, of Things'])
})

test('a skill with no label is named from the labels the game wrote elsewhere; the rest stay raw', () => {
  const show = (value: string) => shownEntry(decodeHotbarLine({ bar: 1, page: 1, button: 1, value }), NAMES)
  assert.deepEqual(show('J29,@-1,0000000000000000,0,,'), { title: 'Hide', detail: 'Skill 29', slot: null })
  assert.deepEqual(show('J10,@-1,0000000000000000,0,,'), { title: 'Skill 10', detail: 'Skill 10', slot: null })
  assert.deepEqual(show('B0,@-1,0000000000000000,0,,'), { title: 'Melee Attack', detail: 'B0', slot: null })
  assert.deepEqual(show('B1,@-1,0000000000000000,0,,'), { title: 'B1', detail: 'Not decoded', slot: null })
  assert.deepEqual(show('G4,@-1,0000000000000000,0,,'), { title: 'G4', detail: 'Not decoded', slot: null })
  assert.deepEqual(show('U-1,A1,tok,0,,'), { title: 'U-1', detail: 'Not decoded', slot: null })
})

test('the macro-button counts come from the same lines', () => {
  assert.deepEqual(parseHotbarSlots(FILE), { '2:9': 1, '2:10': 1, '2:11': 1, '2:6': 1 })
})

test('a page row is twelve buttons, more when the file holds a higher one', () => {
  assert.equal(hotbarRow(ENTRIES, 1, 1).length, 12)
  assert.deepEqual(hotbarRow(ENTRIES, 1, 7), Array.from({ length: 12 }, () => null))
  const high = parseHotbarEntries('[HotButtons]\nPage1Button14=J9,@-1,0,0,Bind Wound,')
  assert.equal(hotbarRow(high, 1, 1).length, 14)
})
