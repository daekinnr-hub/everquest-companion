// The Quests tab's app-wide view choices (owner, relayed 2026-12-02, of Hide complete: once switched
// on it stays on for every quest page): one stored value, read back safely, never page state. And the
// quest page's fact panels (owner, relayed 2026-12-02: collapsed by default, one choice per panel).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_QUEST_VIEW_PREFS, questZoneChoice, questZoneChoiceWrite, readQuestViewPrefs, withPanelOpen, writeQuestViewPrefs } from '../src/shared/quests/questViewPrefs'
import { questFactionsSummary, type QuestGateRow, type QuestReceiptRow } from '../src/shared/quests/questPageView'
import { readQuestGraphState } from '../src/shared/quests/questGraphView'
import { DOCK_DEFAULT } from '../src/shared/dockPanel'

test('Hide complete: off by default, kept as one value, junk reads as the default', () => {
  assert.equal(readQuestViewPrefs(null).hideComplete, false)
  assert.equal(readQuestViewPrefs(writeQuestViewPrefs({ ...DEFAULT_QUEST_VIEW_PREFS, hideComplete: true })).hideComplete, true)
  assert.equal(readQuestViewPrefs('{"hideComplete":"yes"}').hideComplete, false)
  assert.equal(readQuestViewPrefs('not json').hideComplete, false)
  assert.equal(readQuestViewPrefs('[true]').hideComplete, false)
})

test('One step per source: off by default (one node per item), kept across restarts, junk and older stores read off', () => {
  // owner, 2026-12-06: "show it split, and have a toggle where someone can combine items from single npc/source"
  assert.equal(readQuestViewPrefs(null).combineYields, false)
  assert.equal(readQuestViewPrefs(writeQuestViewPrefs({ ...DEFAULT_QUEST_VIEW_PREFS, combineYields: true })).combineYields, true)
  assert.equal(readQuestViewPrefs('{"combineYields":"yes"}').combineYields, false)
  assert.equal(readQuestViewPrefs('{"hideComplete":true}').combineYields, false, 'an older store: split')
  const both = readQuestViewPrefs(writeQuestViewPrefs({ ...DEFAULT_QUEST_VIEW_PREFS, combineYields: true, hideComplete: true }))
  assert.deepEqual([both.combineYields, both.hideComplete], [true, true], 'the two switches are separate')
})

test('[Group by zone | This zone] is one choice: saved values carry over, both on reads as This zone, a choice never writes both', () => {
  assert.equal(questZoneChoice(false, false), 'none')
  assert.equal(questZoneChoice(true, false), 'group')
  assert.equal(questZoneChoice(false, true), 'here')
  assert.equal(questZoneChoice(true, true), 'here', 'saved before they were one choice: This zone wins')
  assert.equal(readQuestViewPrefs(writeQuestViewPrefs({ ...DEFAULT_QUEST_VIEW_PREFS, thisZone: true })).thisZone, true)
  assert.deepEqual(questZoneChoiceWrite('none'), { zones: false, thisZone: false })
  assert.deepEqual(questZoneChoiceWrite('group'), { zones: true, thisZone: false })
  assert.deepEqual(questZoneChoiceWrite('here'), { zones: false, thisZone: true })
  for (const c of ['none', 'group', 'here'] as const) {
    const w = questZoneChoiceWrite(c)
    assert.equal(questZoneChoice(w.zones, w.thisZone), c, 'what a choice writes reads back as it')
  }
})

test('a page\'s own state no longer carries it, so Back / Forward cannot switch it per page', () => {
  assert.equal('hideDone' in readQuestGraphState({ hideDone: true }), false)
})

test('the fact panels: folded by default, one remembered choice per panel', () => {
  const shut = { planOrder: false, planFactions: false, stepBefore: false, stepPage: false, stepRaise: false, planEpics: false }
  assert.deepEqual(readQuestViewPrefs(null).open, { factions: false, zones: false, npcs: false, ...shut })
  const p = withPanelOpen(DEFAULT_QUEST_VIEW_PREFS, 'factions', true)
  assert.deepEqual(readQuestViewPrefs(writeQuestViewPrefs(p)).open, { factions: true, zones: false, npcs: false, ...shut })
  assert.equal(readQuestViewPrefs(writeQuestViewPrefs(p)).hideComplete, false, 'the other choice untouched')
  assert.deepEqual(readQuestViewPrefs('{"open":{"zones":"yes","npcs":true}}').open, { factions: false, zones: false, npcs: true, ...shut })
  assert.deepEqual(readQuestViewPrefs('{"hideComplete":true}').open, DEFAULT_QUEST_VIEW_PREFS.open, 'an older store: panels folded')
})

test("the side panel's place and size: as the player left it, one for the guide and one for the rest", () => {
  // owner, 2026-12-05: "it should remember how they left it"
  assert.deepEqual(readQuestViewPrefs(null).dock, { guide: DOCK_DEFAULT, detail: DOCK_DEFAULT })
  const left = { ...DEFAULT_QUEST_VIEW_PREFS, dock: { guide: { mode: 'full' as const, width: 640, height: 300 }, detail: DOCK_DEFAULT } }
  assert.deepEqual(readQuestViewPrefs(writeQuestViewPrefs(left)).dock, left.dock)
  // an older store, or a broken value: the default, per field
  assert.deepEqual(readQuestViewPrefs('{"hideComplete":true}').dock.guide, DOCK_DEFAULT)
  assert.deepEqual(readQuestViewPrefs('{"dock":{"guide":{"mode":"left","width":12,"height":500}}}').dock.guide, { ...DOCK_DEFAULT, height: 500 })
})

const gate = (met: boolean | null, faction = 'Knights of Truth'): QuestGateRow => ({ gate: { faction, standing: 'Warmly', text: '' }, met })
const hit = (name: string, up: boolean): QuestReceiptRow => ({ name, up })
const none = (): boolean => false

test('the folded Factions header: needs not met first, else what it lowers that you care about, else the count', () => {
  assert.deepEqual(questFactionsSummary([hit('A', false)], [gate(false), gate(false, 'B'), gate(true, 'C')], none), { text: '2 needs not met', unmet: true })
  assert.deepEqual(questFactionsSummary([hit('A', false)], [gate(false)], none), { text: '1 need not met', unmet: true })
  assert.deepEqual(questFactionsSummary([hit('A', false), hit('B', false), hit('C', true)], [gate(true)], none), { text: 'lowers 2', unmet: false })
  assert.deepEqual(questFactionsSummary([hit('Lady Vox', false), hit('C', true)], [gate(null)], (f) => f === 'Lady Vox'), { text: '3', unmet: false }, 'an ignored loss is not counted as lowered')
  assert.deepEqual(questFactionsSummary([], [], none), { text: '', unmet: false })
})
