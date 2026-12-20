// Character aliases (Rulers of Kunark, 2026-12-08): one character per server, several names. The
// group and its primary (shared/characterAliases.ts), the disk evidence (main/log/characterAliases.ts),
// and the export rules that let any name of a group own its /outputfile dumps.

import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  characterKey,
  groupAliases,
  groupNames,
  groupOf,
  parseAccountCharacters,
  primaryName,
  priorLogsOf,
  shownCharacterName,
  withActiveGroup,
  withGroup,
  type AliasSighting
} from '../src/shared/characterAliases'
import { aliasGroupsIn, primaryIn } from '../src/main/log/characterAliases'
import { outputKind, preferredOutputFile, preferredOutputFileOf } from '../src/shared/outputs/kinds'
import { isOwnExport } from '../src/shared/gapHeld'
import { characterFlagId } from '../src/shared/characterFlags'

// The owner's install on launch day, as sightings.
const OWNER: AliasSighting[] = [
  { name: 'Drywrought', server: 'oggok', characterFiles: true, stored: true, firstSeen: Date.parse('2026-08-12') },
  { name: 'Kaltinril', server: 'oggok', stored: true, firstSeen: Date.parse('2026-12-08T11:15:52') },
  { name: 'Kaltinril', server: 'freeport', characterFiles: true, stored: true, firstSeen: Date.parse('2026-10-18') },
  { name: 'Valtari', server: 'neriak', characterFiles: true, firstSeen: Date.parse('2026-10-20') }
]

test('aliases: every name on one server is one character, the original name its primary', () => {
  const groups = groupAliases(OWNER)
  const oggok = groupOf(groups, 'kaltinril', 'Oggok')
  assert.deepEqual(oggok, { server: 'oggok', primary: 'Drywrought', names: ['Drywrought', 'Kaltinril'] })
  assert.equal(groupOf(groups, 'Drywrought', 'oggok'), oggok)
})

test('aliases: the same name on another server is another character (Kaltinril,freeport)', () => {
  const groups = groupAliases(OWNER)
  assert.deepEqual(groupOf(groups, 'Kaltinril', 'freeport'), { server: 'freeport', primary: 'Kaltinril', names: ['Kaltinril'] })
  assert.equal(primaryIn(groups, 'Kaltinril', 'freeport'), 'Kaltinril')
  assert.equal(primaryIn(groups, 'Kaltinril', 'oggok'), 'Drywrought')
})

test('aliases: a single-name character is its own primary, and its key is unchanged', () => {
  const groups = groupAliases(OWNER)
  const valtari = groupOf(groups, 'Valtari', 'neriak')
  assert.deepEqual(valtari, { server: 'neriak', primary: 'Valtari', names: ['Valtari'] })
  const ref = withGroup({ name: 'Valtari', server: 'neriak', logPath: 'x' }, valtari)
  assert.equal(ref.primary, undefined, 'no group of several: the ref is left as it was')
  assert.equal(characterKey(ref), 'valtari_neriak')
  assert.equal(shownCharacterName(ref), 'Valtari')
  assert.equal(primaryIn(groups, 'Nobody', 'nowhere'), 'Nobody', 'a name no group holds is its own primary')
})

test('aliases: the primary order is settings files, stored progress, seen first, then the name', () => {
  const s = (name: string, extra: Partial<AliasSighting> = {}): AliasSighting => ({ name, server: 'x', ...extra })
  assert.equal(groupAliases([s('B', { stored: true }), s('A', { characterFiles: true })])[0].primary, 'A')
  assert.equal(groupAliases([s('B', { firstSeen: 1 }), s('A', { stored: true, firstSeen: 9 })])[0].primary, 'A')
  assert.equal(groupAliases([s('A', { firstSeen: 9 }), s('B', { firstSeen: 1 })])[0].primary, 'B')
  assert.equal(groupAliases([s('b'), s('A')])[0].primary, 'A')
  // Listing order never decides.
  const shuffled = [...OWNER].reverse()
  assert.deepEqual(groupAliases(shuffled).find((g) => g.server === 'oggok'), groupAliases(OWNER).find((g) => g.server === 'oggok'))
})

test('aliases: sightings of one name in another case are one name', () => {
  const groups = groupAliases([
    { name: 'Drywrought', server: 'oggok', firstSeen: 5 },
    { name: 'drywrought', server: 'OGGOK', characterFiles: true, firstSeen: 3 },
    { name: 'Kaltinril', server: 'oggok', firstSeen: 4 }
  ])
  assert.equal(groups.length, 1)
  assert.deepEqual(groups[0].names, ['Drywrought', 'Kaltinril'])
})

test('aliases: an account file splits a server by account, and a name it does not list stands alone', () => {
  const ini = parseAccountCharacters(
    'Kaltinril',
    '[Characters]\r\nCharacter0=Drywrought,oggok\r\nCharacter1=Kaltinril,oggok\r\nCharacter2=Kaltinril,freeport\r\nnoise\r\n'
  )
  assert.equal(ini.characters.length, 3)
  const other = parseAccountCharacters('Friend', 'Character0=Zed,oggok\n')
  const groups = groupAliases(
    [...OWNER, { name: 'Malkil', server: 'oggok', firstSeen: Date.parse('2026-11-24') }, { name: 'Zed', server: 'oggok' }],
    [ini, other]
  )
  assert.deepEqual(groupOf(groups, 'Kaltinril', 'oggok')?.names, ['Drywrought', 'Kaltinril'])
  assert.deepEqual(groupOf(groups, 'Malkil', 'oggok')?.names, ['Malkil'], 'not on any account: its own character')
  assert.deepEqual(groupOf(groups, 'Zed', 'oggok')?.names, ['Zed'], 'another account: another character')
  // A server no account file lists keeps the server rule.
  assert.deepEqual(groupOf(groups, 'Valtari', 'neriak')?.names, ['Valtari'])
})

test('aliases: keys, names and the shown name of an alias', () => {
  const group = groupOf(groupAliases(OWNER), 'Kaltinril', 'oggok')
  const ref = withGroup({ name: 'Kaltinril', server: 'oggok', logPath: 'eqlog_Kaltinril_oggok.txt' }, group)
  assert.equal(primaryName(ref), 'Drywrought')
  assert.deepEqual(groupNames(ref), ['Drywrought', 'Kaltinril'])
  assert.equal(characterKey(ref), 'drywrought_oggok', "the primary's key: the existing store key")
  assert.equal(characterFlagId(ref), 'drywrought_oggok')
  assert.equal(shownCharacterName(ref), 'Kaltinril (Drywrought)')
  // A bare name (the engine's character snapshot) takes the attached character's group...
  assert.equal(characterKey(withActiveGroup({ name: 'kaltinril', server: 'oggok' }, ref)), 'drywrought_oggok')
  // ...but never another server's, nor a name outside it.
  assert.equal(characterKey(withActiveGroup({ name: 'Kaltinril', server: 'freeport' }, ref)), 'kaltinril_freeport')
  assert.equal(characterKey(withActiveGroup({ name: 'Malkil', server: 'oggok' }, ref)), 'malkil_oggok')
  assert.equal(characterKey(withActiveGroup({ name: 'Malkil', server: 'oggok' }, null)), 'malkil_oggok')
})

/** A temp install: `<root>`, `<root>/Logs`, `<root>/Logs/companion-archive`, `<root>/userdata`. */
function install(t: TestContext, files: string[]): { root: string; logsDir: string; archiveDir: string } {
  const root = mkdtempSync(join(tmpdir(), 'eq-alias-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const logsDir = join(root, 'Logs')
  const archiveDir = join(logsDir, 'companion-archive')
  mkdirSync(archiveDir, { recursive: true })
  mkdirSync(join(root, 'userdata'))
  for (const f of files) {
    const [rel, text] = f.split('|')
    writeFileSync(join(root, rel), text ?? '')
  }
  return { root, logsDir, archiveDir }
}

test('aliases on disk: the launch-day install groups Kaltinril with Drywrought on oggok', (t) => {
  const f = install(t, [
    'Logs/eqlog_Drywrought_oggok.txt',
    'Logs/eqlog_Kaltinril_oggok.txt',
    'Logs/eqlog_Kaltinril_freeport.txt',
    'Logs/eqlog_Malkil_oggok.txt',
    'Logs/companion-archive/eqlog_Drywrought_oggok_2026-08-12_to_2026-10-06.log.gz',
    'Drywrought_oggok_LO1.ini',
    'UI_Drywrought_oggok_LO1.ini',
    'Kaltinril_freeport_LO1.ini',
    'Kaltinril_oggok-Inventory.txt',
    'Drywrought_oggok-WAR-Spellbook.txt',
    'Drywrought_oggok-WAR-Factions.txt',
    'Malkil_oggok-Inventory.txt',
    'Neon Knights_oggok-20261207-200121.txt',
    'userdata/LF_Drywrought_oggok.ini',
    'Kaltinril_characters.ini|[Characters]\nCharacter0=Drywrought,oggok\nCharacter1=Kaltinril,oggok\nCharacter3=Kaltinril,freeport\n'
  ])
  const groups = aliasGroupsIn({ ...f, storedIds: ['drywrought_oggok', 'kaltinril_oggok'] })
  assert.deepEqual(groupOf(groups, 'Kaltinril', 'oggok'), { server: 'oggok', primary: 'Drywrought', names: ['Drywrought', 'Kaltinril'] })
  assert.deepEqual(groupOf(groups, 'Kaltinril', 'freeport')?.names, ['Kaltinril'])
  assert.deepEqual(groupOf(groups, 'Malkil', 'oggok')?.names, ['Malkil'])
  assert.equal(groupOf(groups, 'Neon Knights', 'oggok'), null, 'a guild export is no character')
  assert.equal(groups.some((g) => g.server.toLowerCase().startsWith('oggok-')), false, 'a class export (`-WAR-Spellbook`) names the server oggok, not oggok-WAR')
})

test('aliases on disk: with no account file, every name on a server is the character', (t) => {
  const f = install(t, ['Logs/eqlog_Drywrought_oggok.txt', 'Logs/eqlog_Kaltinril_oggok.txt', 'Drywrought_oggok_LO1.ini'])
  const groups = aliasGroupsIn({ ...f, storedIds: [] })
  assert.deepEqual(groupOf(groups, 'kaltinril', 'oggok'), { server: 'oggok', primary: 'Drywrought', names: ['Drywrought', 'Kaltinril'] })
})

test('aliases on disk: a folder that cannot be read groups nothing and throws nothing', () => {
  const missing = join(tmpdir(), 'eq-alias-missing-folder-for-test')
  assert.deepEqual(aliasGroupsIn({ root: missing, logsDir: missing, archiveDir: missing, storedIds: [] }), [])
})

test('exports: any name of the group owns its dumps, the newest wins', () => {
  const inv = outputKind('inventory')
  const newestFirst = ['Kaltinril_oggok-Inventory.txt', 'Drywrought_oggok-Inventory.txt', 'Malkil_oggok-Inventory.txt']
  assert.equal(preferredOutputFileOf(newestFirst, inv, ['Drywrought', 'Kaltinril'], 'oggok'), 'Kaltinril_oggok-Inventory.txt')
  assert.equal(preferredOutputFileOf([...newestFirst].reverse(), inv, ['Drywrought', 'Kaltinril'], 'oggok'), 'Drywrought_oggok-Inventory.txt')
  // The factions dump's class token: each name keeps its own prefix rule.
  const fac = outputKind('faction')
  assert.equal(preferredOutputFileOf(['Other_x-WAR-Factions.txt', 'Kaltinril_oggok-SHD-Factions.txt', 'Drywrought_oggok-WAR-Factions.txt'], fac, ['Drywrought', 'Kaltinril'], 'oggok'), 'Kaltinril_oggok-SHD-Factions.txt')
  // No name owns one: the newest file, as for one name.
  assert.equal(preferredOutputFileOf(['Malkil_oggok-Inventory.txt'], inv, ['Drywrought', 'Kaltinril'], 'oggok'), 'Malkil_oggok-Inventory.txt')
  assert.equal(preferredOutputFileOf([], inv, ['Drywrought', 'Kaltinril'], 'oggok'), null)
})

test('exports: one name is preferredOutputFile exactly', () => {
  const inv = outputKind('inventory')
  for (const files of [
    ['Kaltinril_oggok-Inventory.txt', 'Drywrought_oggok-Inventory.txt'],
    ['Drywrought-Inventory.txt', 'Drywrought_oggok-Inventory.txt'],
    ['Malkil_oggok-Inventory.txt']
  ]) {
    assert.equal(preferredOutputFileOf(files, inv, ['Drywrought'], 'oggok'), preferredOutputFile(files, inv, 'Drywrought', 'oggok'))
  }
  assert.equal(preferredOutputFileOf(['A_x-Inventory.txt'], inv, [], undefined), 'A_x-Inventory.txt')
})

test("exports: a held-items reader accepts any name of the group, and still refuses another's", () => {
  const path = 'C:/EQ/Kaltinril_oggok-Inventory.txt'
  assert.equal(isOwnExport(path, 'Drywrought', 'oggok'), false, 'one name: as before')
  assert.equal(isOwnExport(path, ['Drywrought', 'Kaltinril'], 'oggok'), true)
  assert.equal(isOwnExport('C:/EQ/Malkil_oggok-Inventory.txt', ['Drywrought', 'Kaltinril'], 'oggok'), false)
  assert.equal(isOwnExport('C:/EQ/Kaltinril_freeport-Inventory.txt', ['Drywrought', 'Kaltinril'], 'oggok'), false)
})

test("priorLogs: the group's other logs on its server, never its own, never another server's", () => {
  const listed = [
    { name: 'Drywrought', server: 'oggok', logPath: 'L/eqlog_Drywrought_oggok.txt' },
    { name: 'Kaltinril', server: 'oggok', logPath: 'L/eqlog_Kaltinril_oggok.txt' },
    { name: 'Kaltinril', server: 'freeport', logPath: 'L/eqlog_Kaltinril_freeport.txt' },
    { name: 'Malkil', server: 'oggok', logPath: 'L/eqlog_Malkil_oggok.txt' }
  ]
  const kal = { name: 'Kaltinril', server: 'oggok', logPath: 'L/eqlog_Kaltinril_oggok.txt', primary: 'Drywrought', aliases: ['Drywrought', 'Kaltinril'] }
  assert.deepEqual(priorLogsOf(kal, listed), ['L/eqlog_Drywrought_oggok.txt'])
  assert.deepEqual(priorLogsOf({ ...kal, name: 'Drywrought', logPath: 'L/EQLOG_Drywrought_oggok.txt' }, listed), ['L/eqlog_Kaltinril_oggok.txt'])
  assert.deepEqual(priorLogsOf({ name: 'Kaltinril', server: 'freeport', logPath: 'L/eqlog_Kaltinril_freeport.txt' }, listed), [], 'one name: no prior logs')
})
