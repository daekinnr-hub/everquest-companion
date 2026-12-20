// A macro moved, copied, swapped or deleted on a character's buttons, on one loadout or across the two of Side by
// side (fork #32; owner, 2026-12-16: "dragging and dropping should move", "holding CTRL while dragging should copy",
// "draging onto of another should swap"): what each does to both loadouts, that it is one Undo step, where a copy
// lands, what is said, and the hotbar warning of each loadout it touches.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { changedButtons, copyTarget, deletedText, dragText, movedText, touchedHotbarText, touchedLoadouts } from '../src/shared/macros/buttonMoves'
import { type ButtonAt, gameChanges, macroAt, moveButton } from '../src/shared/macros/buttons'
import { besideLoadout } from '../src/shared/macros/characters'
import { record, startHistory, undo } from '../src/shared/macros/history'
import { ensureCharacterLayouts } from '../src/shared/macros/layouts'
import { emptyLibrary, updateMacro } from '../src/shared/macros/library'
import { assignSlot, chosenSet } from '../src/shared/macros/sets'
import { characterFileKey } from '../src/shared/macros/socials'
import type { CharacterFileMacros, GameMacro, HotbarSlots, MacroLibrary, MacroSet, Mint } from '../src/shared/macros/types'

function testMint(prefix = 'm'): Mint {
  let n = 0
  return { id: () => `${prefix}${String(++n)}`, now: () => 1000 }
}

const macro = (page: number, button: number, name: string): GameMacro => ({ page, button, name, color: 0, lines: [`/say ${name}`] })

function file(character: string, loadout: number, macros: GameMacro[], { hotbars = {}, mtimeMs = 0 }: { hotbars?: HotbarSlots; mtimeMs?: number } = {}): CharacterFileMacros {
  return { file: `${character}_teek_LO${String(loadout)}.ini`, character, server: 'teek', loadout, macros, hotbars, hotbarButtons: [], mtimeMs, stamp: 'x', backups: { original: null, last: null } }
}

const ONE = file('Kal', 1, [macro(2, 1, 'Assist'), macro(2, 2, 'Pet'), macro(3, 1, 'Way')], { hotbars: { '2:1': 1 } })
const TWO = file('Kal', 2, [macro(2, 1, 'Mez'), macro(2, 2, 'Rez')], { hotbars: { '2:1': 2 } })

const start = (): MacroLibrary => ensureCharacterLayouts(emptyLibrary(), [ONE, TWO], testMint()).library

function setOf(library: MacroLibrary, f: CharacterFileMacros): MacroSet {
  const set = chosenSet(library, characterFileKey(f))
  assert.ok(set)
  return set
}

const at = (library: MacroLibrary, f: CharacterFileMacros, slot: string): ButtonAt => ({ setId: setOf(library, f).id, slot })
const name = (library: MacroLibrary, f: CharacterFileMacros, slot: string): string | null => macroAt(library, at(library, f, slot))?.name ?? null
const total = (library: MacroLibrary, f: CharacterFileMacros): number => gameChanges(library, setOf(library, f), f.macros).total

test('a drag to an empty button of the other loadout moves the macro, and each loadout counts its own change', () => {
  const library = start()
  const next = moveButton(library, { from: at(library, ONE, '2:1'), to: at(library, TWO, '2:5'), copy: false })
  assert.equal(name(next, ONE, '2:1'), null)
  assert.equal(name(next, TWO, '2:5'), 'Assist')
  assert.equal(total(next, ONE), 1)
  assert.equal(total(next, TWO), 1)
})

test('a drag onto a used button swaps the two, on one loadout and across two', () => {
  const library = start()
  const across = moveButton(library, { from: at(library, ONE, '2:1'), to: at(library, TWO, '2:2'), copy: false })
  assert.equal(name(across, ONE, '2:1'), 'Rez')
  assert.equal(name(across, TWO, '2:2'), 'Assist')
  const here = moveButton(library, { from: at(library, ONE, '2:1'), to: at(library, ONE, '3:1'), copy: false })
  assert.equal(name(here, ONE, '2:1'), 'Way')
  assert.equal(name(here, ONE, '3:1'), 'Assist')
  assert.equal(here.macros.length, library.macros.length, 'no macro is made or lost')
})

test('a copy to the other loadout is the same macro on both and replaces what it lands on, which stays in the library', () => {
  const library = start()
  const next = moveButton(library, { from: at(library, ONE, '2:1'), to: at(library, TWO, '2:1'), copy: true })
  assert.equal(macroAt(next, at(next, TWO, '2:1'))?.id, macroAt(next, at(next, ONE, '2:1'))?.id)
  assert.ok(next.macros.some((m) => m.name === 'Mez'))
  assert.equal(total(next, ONE), 0, 'the first loadout is as it was')
  assert.equal(total(next, TWO), 1)
})

test('a copy on the same loadout is a macro of its own: an edit of it leaves the first alone', () => {
  const library = start()
  const next = moveButton(library, { from: at(library, ONE, '2:1'), to: at(library, ONE, '2:3'), copy: true }, testMint('new'))
  const copy = macroAt(next, at(next, ONE, '2:3'))
  assert.ok(copy)
  assert.notEqual(copy.id, macroAt(next, at(next, ONE, '2:1'))?.id)
  const edited = updateMacro(next, copy.id, { name: 'Assist 2' }, 2000)
  assert.equal(name(edited, ONE, '2:1'), 'Assist')
  assert.equal(name(edited, ONE, '2:3'), 'Assist 2')
})

test('nothing to do returns the same library: an empty button, the same button, the same macro on both', () => {
  const library = start()
  const from = at(library, ONE, '2:1')
  assert.equal(moveButton(library, { from: at(library, ONE, '2:9'), to: from, copy: false }), library)
  assert.equal(moveButton(library, { from, to: from, copy: true }), library)
  assert.equal(moveButton(library, { from, to: { setId: 'gone', slot: '2:1' }, copy: false }), library)
  const both = assignSlot(library, setOf(library, TWO).id, '2:4', macroAt(library, from)?.id ?? null)
  const again = { from, to: at(both, TWO, '2:4'), copy: false }
  assert.equal(moveButton(both, again), both)
  assert.equal(movedText(both, again, 'Kal, Loadout 2'), 'Assist is on both buttons already.')
})

test('one Undo takes back a swap across two loadouts', () => {
  const library = start()
  const next = moveButton(library, { from: at(library, ONE, '2:1'), to: at(library, TWO, '2:1'), copy: false })
  const back = undo(record(startHistory(library), next, { field: null, at: 1 })).present
  assert.equal(name(back, ONE, '2:1'), 'Assist')
  assert.equal(name(back, TWO, '2:1'), 'Mez')
})

test('a copy made by a click goes to the first empty button of the page shown, else of the loadout, else nowhere', () => {
  let library = start()
  assert.equal(copyTarget(library, setOf(library, ONE), 3), '3:2')
  const id = library.macros[0].id
  for (let b = 1; b <= 12; b++) library = assignSlot(library, setOf(library, ONE).id, `3:${String(b)}`, id)
  assert.equal(copyTarget(library, setOf(library, ONE), 3), '2:3')
  for (let p = 2; p <= 10; p++) for (let b = 1; b <= 12; b++) library = assignSlot(library, setOf(library, ONE).id, `${String(p)}:${String(b)}`, id)
  assert.equal(copyTarget(library, setOf(library, ONE), 3), null)
})

test('what is said names the macros, the button and the other loadout, and what stays in the library', () => {
  const library = start()
  const from = at(library, ONE, '2:1')
  const say = (to: ButtonAt, copy: boolean): string => movedText(library, { from, to, copy }, 'Kal, Loadout 2')
  assert.equal(say(at(library, ONE, '2:4'), false), 'Moved Assist to page 2, button 4.')
  assert.equal(say(at(library, TWO, '2:4'), false), 'Moved Assist to page 2, button 4 of Kal, Loadout 2.')
  assert.equal(say(at(library, TWO, '2:1'), false), 'Swapped Assist and Mez.')
  assert.equal(say(at(library, ONE, '2:4'), true), 'Copied Assist to page 2, button 4.')
  assert.equal(say(at(library, TWO, '2:1'), true), 'Copied Assist over Mez on page 2, button 1 of Kal, Loadout 2. Mez stays in your library. An edit changes both.')
  assert.equal(deletedText(library, from.setId, ['2:1']), 'Deleted Assist from page 2, button 1. It stays in your library.')
  assert.equal(deletedText(library, from.setId, ['2:1', '2:2']), 'Deleted 2 macros from their buttons. They stay in your library.')
})

test('while dragging, the line says which of the two will happen, and onto what', () => {
  const library = start()
  const from = at(library, ONE, '2:1')
  const line = (over: ButtonAt | null, copy: boolean): string => Object.values(dragText(library, { from, over, copy })).join(' ')
  assert.equal(line(null, false), 'Moving. Hold Ctrl to copy.')
  assert.equal(line(null, true), 'Copying. Let go of Ctrl to move.')
  assert.equal(line(at(library, TWO, '2:1'), false), 'Swapping with Mez. Hold Ctrl to copy.')
  assert.equal(line(at(library, TWO, '2:1'), true), 'Copying over Mez. Let go of Ctrl to move.')
  assert.equal(line(from, false), 'Moving. Hold Ctrl to copy.', 'back over its own button')
})

test('the hotbar warning reads each loadout a move touches by its own file, and a copy only the one it lands on', () => {
  const library = start()
  const views = [ONE, TWO].map((f) => ({ file: f, set: setOf(library, f), name: `Loadout ${String(f.loadout)}` }))
  const warn = (slotOne: string, slotTwo: string, copy: boolean): string | null => {
    const move = { from: at(library, ONE, slotOne), to: at(library, TWO, slotTwo), copy }
    return touchedHotbarText(moveButton(library, move), touchedLoadouts(views, changedButtons(move)))
  }
  assert.equal(
    warn('2:1', '2:1', false),
    'Loadout 1: 1 hotbar button will change: page 2 button 1 was Assist, now Mez. Loadout 2: 2 hotbar buttons will change: page 2 button 1 was Mez, now Assist.'
  )
  assert.equal(warn('2:1', '2:5', false), 'Loadout 1: 1 hotbar button will change: page 2 button 1 was Assist and will be empty.')
  assert.equal(warn('2:1', '2:1', true), '2 hotbar buttons will change: page 2 button 1 was Mez, now Assist.')
  assert.equal(warn('2:2', '2:5', false), null)
})

test('the second loadout is the one asked for, else the same character\'s newest other one, else the newest of any', () => {
  const kal = [file('Kal', 1, [], { mtimeMs: 5 }), file('Kal', 2, [], { mtimeMs: 1 }), file('Kal', 3, [], { mtimeMs: 3 })]
  const zed = file('Zed', 1, [], { mtimeMs: 9 })
  const files = [...kal, zed]
  assert.equal(besideLoadout(files, kal[0], null), kal[2])
  assert.equal(besideLoadout(files, kal[0], characterFileKey(zed)), zed)
  assert.equal(besideLoadout(files, kal[0], characterFileKey(kal[0])), kal[2], 'never the one already shown')
  assert.equal(besideLoadout(files, zed, 'gone'), kal[0])
  assert.equal(besideLoadout([zed], zed, null), null)
})
