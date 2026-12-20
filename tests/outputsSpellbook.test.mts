// THE `/outputfile spellbook` FORMAT (shared/outputs/spellbook.ts), the fourth graduated kind (2026-12-04).
//
// The fixture `tests/fixtures/Drywrought_oggok-WAR-Spellbook.txt` is a REAL dump from the Legends server
// (the owner's, 2026-09-10), committed verbatim: one `<level>\t<name>` row per spell in the book, 255 for a
// spell no class of the current loadout casts. The World map route reads its names (routePorts.ts).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { OTHER_LOADOUT_LEVEL, parseSpellbookDump } from '../src/shared/outputs/spellbook'
import { outputKind, parseOutput, preferredOutputFile } from '../src/main/outputs/kinds'
import { isOwnOutputFile } from '../src/shared/outputs/kinds'

const REAL = readFileSync(join(import.meta.dirname, 'fixtures', 'Drywrought_oggok-WAR-Spellbook.txt'), 'utf8')

test('the real dump: 352 spells, the book across loadouts (197 at 255, the rest the loadout`s own levels)', () => {
  const rows = parseSpellbookDump(REAL)
  assert.equal(rows.length, 352, 'every row of the real file is regular')
  assert.equal(rows.filter((r) => r.level === null).length, 197, '255 = no class of the current loadout casts it')
  const levels = rows.flatMap((r) => (r.level === null ? [] : [r.level]))
  assert.equal(Math.min(...levels), 1)
  assert.equal(Math.max(...levels), 50)
  assert.deepEqual(rows.find((r) => r.name === 'Gate'), { name: 'Gate', level: 5 })
  // The druid rings sit at 255 in a WAR loadout: the book holds another loadout's spells.
  assert.deepEqual(rows.find((r) => r.name === 'Ring of Lavastorm'), { name: 'Ring of Lavastorm', level: null })
  assert.equal(new Set(rows.map((r) => r.name)).size, rows.length, 'a name appears once')
})

test('the parser is strict: an irregular row is dropped, CR and blank lines are not rows', () => {
  const rows = parseSpellbookDump(`5\tGate\r\n\r\n255\tRing of Feerrott\r\nGate\r\n0\tNothing\r\n256\tToo High\r\nx\tBad\r\n12\t \r\n7\tShrink`)
  assert.deepEqual(rows, [
    { name: 'Gate', level: 5 },
    { name: 'Ring of Feerrott', level: null },
    { name: 'Shrink', level: 7 }
  ])
  assert.equal(OTHER_LOADOUT_LEVEL, 255)
  assert.deepEqual(parseSpellbookDump(''), [])
})

test('a column after the name (the 2026-12-15 Source column, if the dump gets it) never joins the name', () => {
  const rows = parseSpellbookDump(`5\tGate\tGranted\r\n255\tRing of Feerrott\tBought\r\n39\tCircle of Skyfire Mountains\t\r\n12\t\tDropped`)
  assert.deepEqual(rows, [
    { name: 'Gate', level: 5 },
    { name: 'Ring of Feerrott', level: null },
    { name: 'Circle of Skyfire Mountains', level: 39 }
  ])
})

test('the kind is graduated: verified name, parsed through the registry, its own file only', () => {
  const def = outputKind('spellbook')
  assert.equal(def.status, 'supported')
  assert.equal(def.fileKindVerified, true)
  assert.equal(def.command, '/outputfile spellbook')
  const parsed = parseOutput('spellbook', REAL)
  assert.ok(parsed.ok && parsed.data.kind === 'spellbook')
  assert.equal(parsed.data.spells.length, 352)
  // The class token rides the name as on the factions dump; the prefix rule resolves the character.
  const names = ['Malkil_oggok-SHM-Spellbook.txt', 'Drywrought_oggok-WAR-Spellbook.txt']
  assert.equal(preferredOutputFile(names, def, 'Drywrought', 'oggok'), 'Drywrought_oggok-WAR-Spellbook.txt')
  assert.ok(isOwnOutputFile('C:/EQ/Drywrought_oggok-WAR-Spellbook.txt', 'spellbook', 'Drywrought', 'oggok'))
  assert.equal(isOwnOutputFile('C:/EQ/Malkil_oggok-SHM-Spellbook.txt', 'spellbook', 'Drywrought', 'oggok'), false)
})
