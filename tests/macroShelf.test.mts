// The library beside a character's buttons (owner, 2026-12-07, "build the macro drag and search stuff"): its search
// finds a macro by name, command line or tag, Built-in first; a drop on an empty button places, on a used one Replace
// keeps the old macro in the library and Swap trades buttons or moves the old one to the first empty button.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BUILT_IN_MACROS, libraryBuiltIn } from '../src/shared/macros/builtIns'
import { addMacro, emptyLibrary, findMacro, newMacro } from '../src/shared/macros/library'
import { addSet, assignSlot, findSet, newSet } from '../src/shared/macros/sets'
import {
  canSwap,
  dropPlan,
  parseShelfDrag,
  pickName,
  placeOnButton,
  shelfDragText,
  shelfList,
  shelfPicks,
  swapText
} from '../src/shared/macros/shelf'
import type { MacroLibrary, MacroSet, Mint } from '../src/shared/macros/types'

function testMint(): Mint {
  let n = 0
  return { id: () => `m${String(++n)}`, now: () => 1000 }
}

/** A library with three macros of the player's and one layout: Assist on page 2 button 1, Heal on button 2. */
function fixture(): MacroLibrary {
  const mint = testMint()
  let library = emptyLibrary()
  library = addMacro(library, { ...newMacro(mint, { name: 'Assist', lines: ['/assist', '/attack on'] }, ['offense']), id: 'assist' })
  library = addMacro(library, { ...newMacro(mint, { name: 'Heal', lines: ['/cast 1'] }, ['healing']), id: 'heal' })
  library = addMacro(library, { ...newMacro(mint, { name: 'Camp', lines: ['/camp desktop'] }), id: 'camp' })
  library = addSet(library, { ...newSet(mint, 'Drywrought'), id: 'set' })
  library = assignSlot(library, 'set', '2:1', 'assist')
  return assignSlot(library, 'set', '2:2', 'heal')
}

function set(library: MacroLibrary): MacroSet {
  const found = findSet(library, 'set')
  assert.ok(found)
  return found
}

const slots = (library: MacroLibrary): Record<string, string> => set(library).slots

test('shelfList finds a macro by its name, a command line or a tag, and every word must match', () => {
  const library = fixture()
  const ids = (q: string): string[] => shelfList(library, q).yours.map((m) => m.id)
  assert.deepEqual(ids('heal'), ['heal'], 'name or tag')
  assert.deepEqual(ids('/attack'), ['assist'], 'a line past the first')
  assert.deepEqual(ids('offense'), ['assist'], 'a tag')
  assert.deepEqual(ids('CAMP desktop'), ['camp'], 'case folded, every word')
  assert.deepEqual(ids('camp offense'), [], 'every word must match')
  assert.equal(shelfList(library, '').yours.length, 3, 'an empty search lists everything')
})

test('shelfList puts the built-ins first and finds them by name, command, tag or "built-in"', () => {
  const library = fixture()
  assert.deepEqual(
    shelfList(library, '').builtIns.map((b) => b.id),
    BUILT_IN_MACROS.map((b) => b.id)
  )
  assert.deepEqual(
    shelfList(library, 'outputfile spellbook').builtIns.map((b) => b.id),
    ['export-inv']
  )
  assert.deepEqual(
    shelfList(library, '/alt list').builtIns.map((b) => b.id),
    ['pet-aa']
  )
  assert.equal(shelfList(library, 'exports').builtIns.length, 2, 'their tag')
  assert.equal(shelfList(library, 'built-in').builtIns.length, 2, 'their group name')
  assert.equal(shelfList(library, 'assist').builtIns.length, 0)
  const picks = shelfPicks(shelfList(library, ''))
  assert.deepEqual(picks.slice(0, 3), [
    { kind: 'built-in', id: 'export-inv' },
    { kind: 'built-in', id: 'pet-aa' },
    { kind: 'macro', id: 'camp' }
  ])
})

test('a built-in the library already holds is listed once, under Built-in', () => {
  const placed = placeOnButton(fixture(), { setId: 'set', slot: '2:3', pick: { kind: 'built-in', id: 'export-inv' }, how: 'replace' }, testMint())
  const list = shelfList(placed, '')
  assert.equal(list.builtIns.length, 2)
  assert.equal(list.yours.length, 3, 'not again under Yours')
})

test('a dragged row round-trips through its text, and anything else is not a row', () => {
  for (const pick of [
    { kind: 'macro', id: 'a:b' },
    { kind: 'built-in', id: 'pet-aa' }
  ] as const) {
    assert.deepEqual(parseShelfDrag(shelfDragText(pick)), pick)
  }
  for (const text of ['', '2:1', 'macro:', 'built-in:nope', 'other:x']) assert.equal(parseShelfDrag(text), null, text)
})

test('placeOnButton puts a macro on an empty button', () => {
  const library = fixture()
  const placed = placeOnButton(library, { setId: 'set', slot: '2:4', pick: { kind: 'macro', id: 'camp' } })
  assert.equal(slots(placed)['2:4'], 'camp')
  assert.equal(slots(library)['2:4'], undefined, 'the old library is left alone')
  assert.equal(dropPlan(library, set(library), '2:4', { kind: 'macro', id: 'camp' }).holder, null)
})

test('placeOnButton with a built-in adds it to the library once, then places it', () => {
  const mint = testMint()
  const placed = placeOnButton(fixture(), { setId: 'set', slot: '2:4', pick: { kind: 'built-in', id: 'pet-aa' }, how: 'replace' }, mint)
  const macro = libraryBuiltIn(placed, BUILT_IN_MACROS[1])
  assert.ok(macro)
  assert.equal(slots(placed)['2:4'], macro.id)
  const again = placeOnButton(placed, { setId: 'set', slot: '2:5', pick: { kind: 'built-in', id: 'pet-aa' }, how: 'replace' }, mint)
  assert.equal(again.macros.length, placed.macros.length, 'not added twice')
  assert.equal(slots(again)['2:5'], macro.id)
  assert.equal(pickName(fixture(), { kind: 'built-in', id: 'pet-aa' }), 'Pet & AA', 'named before it is in the library')
})

test('Replace puts the macro on a used button and keeps the old one in the library', () => {
  const library = fixture()
  const plan = dropPlan(library, set(library), '2:1', { kind: 'macro', id: 'camp' })
  assert.equal(plan.holder?.id, 'assist')
  assert.equal(plan.same, false)
  const replaced = placeOnButton(library, { setId: 'set', slot: '2:1', pick: { kind: 'macro', id: 'camp' }, how: 'replace' })
  assert.equal(slots(replaced)['2:1'], 'camp')
  assert.ok(findMacro(replaced, 'assist'), 'Assist is still in the library')
  assert.ok(!Object.values(slots(replaced)).includes('assist'), 'and off the buttons')
})

test('Swap trades two buttons when the dropped macro already sits on this layout', () => {
  const library = fixture()
  const plan = dropPlan(library, set(library), '2:1', { kind: 'macro', id: 'heal' })
  assert.equal(plan.from, '2:2')
  assert.ok(canSwap(plan))
  assert.equal(swapText(plan), 'Assist goes to page 2, button 2, where this one was')
  const swapped = placeOnButton(library, { setId: 'set', slot: '2:1', pick: { kind: 'macro', id: 'heal' }, how: 'swap' })
  assert.equal(slots(swapped)['2:1'], 'heal')
  assert.equal(slots(swapped)['2:2'], 'assist')
})

test('Swap moves the old macro to the first empty button when the dropped one is on no button here', () => {
  const library = fixture()
  const plan = dropPlan(library, set(library), '2:1', { kind: 'macro', id: 'camp' })
  assert.equal(plan.from, null)
  assert.equal(plan.free, '2:3')
  assert.equal(swapText(plan), 'Assist moves to page 2, button 3, the first empty button')
  const swapped = placeOnButton(library, { setId: 'set', slot: '2:1', pick: { kind: 'macro', id: 'camp' }, how: 'swap' })
  assert.equal(slots(swapped)['2:1'], 'camp')
  assert.equal(slots(swapped)['2:3'], 'assist')
  assert.equal(slots(swapped)['2:2'], 'heal')
})

test('a drop on the button that already holds the macro, an unknown row or an unknown layout changes nothing', () => {
  const library = fixture()
  const plan = dropPlan(library, set(library), '2:1', { kind: 'macro', id: 'assist' })
  assert.ok(plan.same)
  assert.ok(!canSwap(plan))
  assert.equal(placeOnButton(library, { setId: 'set', slot: '2:1', pick: { kind: 'macro', id: 'assist' }, how: 'swap' }), library)
  assert.equal(placeOnButton(library, { setId: 'set', slot: '2:1', pick: { kind: 'macro', id: 'gone' }, how: 'swap' }), library)
  assert.equal(placeOnButton(library, { setId: 'nope', slot: '2:4', pick: { kind: 'macro', id: 'camp' } }), library)
})

test('Swap cannot be done on a full layout when the dropped macro is on no button', () => {
  let library = fixture()
  for (let page = 2; page <= 10; page++) {
    for (let button = 1; button <= 12; button++) {
      const slot = `${String(page)}:${String(button)}`
      if (!(slot in slots(library))) library = assignSlot(library, 'set', slot, 'heal')
    }
  }
  const plan = dropPlan(library, set(library), '2:1', { kind: 'macro', id: 'camp' })
  assert.equal(plan.free, null)
  assert.ok(!canSwap(plan))
  assert.equal(swapText(plan), 'No empty button to move it to')
  assert.equal(placeOnButton(library, { setId: 'set', slot: '2:1', pick: { kind: 'macro', id: 'camp' }, how: 'swap' }), library)
})
