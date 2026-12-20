// The epic keep list (owner, 2026-12-04, asked "Should the app warn before you sell or destroy any epic
// item, even for epics not in your plan?": "yes, any epic, configurable ... show all and they can
// remove what they don't want"): which pages are epics and which items they keep
// (shared/quests/questEpicKeep.ts), the player's choice (questEpicKeepPrefs.ts, carried in the Quests
// view choices), the warning's words and its one-warning rule (questLootWarn.ts), the /advl Sell half,
// the scroll fold in the count key, and the pack's kill-drop resolution (`Head` off Sir Edwin Motte).
// Fixtures are hand-made; the committed-data checks are floors and properties, never equalities.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  epicFilterWarnings,
  epicKeepIndex,
  epicKeepItems,
  epicKeepRows,
  epicKeepSummary,
  epicKeepValue,
  epicNeedFor,
  itemNeedOf,
  questEpicList,
  type EpicKeepData
} from '../src/shared/quests/questEpicKeep'
import { DEFAULT_EPIC_KEEP_PREFS, epicItemId, readEpicKeepPrefs, withEpicItemKept, withEpicKept } from '../src/shared/quests/questEpicKeepPrefs'
import { questCountKey } from '../src/shared/quests/questEvidence'
import { questFilterWarnings } from '../src/shared/quests/questFilterWarnings'
import { parseQuestItemLog, questItemLogEntry } from '../src/shared/quests/questItemLog'
import { questItemAliases, questItemWarning, questNeedOf, type QuestItemNeed } from '../src/shared/quests/questLootWarn'
import { DEFAULT_QUEST_VIEW_PREFS, readQuestViewPrefs, writeQuestViewPrefs } from '../src/shared/quests/questViewPrefs'
import type { QuestEntry } from '../src/shared/types'
import type { QuestDetail } from '../src/shared/quests/types'
import { killDrop } from '../scripts/sources/questItemPack'
import { loadQuestPack } from '../src/shared/quests/questPackCodec'
import { QuestSellWarningsPanel } from '../src/renderer/src/features/quests/QuestPlanSellWarnings'
import { entry, step } from './questsGraphFixtures.mts'
import { withReactGlobal } from './reactGlobal.mts'

const NECRO = 'Necromancer Epic Quest'
const WAR = 'Warrior Epic Quest'

const necro = entry(NECRO, { eraTag: 'Epics', classes: ['Necromancer'], requiredItems: ['Silver Disc'], rewards: [{ name: 'Scythe of the Shadowed Soul' }] })
const war = entry(WAR, { eraTag: 'Epics', classes: ['Warrior'], rewards: [{ name: 'Jagged Blade of War' }] })
const chain = entry("Stanos' Head", { eraTag: 'EpicQuests', classes: ['Bard', 'Rogue'], rewards: [{ name: 'Guise of the Coercer' }] })
const marked = entry('Monk Epic Quest', { classes: ['Monk'], rewards: [{ name: 'Celestial Fists' }] })
const deleted = entry('Ghost Epic Quest', { rewards: [{ name: 'Ghost Blade' }] })
const plain = entry('Bat Wing Soup', { eraTag: 'Classic', requiredItems: ['Bat Wing'] })

const necroDetail: QuestDetail = {
  epic: true,
  steps: [
    step({ kind: 'kill', text: 'Kill Sir Edwin Motte and loot his Head', npc: 'Sir Edwin Motte', receives: ['Head'] }),
    step({ kind: 'give', text: 'Give the Head to Kazen', npc: 'Kazen Fecae', gives: [{ item: 'Head' }], receives: ['Symbol of the Apprentice'] }),
    step({ kind: 'give', text: 'Give 3 discs', npc: 'Jzil GSix', gives: [{ item: 'Silver Disc', count: 3 }] }),
    step({ kind: 'give', text: 'Or give 2 discs', npc: 'Jzil GSix', gives: [{ item: 'Silver Disc', count: 2 }] }),
    step({ kind: 'buy', text: 'Purchase Scroll of Resurrection', needs: [{ item: 'Resurrection' }] })
  ],
  handIns: [{ item: 'Head' }, { item: 'silver disc', count: 2 }]
}

const data: EpicKeepData = {
  quests: [plain, necro, war, chain, marked, deleted],
  details: {
    [NECRO]: necroDetail,
    [WAR]: { steps: [step({ kind: 'give', text: 'Give the gems', npc: 'Wenden', gives: [{ item: 'Diamond' }, { item: 'Silver Disc' }] })] },
    "Stanos' Head": { steps: [step({ kind: 'give', text: 'Give the gem', npc: 'Stanos', gives: [{ item: 'Diamond', count: 2 }] })] },
    'Ghost Epic Quest': { epic: true, wikiDeleted: 'Not in game' }
  },
  items: {
    Head: { sources: [], page: 'Head of Sir Edwin Motte' },
    Diamond: { sources: [] }
  }
}

const list = questEpicList(data)
const byPage = (page: string): (typeof list)[number] => {
  const e = list.find((x) => x.page === page)
  assert.ok(e, page)
  return e
}

test('an epic is the Quests tab\'s own rule: the pack\'s mark, the Epics / EpicQuests banner, or a name ending in Epic Quest; a page the wiki marks deleted is left out', () => {
  assert.deepEqual(list.map((e) => e.page), [NECRO, WAR, "Stanos' Head", 'Monk Epic Quest'])
  assert.deepEqual(byPage("Stanos' Head").classes, ['Bard', 'Rogue'])
})

test("an epic's items: what its steps hand over, need and yield, its hand-ins, required items and rewards; one per key, the largest single count", () => {
  const items = byPage(NECRO).items
  assert.deepEqual(items.map((i) => i.item), ['Head', 'Symbol of the Apprentice', 'Silver Disc', 'Resurrection', 'Scythe of the Shadowed Soul'])
  assert.equal(items.find((i) => i.item === 'Silver Disc')?.count, 3, 'alternatives are not summed; "silver disc" is the same key')
  assert.equal(items.find((i) => i.item === 'Head')?.alias, questCountKey('Head of Sir Edwin Motte'), "the pack's page for the word is the game's name")
  assert.equal(items.find((i) => i.item === 'Silver Disc')?.alias, undefined)
})

test('the choice: on by default with every epic kept; junk reads as the default; taking off and putting back', () => {
  assert.deepEqual(readEpicKeepPrefs(undefined), DEFAULT_EPIC_KEEP_PREFS)
  assert.deepEqual(readEpicKeepPrefs({ on: 'no', offEpics: [3, '', WAR, WAR], offItems: 'x' }), { on: true, offEpics: [WAR], offItems: [] })
  const off = withEpicKept(DEFAULT_EPIC_KEEP_PREFS, WAR, false)
  assert.deepEqual(off.offEpics, [WAR])
  assert.deepEqual(withEpicKept(off, WAR, true).offEpics, [])
  const item = withEpicItemKept(DEFAULT_EPIC_KEEP_PREFS, NECRO, 'head', false)
  assert.deepEqual(item.offItems, [epicItemId(NECRO, 'head')])
  assert.deepEqual(withEpicItemKept(item, NECRO, 'head', true).offItems, [])
  // carried in the Quests view choices, remembered across restarts like the folds
  assert.deepEqual(DEFAULT_QUEST_VIEW_PREFS.epicKeep, DEFAULT_EPIC_KEEP_PREFS)
  assert.equal(DEFAULT_QUEST_VIEW_PREFS.open.planEpics, false, 'the fold starts shut')
  const stored = readQuestViewPrefs(writeQuestViewPrefs({ ...DEFAULT_QUEST_VIEW_PREFS, epicKeep: { on: false, offEpics: [WAR], offItems: [] } }))
  assert.deepEqual(stored.epicKeep, { on: false, offEpics: [WAR], offItems: [] })
  assert.deepEqual(readQuestViewPrefs('{"hideComplete":true}').epicKeep, DEFAULT_EPIC_KEEP_PREFS, 'an older store keeps every epic')
})

test('what the list keeps: nothing while off; epics and single items taken off, and epics in the plan, left out; one entry per item under its own key and its alias', () => {
  assert.equal(epicKeepIndex(list, { ...DEFAULT_EPIC_KEEP_PREFS, on: false }).size, 0)
  const all = epicKeepIndex(list, DEFAULT_EPIC_KEEP_PREFS)
  const diamond = all.get('diamond')
  assert.deepEqual(diamond?.pages, [WAR, "Stanos' Head"])
  assert.equal(diamond?.count, 2, 'the most any kept epic asks')
  assert.equal(all.get(questCountKey('Head of Sir Edwin Motte')), all.get('head'), 'the alias is the same entry')
  assert.equal(all.get('silver disc')?.count, 3)
  assert.equal(epicKeepIndex(list, withEpicKept(DEFAULT_EPIC_KEEP_PREFS, "Stanos' Head", false)).get('diamond')?.count, 1)
  assert.equal(epicKeepIndex(list, withEpicItemKept(DEFAULT_EPIC_KEEP_PREFS, NECRO, 'head', false)).has('head'), false)
  const planned = epicKeepIndex(list, DEFAULT_EPIC_KEEP_PREFS, new Set([NECRO]))
  assert.equal(planned.has('head'), false, 'an epic in the plan is the plan\'s')
  assert.deepEqual(planned.get('silver disc')?.pages, [WAR], 'its items another epic keeps stay, for that epic')
})

test("the epic list's need: held under any of the item's keys; the plan's need wins whenever its open steps take the item", () => {
  const idx = epicKeepIndex(list, DEFAULT_EPIC_KEEP_PREFS)
  const need = epicNeedFor(idx, 'Head of Sir Edwin Motte', { [questCountKey('Head of Sir Edwin Motte')]: 1 })
  assert.deepEqual(need, { item: 'Head', need: 1, have: 1, quests: [NECRO], from: 'epic' })
  assert.equal(epicNeedFor(idx, 'Bat Wing', {}), undefined)
  // the scroll: the page writes the spell's name, the game the scroll's
  assert.equal(epicNeedFor(idx, 'Spell: Resurrection', {})?.item, 'Resurrection')
  const plan = new Map<string, QuestItemNeed>([['diamond', { item: 'Diamond', need: 1, have: 3, quests: ['Some Plan Quest'] }]])
  const fromPlan = itemNeedOf('Diamond', plan, idx, { held: { diamond: 3 } })
  assert.equal(fromPlan?.from, undefined, 'the plan speaks, though it holds enough: one warning, never two')
  assert.equal(questItemWarning({ kind: 'looted', item: 'Diamond', count: 1 }, fromPlan), null)
  assert.equal(itemNeedOf('Silver Disc', plan, idx, { held: {} })?.from, 'epic')
})

test("the warning's words say it is the epic list's, not the plan's, and carry the epic's page", () => {
  const need: QuestItemNeed = { item: 'Head', need: 1, have: 1, quests: [NECRO], from: 'epic' }
  const keep = questItemWarning({ kind: 'looted', item: 'Head of Sir Edwin Motte', count: 1 }, need)
  assert.equal(keep?.short, 'Keep (epic): Head, 1 of 1')
  assert.equal(keep?.quest, `${NECRO} (epic keep list)`)
  assert.equal(keep?.text, `Keep (epic): Head, 1 of 1 for ${NECRO} (epic keep list)`)
  assert.equal(keep?.page, NECRO)
  const offer = questItemWarning({ kind: 'offered', item: 'Head', merchant: 'Olva Dresk' }, need)
  assert.equal(offer?.short, 'Epic item: Head offered to a merchant')
  assert.equal(offer?.captures.quest, `${NECRO} (epic keep list)`)
  const lost = questItemWarning({ kind: 'destroyed', item: 'Head', count: 1 }, { ...need, have: 0 })
  assert.equal(lost?.short, 'Destroyed (epic): Head, now 0 of 1')
  assert.match(lost?.text ?? '', /epic keep list/)
})

test("the plan's words are as they were, with no page; the epic line keeps its page across the shared store", () => {
  const need: QuestItemNeed = { item: 'Head', need: 1, have: 1, quests: [NECRO], from: 'epic' }
  const keep = questItemWarning({ kind: 'looted', item: 'Head of Sir Edwin Motte', count: 1 }, need)
  const planned = questItemWarning({ kind: 'looted', item: 'Bat Wing', count: 1 }, { item: 'Bat Wing', need: 4, have: 2, quests: ['Bat Wing Soup'] })
  assert.equal(planned?.short, 'Keep: Bat Wing, 2 of 4')
  assert.equal(planned?.page, undefined)
  const line = questItemLogEntry(keep ?? assert.fail('keep'), { bannerColor: 'green' }, 5, 0)
  assert.equal(line.page, NECRO)
  assert.equal(parseQuestItemLog(JSON.stringify({ entries: [line] })).entries[0]?.page, NECRO)
})

test("the pack's own resolution answers the game's spelling for the plan too: Head of Sir Edwin Motte is the plan's Head", () => {
  const aliases = questItemAliases(data.items, questCountKey)
  assert.deepEqual(aliases.get(questCountKey('Head of Sir Edwin Motte')), ['head'])
  const needs = new Map<string, QuestItemNeed>([['head', { item: 'Head', need: 1, have: 0, quests: [NECRO] }]])
  assert.deepEqual(questNeedOf(needs, 'Head of Sir Edwin Motte', { itemKey: questCountKey, aliases, held: { [questCountKey('Head of Sir Edwin Motte')]: 1 } }), { item: 'Head', need: 1, have: 1, quests: [NECRO] })
  assert.equal(questNeedOf(needs, 'Head of Sir Edwin Motte', { itemKey: questCountKey }), undefined, 'without the aliases the names do not meet')
  assert.deepEqual(questFilterWarnings(needs, ['Head of Sir Edwin Motte'], aliases), [{ item: 'Head', quests: [NECRO] }])
})

test('the /advl Sell half: the epic list\'s items set to Sell, by any key, A to Z; what the plan already names is left to the plan', () => {
  const idx = epicKeepIndex(list, DEFAULT_EPIC_KEEP_PREFS)
  assert.deepEqual(epicFilterWarnings(idx, ['Head of Sir Edwin Motte', 'Diamond +1', 'Bat Wing']), [
    { item: 'Diamond', pages: [WAR, "Stanos' Head"] },
    { item: 'Head', pages: [NECRO] }
  ])
  assert.deepEqual(epicFilterWarnings(idx, ['Diamond'], new Set(['diamond'])), [])
  assert.deepEqual(epicFilterWarnings(idx, []), [])
})

test("the table: one row per epic with its classes and kept count; an epic's items A to Z; the fold's summary", () => {
  const prefs = withEpicItemKept(withEpicKept(DEFAULT_EPIC_KEEP_PREFS, WAR, false), NECRO, 'head', false)
  const rows = epicKeepRows(list, prefs)
  const necroRow = rows.find((r) => r.epic.page === NECRO)
  assert.equal(necroRow?.kept, 4)
  assert.equal(rows.find((r) => r.epic.page === WAR)?.on, false)
  assert.equal(epicKeepValue(rows[2], 'classes'), 'Bard, Rogue')
  assert.equal(epicKeepValue(rows[0], 'epic'), NECRO)
  const items = epicKeepItems(byPage(NECRO), prefs)
  assert.deepEqual(items.map((i) => i.item.item), ['Head', 'Resurrection', 'Scythe of the Shadowed Soul', 'Silver Disc', 'Symbol of the Apprentice'])
  assert.equal(items[0].on, false)
  assert.equal(epicKeepSummary(rows, prefs), '3 of 4 epics, 7 items')
  assert.equal(epicKeepSummary(rows, { ...prefs, on: false }), 'off')
})

test('the Sell box shows the epic half alone, with each epic named; nothing at all with nothing to warn', (t) => {
  withReactGlobal(t)
  const render = (epicWarnings: { item: string; pages: string[] }[]): string =>
    renderToStaticMarkup(createElement(QuestSellWarningsPanel, { skippedRows: 0, warnings: [], epicWarnings, refresh: () => undefined, onOpenItem: () => undefined, onOpenQuest: () => undefined, questName: (p) => p }))
  assert.equal(render([]), '')
  const html = render([{ item: 'Diamond', pages: [WAR, "Stanos' Head"] }])
  assert.match(html, /epic keep list/)
  assert.match(html, /Diamond/)
  assert.match(html, /Warrior Epic Quest/)
  assert.doesNotMatch(html, /Plan steps/, 'no plan half without a plan warning')
})

test('the count key folds a scroll\'s Spell: / Song: but never a leading article (distinct items share those)', () => {
  assert.equal(questCountKey('Spell: Gather Shadows'), questCountKey('Gather Shadows'))
  assert.equal(questCountKey("Song: Jonthan's Whistling Warsong"), questCountKey("Jonthan's Whistling Warsong"))
  assert.notEqual(questCountKey('A Ruby'), questCountKey('Ruby'))
})

test("the pack's kill drop: a bare word looted off a named mob is the one drop of that mob naming it; none or two, nothing", () => {
  assert.equal(killDrop([{ drops: ['Ringmail Skirt', 'Fine Steel Spear', 'Head of Sir Edwin Motte'] }], 'Head'), 'Head of Sir Edwin Motte')
  assert.equal(killDrop([{ drops: ["Stald's Badge"] }], 'badge'), "Stald's Badge")
  assert.equal(killDrop([{ drops: ['Head of Sir Edwin Motte'] }, { drops: ['Head of Blackhand'] }], 'Head'), undefined, 'two drops: ambiguous')
  assert.equal(killDrop([{ drops: ['Headband'] }], 'Head'), undefined, 'a whole word only')
  assert.equal(killDrop([{ drops: ['Ox Tail'] }], 'Ox'), undefined, 'too short to trust')
  assert.equal(killDrop([], 'Head'), undefined)
})

// ---- the committed data ----------------------------------------------------------------------------

const ROOT = new URL('../src/renderer/src/data/eqlegends/', import.meta.url)
const read = (f: string): unknown => JSON.parse(readFileSync(new URL(f, ROOT), 'utf8'))
const quests = (read('quests.json') as { quests: QuestEntry[] }).quests
const pack = loadQuestPack({ details: read('questDetails.json') as never, items: read('questItems.json') as never, npcs: read('questNpcs.json') as never, quests })
const real = questEpicList({ quests, details: pack.details, items: pack.items })

test('in our data: every class epic page and the epic chains are on the list, and a prerequisite quest is not', () => {
  const pages = new Set(real.map((e) => e.page))
  for (const q of quests) if (/ Epic Quest$/.test(q.page)) assert.ok(pages.has(q.page), q.page)
  for (const p of ['Dreadscale Armor', 'Scaled Mystic Armor Quests', 'The Lost Circle', "Stanos' Head"]) assert.ok(pages.has(p), p)
  assert.ok(!pages.has('The Fiery Avenger'), 'a prerequisite is not an epic by the rule')
  assert.ok(real.length >= 18, String(real.length))
  for (const e of real) assert.ok(e.items.length > 0, `${e.page} keeps items`)
})

test("an owner override's items not needed stay off the epic's list; its other required items stay on (owner 2026-12-14: Rogue Epic's rapiers)", () => {
  const ROGUE = 'Rogue Epic Quest'
  const rogue = entry(ROGUE, { eraTag: 'Epics', classes: ['Rogue'], requiredItems: ["Stanos' Pouch", 'Burning Rapier', 'Eyerazzia'], rewards: [{ name: 'Ragebringer' }] })
  const one = (notNeeded?: string[]): string[] =>
    questEpicList({ quests: [rogue], details: { [ROGUE]: { epic: true, ...(notNeeded === undefined ? {} : { notNeeded }) } }, items: {} })[0]?.items.map((i) => i.item) ?? []
  assert.deepEqual(one(), ["Stanos' Pouch", 'Burning Rapier', 'Eyerazzia', 'Ragebringer'])
  assert.deepEqual(one(['burning rapier', 'Eyerazzia']), ["Stanos' Pouch", 'Ragebringer'], 'taken off by name, any case')
})

test('in our data: while the Rogue Epic owner override stands, its keep list has none of the items it says are not needed', () => {
  const notNeeded = pack.details['Rogue Epic Quest']?.notNeeded ?? []
  const items = new Set(real.find((e) => e.page === 'Rogue Epic Quest')?.items.map((i) => i.key))
  for (const item of notNeeded) assert.ok(!items.has(questCountKey(item)), item)
  assert.ok(items.has(questCountKey('Ragebringer')))
})

test("in our data: the Necromancer epic's Head is the game's Head of Sir Edwin Motte, and the epics keep their finished weapons", () => {
  const head = real.find((e) => e.page === NECRO)?.items.find((i) => i.item === 'Head')
  assert.equal(head?.alias, questCountKey('Head of Sir Edwin Motte'))
  assert.equal(pack.items.Head?.page, 'Head of Sir Edwin Motte')
  assert.equal(pack.items.badge?.page, "Stald's Badge")
  const idx = epicKeepIndex(real, DEFAULT_EPIC_KEEP_PREFS)
  for (const weapon of ['Ragebringer', 'Scythe of the Shadowed Soul', 'Jagged Blade of War']) assert.ok(idx.has(questCountKey(weapon)), weapon)
})
