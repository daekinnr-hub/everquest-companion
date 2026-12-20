// The character's own standing beside a step's "Raises X" / "Lowers X" line (owner 2026-12-07: "can we list
// our current faction next to this?", sketched "yours [-348 / 2000]", "yours [max]", "yours (-2000)"). The
// words, max / min, the colour by whether the change helps, the hover, and the join past the page's spelling.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseFactionsDump } from '../src/shared/outputs/factions'
import { QUEST_FACTION_FLOOR, questFactionYours, questGraphRaises, questYoursRowFor, questYoursState, type QuestYoursInput, type QuestYoursRow } from '../src/shared/quests/questFactionYours'

const row = (name: string, standing: number, cap = 2000, more: Partial<QuestYoursRow> = {}): QuestYoursRow => ({ name, standing, cap, drift: 0, exact: true, label: 'dubious', ...more })
const age = (ts: number): string => (ts === 1000 ? '1 day ago' : '')
const yours = (x: Partial<QuestYoursInput> & Pick<QuestYoursInput, 'row'>): ReturnType<typeof questFactionYours> => questFactionYours({ faction: x.row?.name ?? 'Keepers of the Art', up: true, hasExport: true, age, ...x })

test('the words: a number of the cap between, max at the cap, min at the floor, ? with none', () => {
  assert.equal(yours({ row: row('Keepers of the Art', -348) }).text, 'yours -348 / 2000')
  assert.equal(yours({ row: row('King Tearis Thex', 2000, 2000) }).text, 'yours max')
  assert.equal(yours({ row: row('Clerics of Tunare', 1500, 1500) }).text, 'yours max', "the faction's own cap, not 2000")
  assert.equal(yours({ row: row('The Dead', -2000), up: false }).text, 'yours min')
  assert.equal(yours({ row: undefined, faction: 'The Dead' }).text, 'yours ?')
  assert.equal(questYoursState({ standing: 1999, cap: 2000 }), 'mid')
  assert.equal(questYoursState({ standing: QUEST_FACTION_FLOOR - 5, cap: 2000 }), 'min')
})

test('no standing: the hover says to type /outputfile faction, and whether an export is loaded at all', () => {
  assert.equal(yours({ row: undefined, faction: 'The Dead' }).title, 'Your faction export has no row for The Dead: type /outputfile faction in game.')
  assert.equal(yours({ row: undefined, faction: 'The Dead', hasExport: false }).title, 'No faction export is loaded: type /outputfile faction in game.')
  assert.equal(yours({ row: undefined }).tone, 'plain')
})

test('colour by whether the change helps', () => {
  assert.equal(yours({ row: row('Keepers of the Art', -348) }).tone, 'good', 'a raise toward max')
  assert.equal(yours({ row: row('King Tearis Thex', 2000) }).tone, 'good', 'green at the cap too')
  const down = (more: Partial<QuestYoursInput>, r = row('The Dead', 0)): string => yours({ row: r, up: false, ...more }).tone
  assert.equal(down({ neededAt: 'Warmly' }), 'bad', 'a gate in the plan needs it')
  assert.equal(down({ raisedElsewhere: true }), 'warn', 'the plan raises it at another step')
  assert.equal(down({}, row('Priests of Life', 2000)), 'warn', 'takes you off max')
  assert.equal(down({}), 'plain')
  assert.equal(down({ neededAt: 'Warmly', ignored: true }), 'plain', 'an ignored faction stays quiet')
  assert.equal(down({ neededAt: 'Warmly' }, row('The Dead', -2000)), 'plain', 'at the floor it costs nothing more')
})

test('the hover: the /con word the points mean, the distance to max, the export age and the log since', () => {
  const t = yours({ row: row('Keepers of the Art', -348, 2000, { drift: 20, label: 'dubious' }), exportAt: 1000 }).title
  assert.equal(t, 'Keepers of the Art: -348 points (≈ dubious before race/deity)\n2348 to max (2000). From your faction export (1 day ago), +20 from your log since.')
  const off = yours({ row: row('King Tearis Thex', 2000, 2000, { exact: false, label: 'ally' }) }).title
  assert.equal(off, 'King Tearis Thex: 2000 points (≈ ally before race/deity)\nAt the max for this faction. From your faction export; your log may not reach back to the export, so it may be off.')
  assert.match(yours({ row: row('The Dead', 0), up: false, neededAt: 'Warmly' }).title, /\nA step of this plan needs The Dead Warmly\.$/)
  assert.match(yours({ row: row('The Dead', 0), up: false, raisedElsewhere: true }).title, /\nAnother step of this plan raises it\.$/)
})

test("the join: the page's spelling finds the export's row past case, run-together names and the alias table", () => {
  const rows = parseFactionsDump(readFileSync('tests/fixtures/Drywrought_oggok-WAR-Factions.txt', 'utf8'))
  // the Bat Wing step's four factions, as the page spells them
  assert.equal(questYoursRowFor(rows, 'Faydarks Champions')?.standing, 2000)
  assert.equal(questYoursRowFor(rows, "Faydark's Champions")?.name, 'Faydarks Champions')
  assert.equal(questYoursRowFor(rows, 'KeepersoftheArt')?.name, 'Keepers of the Art')
  assert.equal(questYoursRowFor(rows, 'king tearis thex')?.name, 'King Tearis Thex')
  assert.equal(questYoursRowFor(rows, 'Dead')?.name, 'The Dead', 'a leading "the" is folded')
  assert.equal(questYoursRowFor(rows, 'Temple Of Sol Ro')?.name, 'Temple of Solusek Ro', 'the committed alias table')
  assert.equal(questYoursRowFor(rows, 'Not A Faction'), undefined)
  assert.equal(questYoursRowFor(null, 'The Dead'), undefined)
})

test('questGraphRaises: another step raises the faction, matched past spelling', () => {
  const g = { nodes: [{ factions: [{ faction: 'KeepersoftheArt', up: true }] }, { factions: [{ faction: 'The Dead', up: false }] }] } as unknown as Parameters<typeof questGraphRaises>[0]
  assert.equal(questGraphRaises(g, 'Keepers of the Art'), true)
  assert.equal(questGraphRaises(g, 'The Dead'), false, 'a lower is not a raise')
})
