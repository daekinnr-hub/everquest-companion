// The Quests tab read "Dropped: A Sarnak War Braid 0/4 · Have 0 / 4: none in the export" while the owner's inventory
// export held five (2026-12-17, his screenshot and Drywrought_oggok-Inventory.txt):
//   General 2-Slot8   Sarnak War Braid      12982  1  11
//   General 8-Slot1   Sarnak War Braid +1   12982  ...
//   General 8-Slot2..4  Sarnak War Braid    12982  ...
// The quest links page `A Sarnak War Braid`, whose `|itemname` is `Sarnak War Braid`; a second page `Sarnak War Braid`
// is the same item. The game's name for a quest item is now the one its page states (questItemPack.ts `gameName`), unless
// another item could carry that name (`gameNameOf`). The wiki pages carry no item ID, so the export's ID column names a
// page only where a page's notes state it (shared/outputs/gameItemIds.ts): the Monk Epic's two `A Metal Pipe`s.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { parseInventoryDump } from '../src/main/outputs/inventoryParse'
import { heldCountsFromDump } from '../src/shared/outputs/inventory'
import { exportRowName, GAME_ITEM_PAGES } from '../src/shared/outputs/gameItemIds'
import { buildQuestEvidence, questCountKey } from '../src/shared/quests/questEvidence'
import { questEvidenceAliased } from '../src/shared/quests/questEvidenceAlias'
import { questItemAliases } from '../src/shared/quests/questLootWarn'
import { questItemsNeeded } from '../src/shared/quests/questPlan'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import type { QuestProgressState } from '../src/shared/quests/types'
import type { QuestEntry } from '../src/shared/types'
import { gameNameIndex, gameNameOf } from '../scripts/sources/questItemPack'

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const FULL = hydrateQuestPack(REAL)
const CAT = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))
const ALIASES = questItemAliases(FULL.items, questCountKey)
const ITEMS = new Map(Object.entries(FULL.items))

const dump = (rows: readonly string[]) => parseInventoryDump(['Location\tName\tID\tCount\tSlots', ...rows].join('\n'))

/** The export's held counts as the Quests tab files them: by `questCountKey` (a `+N` is one more copy of the item). */
function questHeld(rows: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [k, n] of Object.entries(heldCountsFromDump(dump(rows)))) out[questCountKey(k)] = (out[questCountKey(k)] ?? 0) + n
  return out
}

const BRAIDS = [
  'General 2-Slot8\tSarnak War Braid\t12982\t1\t11',
  'General 8-Slot1\tSarnak War Braid +1\t12982\t1\t11',
  'General 8-Slot2\tSarnak War Braid\t12982\t1\t11',
  'General 8-Slot3\tSarnak War Braid\t12982\t1\t11',
  'General 8-Slot4\tSarnak War Braid\t12982\t1\t11'
]

test('the braid: the quest item answers to its page\'s in-game name, and the export\'s five (four +0, one +1) count for it', () => {
  assert.equal(must(ITEMS, 'A Sarnak War Braid').gameName, 'Sarnak War Braid')
  assert.deepEqual(ALIASES.get('sarnak war braid'), ['a sarnak war braid'])
  const held = questHeld(BRAIDS)
  assert.deepEqual(held, { 'sarnak war braid': 5 }, 'a +1 is one more copy: the quest key drops the tier')
  const ev = questEvidenceAliased(buildQuestEvidence({ held, heldFrom: { 'sarnak war braid': 'inventory' }, turnIns: [], loot: [], standings: {}, itemKey: questCountKey }), ALIASES)
  assert.equal(ev.held['a sarnak war braid'], 5)
  assert.equal(ev.held['sarnak war braid'], 5, 'the page under the game\'s own name keeps its count')
  // the step on the owner's screen: Protect the Shipyard's "Dropped: A Sarnak War Braid", need 4
  const progress: QuestProgressState = { plan: ['Protect the Shipyard'], pins: [], ticks: {} }
  const g = buildQuestGraph({ quests: [must(CAT, 'Protect the Shipyard')], catalog: (p) => CAT.get(p), details: FULL.details, items: FULL.items, npcs: FULL.npcs, inPlan: new Set(progress.plan), progress, evidence: ev, options: { countKey: questCountKey } })
  const row = questItemsNeeded(g, progress.plan, FULL.items).find((r) => r.item === 'A Sarnak War Braid')
  assert.deepEqual(row && { need: row.need, have: row.have, left: row.left, settledWhy: row.settledWhy }, { need: 4, have: 5, left: 0, settledWhy: 'held' })
})

test('the ID beats the name: both Monk Epic pipes are "A Metal Pipe" in the export, and each counts for its own page', () => {
  const rows = ['General 1\tA Metal Pipe\t12980\t1\t0', 'General 2\tA Metal Pipe\t12979\t1\t0', 'General 3\tA Metal Pipe\t1\t1\t0']
  assert.deepEqual(heldCountsFromDump(dump(rows)), { 'metal pipe': 1, 'a metal pipe': 2 }, 'Fi (12980) is page Metal Pipe; Zan (12979) and an unknown ID read by name')
  assert.equal(exportRowName('A Metal Pipe +1', 12980), 'Metal Pipe +1')
  assert.equal(exportRowName('Sarnak War Braid', 12982), 'Sarnak War Braid', 'an ID no page states: the name, as before')
  for (const page of GAME_ITEM_PAGES.values()) assert.ok(ITEMS.has(page), `${page}: a quest item`)
})

test('A Metal Pipe and Metal Pipe stay two items: no game-name alias folds one into the other', () => {
  for (const name of ['A Metal Pipe', 'Metal Pipe']) assert.equal(must(ITEMS, name).gameName, undefined, name)
  assert.equal(gameNameOf({ page: 'Metal Pipe', name: 'A Metal Pipe' }, 'Metal Pipe', undefined, new Map()), undefined, 'the ID keys it')
  assert.ok(!(ALIASES.get('a metal pipe') ?? []).includes('metal pipe'))
  assert.ok(!(ALIASES.get('metal pipe') ?? []).includes('a metal pipe'))
  const ev = questEvidenceAliased(buildQuestEvidence({ held: questHeld(['General 2\tA Metal Pipe\t12979\t1\t0']), turnIns: [], loot: [], standings: {}, itemKey: questCountKey }), ALIASES)
  assert.equal(ev.held['a metal pipe'], 1)
  assert.equal(ev.held['metal pipe'], undefined, 'the Zan pipe is no Fi pipe')
})

test('an in-game name another item could carry is no alias: a twin is the same item only when the titles differ by an article', () => {
  const ix = gameNameIndex({
    'a sarnak war braid': { page: 'A Sarnak War Braid', name: 'Sarnak War Braid' },
    'sarnak war braid': { page: 'Sarnak War Braid' },
    'celestial fists (book)': { page: 'Celestial Fists (book)', name: 'Celestial Fists' },
    'celestial fists': { page: 'Celestial Fists' },
    'frostbitten hide': { page: 'Frostbitten Hide', name: 'Thurgadin Resonance Crystal' },
    'thurgadin resonance crystal': { page: 'Thurgadin Resonance Crystal' },
    'ebon lotus (item)': { page: 'Ebon Lotus (Item)', name: 'Ebon Lotus' }
  })
  assert.equal(gameNameOf({ page: 'A Sarnak War Braid', name: 'Sarnak War Braid' }, 'A Sarnak War Braid', undefined, ix), 'Sarnak War Braid')
  assert.equal(gameNameOf({ page: 'Celestial Fists (book)', name: 'Celestial Fists' }, 'Celestial Fists (book)', undefined, ix), undefined)
  assert.equal(gameNameOf({ page: 'Frostbitten Hide', name: 'Thurgadin Resonance Crystal' }, 'Frostbitten Hide', undefined, ix), undefined)
  assert.equal(gameNameOf({ page: 'Ebon Lotus (Item)', name: 'Ebon Lotus' }, 'Ebon Lotus (Item)', undefined, ix), 'Ebon Lotus', 'no twin: the game\'s name')
  // the shipped pack agrees
  for (const name of ['Celestial Fists (book)', 'Frostbitten Hide']) assert.equal(must(ITEMS, name).gameName, undefined, name)
  assert.equal(must(ITEMS, 'Ebon Lotus (Item)').gameName, 'Ebon Lotus')
})
