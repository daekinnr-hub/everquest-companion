// The macros the app ships (owner, 2026-12-07: "2 macro's the users can add in: inventory Export, pet and other export"):
// each fits the game's limits, every line is a command the app reads, spaced a second apart the way commands.ts says a
// /pause runs; and adding or placing them reuses what the library holds and never replaces a button.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  BUILT_IN_MACROS,
  BUILT_IN_PAUSE,
  BUILT_IN_TAG,
  builtInsStatus,
  builtInsText,
  builtInsToPlace,
  ensureBuiltIns,
  libraryBuiltIn,
  pausedLines,
  putBuiltInsOn
} from '../src/shared/macros/builtIns'
import { characterLoadout } from '../src/shared/macros/characters'
import { MACRO_COMMANDS } from '../src/shared/macros/commands'
import { emptyLibrary, newMacro } from '../src/shared/macros/library'
import { BUTTONS_PER_PAGE, LINES, LINE_MAX, NAME_MAX, PAGES, PAUSE_MAX } from '../src/shared/macros/limits'
import { addSet, assignSlot, findSet, newSet, setToGameMacros } from '../src/shared/macros/sets'
import { slotKey } from '../src/shared/macros/socials'
import { unsavable } from '../src/shared/macros/unsavable'
import { validateMacro } from '../src/shared/macros/validate'
import { OUTPUT_KINDS } from '../src/shared/outputs/kinds'
import { LOG_COMMANDS } from '../src/shared/outputs/logCommands'
import type { CharacterFileMacros, MacroLibrary, Mint } from '../src/shared/macros/types'

function testMint(): Mint {
  let n = 0
  return { id: () => `m${String(++n)}`, now: () => 1000 }
}

const PAUSED = /^\/pause (\d+), (\/.+)$/

/** A line's command with its pause taken off, and the pause in tenths (null when it has none). */
function split(line: string): { pause: number | null; command: string } {
  const m = PAUSED.exec(line)
  return m ? { pause: Number(m[1]), command: m[2] } : { pause: null, command: line }
}

const exportInv = BUILT_IN_MACROS.find((b) => b.id === 'export-inv')!
const petAa = BUILT_IN_MACROS.find((b) => b.id === 'pet-aa')!

function withLayout(): { library: MacroLibrary; setId: string } {
  const set = newSet(testMint(), 'Mine')
  return { library: addSet(emptyLibrary(), { ...set, id: 'set' }), setId: 'set' }
}

test('the two built-ins are the agreed commands, a second apart', () => {
  assert.deepEqual(
    BUILT_IN_MACROS.map((b) => b.name),
    ['Export Inv', 'Pet & AA']
  )
  assert.deepEqual(exportInv.lines, ['/pause 10, /outputfile inventory', '/pause 10, /outputfile spellbook', '/pause 10, /outputfile faction', '/outputfile achievements'])
  assert.deepEqual(petAa.lines, ['/pause 10, /pet inventory check', '/pause 10, /alt list', '/pause 10, /who', '/pause 10, /friends', '/pet who leader'])
})

test('every built-in fits the game: name, line count, line length, colour; nothing to warn about or block a send', () => {
  for (const b of BUILT_IN_MACROS) {
    assert.ok(b.name.length <= NAME_MAX, b.name)
    assert.ok(b.lines.length <= LINES, b.name)
    for (const line of b.lines) assert.ok(line.length <= LINE_MAX, line)
    assert.deepEqual(validateMacro(b), [], b.name)
    assert.deepEqual(unsavable([{ page: 2, button: 1, name: b.name, color: b.color, lines: b.lines }]), [], b.name)
  }
})

test('every line is a command the app reads, with the /pause form commands.ts gives', () => {
  const known = new Set([...OUTPUT_KINDS.map((k) => k.command), ...LOG_COMMANDS.map((c) => c.command)])
  const pause = MACRO_COMMANDS.find((c) => c.command === '/pause')!
  assert.equal(pause.insert, `/pause ${String(BUILT_IN_PAUSE)}, `, 'the reference inserts the same pause')
  assert.match(pause.does, /Runs the command, then waits/, 'commands.ts: the line runs first, then waits')
  for (const b of BUILT_IN_MACROS) {
    b.lines.forEach((line, i) => {
      const { pause: tenths, command } = split(line)
      assert.ok(known.has(command), `${b.name}: ${command} is not a command the app reads`)
      if (i < b.lines.length - 1) {
        assert.equal(tenths, BUILT_IN_PAUSE, `${b.name} line ${String(i + 1)} waits about a second after its command`)
        assert.ok(line.startsWith(pause.insert))
        assert.ok(tenths <= PAUSE_MAX)
      } else {
        assert.equal(tenths, null, `${b.name}: the last line needs no wait`)
      }
    })
  }
  // the four exports the Exports menu lists, and every log command
  assert.deepEqual(new Set(exportInv.lines.map((l) => split(l).command)), new Set(['/outputfile inventory', '/outputfile spellbook', '/outputfile faction', '/outputfile achievements']))
  assert.deepEqual(new Set(petAa.lines.map((l) => split(l).command)), new Set(LOG_COMMANDS.map((c) => c.command)))
})

test('pausedLines: every command but the last waits', () => {
  assert.deepEqual(pausedLines(['/a', '/b', '/c'], 5), ['/pause 5, /a', '/pause 5, /b', '/c'])
  assert.deepEqual(pausedLines(['/a']), ['/a'])
  assert.deepEqual(pausedLines([]), [])
})

test('the Export Inv hover says to open the Bank, Dragon’s Hoard and Tradeskill Depot first', () => {
  assert.match(exportInv.hover, /Open your Bank, Dragon’s Hoard and Tradeskill Depot first\./)
  assert.match(petAa.hover, /log/)
})

test('ensureBuiltIns adds each once, tagged and with its hover as its note, and reuses them after', () => {
  const mint = testMint()
  const first = ensureBuiltIns(emptyLibrary(), mint)
  assert.equal(first.added, 2)
  assert.equal(first.library.macros.length, 2)
  for (const [i, b] of BUILT_IN_MACROS.entries()) {
    const m = first.library.macros.find((x) => x.id === first.ids[i])!
    assert.equal(m.name, b.name)
    assert.deepEqual(m.tags, [BUILT_IN_TAG])
    assert.equal(m.note, b.hover)
  }
  assert.ok(first.library.tags.includes(BUILT_IN_TAG))
  const again = ensureBuiltIns(first.library, mint)
  assert.equal(again.added, 0)
  assert.equal(again.library, first.library)
  assert.deepEqual(again.ids, first.ids)
})

test('a macro the library already holds with the same name, colour and lines is the built-in', () => {
  const mint = testMint()
  const own = newMacro(mint, exportInv, ['mine'])
  const library = { ...emptyLibrary(), macros: [own] }
  assert.equal(libraryBuiltIn(library, exportInv)?.id, own.id)
  const made = ensureBuiltIns(library, mint)
  assert.equal(made.added, 1)
  assert.equal(made.ids[0], own.id)
  // a renamed copy is the player's own macro, not the built-in
  assert.equal(libraryBuiltIn({ ...emptyLibrary(), macros: [{ ...own, name: 'Exports' }] }, exportInv), null)
})

test('putBuiltInsOn takes the first empty buttons from page 2 and replaces nothing', () => {
  const mint = testMint()
  let { library } = withLayout()
  const keep = newMacro(mint, { name: 'Assist', lines: ['/assist'] })
  library = assignSlot({ ...library, macros: [keep] }, 'set', slotKey(2, 1), keep.id)
  const status = builtInsStatus(library, findSet(library, 'set')!)
  assert.deepEqual(
    status.landing.map((l) => [l.builtIn.id, l.slot]),
    [
      ['export-inv', '2:2'],
      ['pet-aa', '2:3']
    ]
  )
  assert.equal(builtInsText(status), 'Goes: Export Inv on page 2, button 2 and Pet & AA on page 2, button 3.')
  const placed = putBuiltInsOn(library, 'set', mint)
  const game = setToGameMacros(placed, findSet(placed, 'set')!)
  assert.deepEqual(
    game.map((m) => [m.page, m.button, m.name]),
    [
      [2, 1, 'Assist'],
      [2, 2, 'Export Inv'],
      [2, 3, 'Pet & AA']
    ]
  )
  assert.deepEqual(unsavable(game), [])
  // both on now: a second put changes nothing
  assert.equal(putBuiltInsOn(placed, 'set', mint), placed)
  const after = builtInsStatus(placed, findSet(placed, 'set')!)
  assert.deepEqual(after.landing, [])
  assert.equal(builtInsText(after), 'Already here: Export Inv on page 2, button 2 and Pet & AA on page 2, button 3.')
})

test('one already on the layout: only the other is placed or offered to pick', () => {
  const mint = testMint()
  const base = withLayout()
  const ensured = ensureBuiltIns(base.library, mint, [petAa])
  const library = assignSlot(ensured.library, 'set', slotKey(5, 7), ensured.ids[0])
  const set = findSet(library, 'set')!
  const status = builtInsStatus(library, set)
  assert.deepEqual(status.on.map((s) => [s.builtIn.id, s.slot]), [['pet-aa', '5:7']])
  assert.deepEqual(status.landing.map((l) => [l.builtIn.id, l.slot]), [['export-inv', '2:1']])
  const pick = builtInsToPlace(library, set, mint)
  assert.equal(pick.ids.length, 1)
  assert.equal(pick.library.macros.find((m) => m.id === pick.ids[0])?.name, 'Export Inv')
})

test('a full layout: nothing lands, and the text says which have no button', () => {
  const mint = testMint()
  let { library } = withLayout()
  const filler = newMacro(mint, { name: 'Full', lines: ['/sit'] })
  library = { ...library, macros: [filler] }
  for (let page = 2; page <= PAGES; page++) {
    for (let button = 1; button <= BUTTONS_PER_PAGE; button++) library = assignSlot(library, 'set', slotKey(page, button), filler.id)
  }
  const status = builtInsStatus(library, findSet(library, 'set')!)
  assert.deepEqual(status.landing, [])
  assert.deepEqual(status.left.map((b) => b.id), ['export-inv', 'pet-aa'])
  assert.equal(builtInsText(status), 'No empty button for Export Inv and Pet & AA.')
  assert.equal(putBuiltInsOn(library, 'set', mint), library)
})

test('an unknown layout changes nothing', () => {
  const library = emptyLibrary()
  assert.equal(putBuiltInsOn(library, 'nope', testMint()), library)
})

test('characterLoadout: the named character on its newest loadout, case folded; null when the folder has none', () => {
  const file = (character: string, server: string, loadout: number, mtimeMs: number): CharacterFileMacros => ({
    file: `${character}_${server}_LO${String(loadout)}.ini`,
    character,
    server,
    loadout,
    macros: [],
    hotbars: {},
    hotbarButtons: [],
    mtimeMs,
    stamp: 'x',
    backups: { original: null, last: null }
  })
  const files = [file('Drywrought', 'oggok', 1, 10), file('Drywrought', 'oggok', 3, 30), file('Drywrought', 'oggok', 2, 20), file('Malkil', 'oggok', 1, 99)]
  assert.equal(characterLoadout(files, 'drywrought', 'Oggok')?.loadout, 3)
  assert.equal(characterLoadout(files, 'Malkil', 'oggok')?.loadout, 1)
  assert.equal(characterLoadout(files, 'Nobody', 'oggok'), null)
  assert.equal(characterLoadout(files, 'Malkil', 'teek'), null)
})
