// questsBrowse — the Quests tab's list rules (shared/quests/questBrowse.ts) and the quest page's
// derived facts (shared/quests/questPageView.ts), on a small in-code sample shaped like the pack.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  EMPTY_QUEST_FILTERS,
  browseQuests,
  isEpicQuest,
  questClassSet,
  questClassesLabel,
  questEraFacet,
  questFacets,
  questFiltersActive,
  questLockLabel,
  sanitizeQuestFilters,
  type QuestFilters
} from '../src/shared/quests/questBrowse'
import {
  formatQuestLoc,
  itemsReceivedBefore,
  questGateRows,
  questHandIns,
  questItemSourceGroups,
  questReceiptRows,
  questRelatedNpcs,
  questRelatedZones,
  questStart,
  questStepParts,
  standingRank
} from '../src/shared/quests/questPageView'
import { questReleasesHidden } from '../src/shared/quests/questBrowseHidden'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QuestHiddenLine } from '../src/renderer/src/features/quests/QuestHiddenLine'
import { withReactGlobal } from './reactGlobal.mts'
import type { QuestEntry } from '../src/shared/types'
import type { QuestDetailIndex, QuestNpcIndex } from '../src/shared/quests/types'

const QUESTS: QuestEntry[] = [
  {
    name: "Zimel's Blades (SoulFire)",
    page: "Zimel's Blades (SoulFire)",
    eraTag: 'Classic',
    startZone: 'North Freeport',
    giver: 'Kalatrina Plossen',
    minLevel: 46,
    classes: ['Paladin'],
    rewards: [{ name: 'SoulFire' }],
    requiredItems: ['Bog Juice', "Drom's Champagne", 'Glowing Sword Hilt'],
    factions: [{ name: 'Priests of Marr', up: true, amount: 10 }, { name: 'Freeport Militia', up: false }],
    expReward: true
  },
  {
    name: 'a Bard Song',
    page: 'a Bard Song',
    eraTag: 'Classic',
    startZone: 'Qeynos Hills',
    giver: 'Some Bard',
    minLevel: 10,
    classes: ['Bard'],
    rewards: [{ name: 'Lute' }],
    repeatable: true
  },
  {
    name: 'Warrior Epic Quest',
    page: 'Warrior Epic Quest',
    eraTag: 'Epics',
    startZone: 'Kaladim',
    giver: 'Tarn Visilin',
    minLevel: 46,
    classes: ['Warrior'],
    rewards: [{ name: 'Jagged Blade of War' }]
  },
  {
    name: 'Dragon Scales Quest',
    page: 'Dragon Scales Quest',
    eraTag: 'Kunark',
    startZone: 'Cabilis',
    giver: 'Someone',
    minLevel: 20,
    classes: ['All'],
    factions: [{ name: 'Temple Of Sol Ro', up: true }]
  },
  {
    name: 'Bandit Sash',
    page: 'Bandit Sash',
    startZone: 'North Freeport',
    giver: 'Guard Alayle, Guard Jamin',
    classes: ['War Pal'],
    requiredItems: ['Bandit Sash']
  }
]

const DETAILS: QuestDetailIndex = {
  "Zimel's Blades (SoulFire)": {
    steps: [
      { id: 'a', order: 0, part: 'The Hilt', kind: 'kill', text: 'Kill Xicotl', npc: 'Xicotl', zone: 'Lake of Ill Omen', receives: ['Glowing Sword Hilt'] },
      { id: 'b', order: 1, part: 'The Hilt', kind: 'give', text: 'Give the hilt', npc: 'Kalatrina Plossen', gives: [{ item: 'Glowing Sword Hilt' }], gate: { faction: 'Priests of Marr', standing: 'Amiable', text: 'requires Amiable' } },
      { id: 'c', order: 2, part: 'The Juice', kind: 'craft', text: 'Brew Bog Juice', zone: 'North Freeport', receives: ['Bog Juice'] }
    ],
    factionGates: [{ faction: 'Priests of Marr', standing: 'Amiable', text: 'Amiable with Priests of Marr' }],
    giverLoc: { y: 120, x: -45 },
    mentioned: ["Drom's Champagne"]
  }
}

// Classic server, as the unit tests stand on 2026-11-28: Epics and Kunark are out of era.
const OUT = (q: QuestEntry): boolean => q.eraTag === 'Epics' || q.eraTag === 'Kunark'
const NOW = new Date(2026, 10, 28)
const ctx = { details: DETAILS, pins: [] as string[], myClasses: [] as never[], outOfEra: OUT, now: NOW }
const f = (over: Partial<QuestFilters>): QuestFilters => ({ ...EMPTY_QUEST_FILTERS, ...over })
const names = (r: ReturnType<typeof browseQuests>): string[] => r.rows.map((x) => x.quest.name)

test('alphabetical, case-insensitive, out-of-era quests left out', () => {
  const r = browseQuests(QUESTS, EMPTY_QUEST_FILTERS, ctx)
  assert.deepEqual(names(r), ['a Bard Song', 'Bandit Sash', "Zimel's Blades (SoulFire)"])
  assert.equal(r.scope, 3)
  assert.equal(r.locked, 0)
})

test('pinned quests come first, still alphabetical among themselves', () => {
  const r = browseQuests(QUESTS, EMPTY_QUEST_FILTERS, { ...ctx, pins: ["Zimel's Blades (SoulFire)"] })
  assert.deepEqual(names(r), ["Zimel's Blades (SoulFire)", 'a Bard Song', 'Bandit Sash'])
  assert.equal(r.rows[0].pinned, true)
})

test('the search box: name, giver and zone match plainly; an item match reports the item', () => {
  assert.deepEqual(names(browseQuests(QUESTS, f({ query: 'plossen' }), ctx)), ["Zimel's Blades (SoulFire)"])
  assert.deepEqual(names(browseQuests(QUESTS, f({ query: 'qeynos' }), ctx)), ['a Bard Song'])
  const byItem = browseQuests(QUESTS, f({ query: 'champagne' }), ctx)
  assert.deepEqual(names(byItem), ["Zimel's Blades (SoulFire)"])
  assert.equal(byItem.rows[0].hit, "Drom's Champagne")
  // A reward matches too, and a name match carries no item.
  assert.equal(browseQuests(QUESTS, f({ query: 'lute' }), ctx).rows[0].hit, 'Lute')
  assert.equal(browseQuests(QUESTS, f({ query: 'bandit sash' }), ctx).rows[0].hit, undefined)
})

test('filters: zone, class, my classes, faction, level, flags, steps', () => {
  assert.deepEqual(names(browseQuests(QUESTS, f({ zone: 'North Freeport' }), ctx)), ['Bandit Sash', "Zimel's Blades (SoulFire)"])
  assert.deepEqual(names(browseQuests(QUESTS, f({ cls: 'BRD' }), ctx)), ['a Bard Song'])
  // "War Pal" is an abbr run: both classes read; an unreadable or All cell matches every class.
  assert.deepEqual(names(browseQuests(QUESTS, f({ mine: true }), { ...ctx, myClasses: ['WAR'] as never[] })), ['Bandit Sash'])
  assert.deepEqual(names(browseQuests(QUESTS, f({ faction: 'Priests of Marr' }), ctx)), ["Zimel's Blades (SoulFire)"])
  assert.deepEqual(names(browseQuests(QUESTS, f({ minLevel: 20, maxLevel: 50 }), ctx)), ["Zimel's Blades (SoulFire)"])
  assert.deepEqual(names(browseQuests(QUESTS, f({ repeatable: true }), ctx)), ['a Bard Song'])
  assert.deepEqual(names(browseQuests(QUESTS, f({ exp: true }), ctx)), ["Zimel's Blades (SoulFire)"])
  assert.deepEqual(names(browseQuests(QUESTS, f({ steps: true }), ctx)), ["Zimel's Blades (SoulFire)"])
})

test('the Epic chip lists out-of-era epics locked with the day their era opens', () => {
  const r = browseQuests(QUESTS, f({ epic: true }), ctx)
  assert.deepEqual(names(r), ['Warrior Epic Quest'])
  assert.equal(r.rows[0].lock, 'Dec 8')
  assert.equal(r.locked, 1)
  // A non-epic out-of-era quest stays out even under the chip.
  assert.ok(!names(r).includes('Dragon Scales Quest'))
  // Once Kunark is in, nothing is locked.
  const open = browseQuests(QUESTS, f({ epic: true }), { ...ctx, outOfEra: () => false })
  assert.equal(open.rows[0].lock, undefined)
  assert.equal(open.locked, 0)
})

test('epics, lock labels and class labels', () => {
  assert.equal(isEpicQuest({ name: 'Warrior Epic Quest' }, undefined), true)
  assert.equal(isEpicQuest({ name: 'x', eraTag: 'EpicQuests' }, undefined), true)
  assert.equal(isEpicQuest({ name: 'x' }, { epic: true }), true)
  assert.equal(isEpicQuest({ name: 'x', eraTag: 'Classic' }, undefined), false)
  assert.equal(questLockLabel('Epics', NOW), 'Dec 8')
  assert.equal(questLockLabel('Epics', new Date(2026, 11, 9)), 'Out of era')
  assert.equal(questLockLabel('FearHateRevamp', NOW), 'Out of era')
  assert.equal(questClassesLabel(['War Pal']), 'PAL WAR')
  assert.equal(questClassesLabel(['All']), 'All')
  assert.equal(questClassesLabel(undefined), '')
  assert.equal(questClassesLabel(['Melee']), 'Melee')
  assert.equal(questClassSet(['Shadowknight'])?.has('SHD'), true)
})

test('facets count the in-era quests, alphabetical', () => {
  const facets = questFacets(QUESTS, OUT)
  assert.deepEqual(facets.zones.map((z) => [z.value, z.count]), [['North Freeport', 2], ['Qeynos Hills', 1]])
  assert.deepEqual(facets.factions.map((z) => z.value), ['Freeport Militia', 'Priests of Marr'])
  // No era menu: the tab's Era chip is the era control (2026-12-12).
  assert.equal('eras' in facets, false)
})

test('stored filters are sanitized; active means more than a search', () => {
  assert.deepEqual(sanitizeQuestFilters(null), EMPTY_QUEST_FILTERS)
  const s = sanitizeQuestFilters({ query: 'x', minLevel: -3, epic: 'yes', zone: 5, steps: true })
  assert.equal(s.query, 'x')
  assert.equal(s.minLevel, null)
  assert.equal(s.epic, false)
  assert.equal(s.zone, '')
  assert.equal(s.steps, true)
  // An Era menu pick stored by an older build is dropped, so it cannot narrow the list unseen.
  assert.equal('era' in sanitizeQuestFilters({ era: 'era:classic' }), false)
  assert.equal(questFiltersActive(f({ query: 'x' })), false)
  assert.equal(questFiltersActive(f({ exp: true })), true)
})

test('the quest page: start, loc in /loc order, related zones and NPCs, steps by part', () => {
  const q = QUESTS[0]
  const npcs: QuestNpcIndex = { 'Kalatrina Plossen': { zones: ['North Freeport'], level: '50' } }
  assert.deepEqual(questStart(q, DETAILS[q.page], npcs), { givers: ['Kalatrina Plossen'], zone: 'North Freeport', giverLevel: '50', loc: '120, -45', at: { y: 120, x: -45 } })
  assert.deepEqual(questStart(QUESTS[4], undefined, {}).givers, ['Guard Alayle', 'Guard Jamin'])
  assert.equal(formatQuestLoc({ y: 1, x: 2, z: 3 }), '1, 2, 3')
  assert.deepEqual(questRelatedZones(q, DETAILS[q.page]), ['Lake of Ill Omen', 'North Freeport'])
  assert.deepEqual(questRelatedNpcs(q, DETAILS[q.page]), ['Xicotl', 'Kalatrina Plossen'])
  const parts = questStepParts(DETAILS[q.page].steps)
  assert.deepEqual(parts.map((p) => [p.part, p.steps.length]), [['The Hilt', 2], ['The Juice', 1]])
  assert.deepEqual([...itemsReceivedBefore(DETAILS[q.page].steps, 1)], ['Glowing Sword Hilt'])
  // No hand-ins stated: the required items minus the ones only mentioned.
  assert.deepEqual(questHandIns(q, DETAILS[q.page]).map((n) => n.item), ['Bog Juice', 'Glowing Sword Hilt'])
})

test('faction gates and receipts read the player standing; unknown stays unknown', () => {
  const rows = questGateRows(DETAILS["Zimel's Blades (SoulFire)"], { 'priests of marr': 'Kindly' })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].met, true)
  assert.equal(questGateRows(DETAILS["Zimel's Blades (SoulFire)"], { 'Priests of Marr': 'Dubious' })[0].met, false)
  assert.equal(questGateRows(DETAILS["Zimel's Blades (SoulFire)"], {})[0].met, null)
  assert.equal(standingRank('amiably'), standingRank('Amiable'))
  const receipt = questReceiptRows(QUESTS[0], { 'Freeport Militia': 'Dubious' })
  assert.deepEqual(receipt, [
    { name: 'Priests of Marr', up: true, amount: 10 },
    { name: 'Freeport Militia', up: false, have: 'Dubious' }
  ])
})

test('item sources group in the fixed order; a recipe alone makes a Crafted group', () => {
  const groups = questItemSourceGroups({
    sources: [
      { kind: 'purchased', from: 'a vendor' },
      { kind: 'dropped', from: 'Xicotl', zone: 'Lake of Ill Omen' }
    ],
    counts: { dropped: 3 },
    recipe: { tradeskill: 'Brewing', ingredients: [{ item: 'Water Flask' }] }
  })
  assert.deepEqual(groups.map((g) => [g.title, g.rows.length, g.more]), [['Dropped by', 1, 2], ['Sold by', 1, 0], ['Crafted', 0, 0]])
  assert.deepEqual(questItemSourceGroups(undefined), [])
})

test('search ranks name hits, then giver / zone / step NPC, then item hits; pins stay on top', () => {
  const qs: QuestEntry[] = [
    { name: 'Alpha Sash', page: 'Alpha Sash', requiredItems: ['Bone Chips'] },
    { name: 'Bone Chips Run', page: 'Bone Chips Run' },
    { name: 'Zed', page: 'Zed', giver: 'Bone Chips Collector' }
  ]
  const run = (pins: string[]) => browseQuests(qs, { ...EMPTY_QUEST_FILTERS, query: 'bone chips' }, { details: {}, pins, myClasses: [], outOfEra: () => false }).rows.map((r) => r.quest.page)
  assert.deepEqual(run([]), ['Bone Chips Run', 'Zed', 'Alpha Sash'])
  assert.deepEqual(run(['Alpha Sash']), ['Alpha Sash', 'Bone Chips Run', 'Zed'])
  const steps = { Zed: { steps: [{ id: 'a', order: 0, kind: 'give' as const, text: 'x', npc: 'Merko Quetalis' }] } }
  assert.deepEqual(browseQuests(qs, { ...EMPTY_QUEST_FILTERS, query: 'merko' }, { details: steps, pins: [], myClasses: [], outOfEra: () => false }).rows.map((r) => r.quest.page), ['Zed'])
})

test('a search whose hits wait for their era says so, the epics one click away', () => {
  const qs: QuestEntry[] = [{ name: 'Warrior Epic Quest', page: 'Warrior Epic Quest', eraTag: 'Kunark' }]
  const r = browseQuests(qs, { ...EMPTY_QUEST_FILTERS, query: 'epic' }, { details: {}, pins: [], myClasses: [], outOfEra: () => true })
  assert.equal(r.rows.length, 0)
  assert.equal(r.later?.count, 1)
  assert.equal(r.later?.epics, 1)
  assert.match(r.later?.era ?? '', /Kunark/)
  assert.equal(browseQuests(qs, { ...EMPTY_QUEST_FILTERS }, { details: {}, pins: [], myClasses: [], outOfEra: () => true }).later, undefined)
})

test("a quest's era banner is named the app way, tokens of one era merged", () => {
  for (const tag of ['Paineel', 'Temple', 'Classic']) assert.deepEqual(questEraFacet(tag), { value: 'era:classic', label: 'Classic' })
  assert.equal(questEraFacet(undefined).label, 'No era stated')
})

test('not out yet: counted always (not only while searching), each rule alone; "Also show what is not out yet" lists them locked', () => {
  // Warrior Epic (Epics) and Dragon Scales (Kunark) are out of era on the sample's Classic server.
  const off = browseQuests(QUESTS, EMPTY_QUEST_FILTERS, ctx)
  assert.equal(off.notOutYet, 2)
  // A filter that refuses one of them too: it is counted under neither.
  assert.equal(browseQuests(QUESTS, f({ zone: 'North Freeport' }), ctx).notOutYet, undefined)
  // The Epic chip already lists the epic (locked): only the Kunark quest is hidden, and the chip refuses it anyway.
  assert.equal(browseQuests(QUESTS, f({ epic: true }), ctx).notOutYet, undefined)
  // The switch brings them back, locked with the day their era opens, and the count goes.
  const on = browseQuests(QUESTS, f({ later: true }), ctx)
  assert.equal(on.notOutYet, undefined)
  assert.equal(on.rows.length, off.rows.length + 2)
  assert.ok(names(on).includes('Dragon Scales Quest'))
  assert.equal(on.locked, 2)
  assert.equal(on.scope, off.scope + 2)
  // Stored, off by default, and Clear filters puts it back (it counts as a filter).
  assert.equal(sanitizeQuestFilters({}).later, false)
  assert.equal(sanitizeQuestFilters({ later: true }).later, true)
  assert.equal(questFiltersActive(f({ later: true })), true)
})

test("the Era chip's unticked releases: the count is what the other rules would still list", () => {
  const listed = QUESTS.filter((q) => q.page !== 'Bandit Sash' && q.page !== 'Dragon Scales Quest')
  // Bandit Sash comes back with its release; Dragon Scales is out of era too, so it is counted under neither.
  assert.equal(questReleasesHidden(QUESTS, listed, EMPTY_QUEST_FILTERS, ctx), 1)
  assert.equal(questReleasesHidden(QUESTS, listed, f({ later: true }), ctx), 2)
  assert.equal(questReleasesHidden(QUESTS, listed, f({ cls: 'BRD' }), ctx), 0)
  assert.equal(questReleasesHidden(QUESTS, QUESTS, EMPTY_QUEST_FILTERS, ctx), 0)
  // And not-out-yet over the listed quests never counts a quest of an unticked release.
  assert.equal(browseQuests(listed, EMPTY_QUEST_FILTERS, ctx).notOutYet, 1)
})

test('the line under the count: "N hidden: not out yet · Show", the unticked releases counted with their Show, nothing at 0', (t) => {
  withReactGlobal(t)
  const draw = (result: ReturnType<typeof browseQuests>, releases: number): string =>
    renderToStaticMarkup(createElement(QuestHiddenLine, { result, releases, onShowLater: () => undefined, onShowReleases: () => undefined, onShowEpics: () => undefined }))
  const html = draw(browseQuests(QUESTS, EMPTY_QUEST_FILTERS, ctx), 3)
  assert.match(html, /data-testid="quests-not-out-hidden"[^>]*>2 hidden: not out yet/)
  assert.match(html, /data-testid="quests-not-out-hidden-show"/)
  assert.match(html, /data-testid="quests-releases-hidden"[^>]*>3 hidden: expansion unticked in Era/)
  assert.match(html, /data-testid="quests-releases-hidden-show"/, 'Show ticks every release (review 2026-12-16)')
  assert.equal(draw(browseQuests(QUESTS, f({ later: true }), ctx), 0), '')
})
