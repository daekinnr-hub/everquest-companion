// Discard and "Use the game's version" (owner, 2026-12-07: "how do I cancel my edits?"): every
// unsent change of a character thrown away, or one button's, back to what the game file holds,
// as one Undo step. Pure: nothing is written to the game folder.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gameChanges, moveSlot, placeNewMacro } from '../src/shared/macros/buttons'
import { discardChanges, gameConflicts, mergeGameFiles, takeGameButton } from '../src/shared/macros/gameMerge'
import { record, startHistory, undo } from '../src/shared/macros/history'
import { emptyLibrary, findMacro, updateMacro } from '../src/shared/macros/library'
import { assignSlot, chosenSet } from '../src/shared/macros/sets'
import type { CharacterFileMacros, GameMacro, MacroLibrary, MacroSet, Mint } from '../src/shared/macros/types'

function testMint(): Mint {
  let n = 0
  return { id: () => `m${String(++n)}`, now: () => 1000 }
}

const macro = (button: number, name: string, line = `/say ${name}`): GameMacro => ({ page: 2, button, name, color: 0, lines: [line] })
const A = macro(1, 'Assist')
const B = macro(2, 'Forage')
const C = macro(3, 'Camp')
const GAME = [A, B, C]
const KEY = 'dry_oggok_lo1'
const OTHER_KEY = 'zed_oggok_lo1'

function file(macros: GameMacro[], character = 'Dry'): CharacterFileMacros {
  return {
    file: `${character}_oggok_LO1.ini`,
    character,
    server: 'oggok',
    loadout: 1,
    macros,
    hotbars: {},
    hotbarButtons: [],
    mtimeMs: 0,
    stamp: 'x',
    backups: { original: null, last: null }
  }
}

function start(): { library: MacroLibrary; set: MacroSet; mint: Mint } {
  const mint = testMint()
  const library = mergeGameFiles(emptyLibrary(), [file(GAME), file([], 'Zed')], mint).library
  const set = chosenSet(library, KEY)
  assert.ok(set)
  return { library, set, mint }
}

const total = (library: MacroLibrary): number => {
  const set = chosenSet(library, KEY)
  assert.ok(set)
  return gameChanges(library, set, GAME).total
}

test('nothing to discard returns the same library', () => {
  const { library, mint } = start()
  assert.equal(discardChanges(library, KEY, GAME, mint), library)
  assert.equal(discardChanges(library, 'nobody_oggok_lo1', GAME, mint), library)
})

test('an edit made only on this button goes back in place: same macro, no copy left behind', () => {
  const { library, set, mint } = start()
  const id = set.slots['2:1']
  const edited = updateMacro(library, id, { lines: ['/assist group'] }, 2000)
  assert.equal(total(edited), 1)
  const back = discardChanges(edited, KEY, GAME, mint)
  assert.equal(total(back), 0)
  assert.equal(back.macros.length, library.macros.length)
  assert.deepEqual(findMacro(back, id)?.lines, A.lines)
})

test('a swap is undone with the same macros, so tags and notes stay with them', () => {
  const { library, set, mint } = start()
  const swapped = moveSlot(library, set.id, '2:1', '2:2')
  assert.equal(total(swapped), 2)
  const back = discardChanges(swapped, KEY, GAME, mint)
  const after = chosenSet(back, KEY)
  assert.ok(after)
  assert.deepEqual(after.slots, set.slots)
  assert.equal(back.macros.length, library.macros.length)
})

test('a new button empties and a removed one comes back; every count of the review goes', () => {
  const { library, set, mint } = start()
  const placed = placeNewMacro(library, set.id, '2:5', mint)
  const removed = assignSlot(placed.library, set.id, '2:3', null)
  assert.equal(total(removed), 2)
  const back = discardChanges(removed, KEY, GAME, mint)
  assert.equal(total(back), 0)
  const after = chosenSet(back, KEY)
  assert.ok(after)
  assert.equal(after.slots['2:3'], set.slots['2:3'])
  assert.ok(!('2:5' in after.slots))
  // The new macro stays in the library, off every button.
  assert.ok(placed.macro && findMacro(back, placed.macro.id))
})

test('a macro edited where it also sits elsewhere keeps the edit there; this button gets the game copy', () => {
  const { library, set, mint } = start()
  const other = chosenSet(library, OTHER_KEY)
  assert.ok(other)
  const id = set.slots['2:2']
  const shared = assignSlot(library, other.id, '2:7', id)
  const edited = updateMacro(shared, id, { lines: ['/forage now'], tags: ['tradeskill'] }, 2000)
  const back = discardChanges(edited, KEY, GAME, mint)
  assert.equal(total(back), 0)
  assert.deepEqual(findMacro(back, id)?.lines, ['/forage now'])
  const after = chosenSet(back, KEY)
  assert.ok(after)
  const fresh = findMacro(back, after.slots['2:2'])
  assert.notEqual(fresh?.id, id)
  assert.deepEqual(fresh?.lines, B.lines)
  assert.deepEqual(fresh?.tags, ['tradeskill'])
})

test('discard takes every "changed in game too" mark off, and one Undo brings it all back', () => {
  const { library, set, mint } = start()
  const mine = updateMacro(library, set.slots['2:1'], { lines: ['/assist mine'] }, 2000)
  const theirs = [macro(1, 'Assist', '/assist theirs'), B, C]
  const clashed = mergeGameFiles(mine, [file(theirs), file([], 'Zed')], mint).library
  assert.deepEqual(gameConflicts(clashed, KEY), ['2:1'])
  const back = discardChanges(clashed, KEY, theirs, mint)
  assert.deepEqual(gameConflicts(back, KEY), [])
  assert.equal(back.conflicts, undefined)
  const history = record(startHistory(clashed), back, { field: null, at: 0 })
  assert.equal(undo(history).present, clashed)
})

test('"Use the game\'s version" changes that one button and its mark only', () => {
  const { library, set, mint } = start()
  const a = updateMacro(library, set.slots['2:1'], { lines: ['/assist x'] }, 2000)
  const both = updateMacro(a, set.slots['2:2'], { lines: ['/forage x'] }, 2000)
  const marked: MacroLibrary = { ...both, conflicts: { [KEY]: ['2:1', '2:2'] } }
  const one = takeGameButton(marked, { fileKey: KEY, slot: '2:1', gameMacros: GAME }, mint)
  assert.equal(total(one), 1)
  assert.deepEqual(gameConflicts(one, KEY), ['2:2'])
  assert.deepEqual(findMacro(one, set.slots['2:1'])?.lines, A.lines)
  assert.deepEqual(findMacro(one, set.slots['2:2'])?.lines, ['/forage x'])
})

test('"Use the game\'s version" on a button the game has empty empties it', () => {
  const { library, set, mint } = start()
  const placed = placeNewMacro(library, set.id, '2:9', mint).library
  const back = takeGameButton(placed, { fileKey: KEY, slot: '2:9', gameMacros: GAME }, mint)
  assert.equal(total(back), 0)
  assert.equal(takeGameButton(library, { fileKey: KEY, slot: '2:9', gameMacros: GAME }, mint), library)
})
