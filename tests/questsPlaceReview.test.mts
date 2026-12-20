// The review of 2026-12-16 of "one piece of work, one place" (questsPrereqPlace.test.mts): what the new sum told a player
// too little of, two quests' steps under one item name, ticks shown on another step, and the last box's name. Every case
// is a wiki page as the shipped pack has it.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { questCountKey } from '../src/shared/quests/questEvidence'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import type { QuestGraph, QuestGraphNode } from '../src/shared/quests/questGraphTypes'
import { questPlanItemNeeds } from '../src/shared/quests/questLootWarn'
import { questNextAll, questsBefore } from '../src/shared/quests/questNextChain'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { questItemsNeeded } from '../src/shared/quests/questPlan'
import { nodeTickKeys, nodeTickOf } from '../src/shared/quests/questProgressStore'
import { questStepZones } from '../src/shared/quests/questZone'
import type { QuestEntry } from '../src/shared/types'

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const PACK = hydrateQuestPack(REAL)
const CAT = new Map<string, QuestEntry>((questsJson.quests as QuestEntry[]).map((q) => [q.page, q]))

const graph = (pages: readonly string[], o: { plan?: boolean; open?: Record<string, boolean>; combine?: boolean } = {}): QuestGraph =>
  buildQuestGraph({
    quests: pages.map((p) => must(CAT, p)),
    catalog: (p) => CAT.get(p),
    details: PACK.details,
    items: PACK.items,
    npcs: PACK.npcs,
    open: o.open ?? {},
    inPlan: new Set(o.plan === true ? pages : []),
    options: { countKey: questCountKey, combineYields: o.combine === true, everyWay: true }
  })

const planned = (...pages: string[]): QuestGraph => graph(pages, { plan: true })

/** What the Keep line and the Sell warnings read for an item in this plan. */
const need = (item: string, ...pages: string[]): number => questPlanItemNeeds(planned(...pages), pages, PACK.items, questCountKey).get(questCountKey(item))?.need ?? 0

const tickedBy = (g: QuestGraph, keys: readonly string[]): string[] => {
  const ticks = Object.fromEntries(keys.map((k) => [k, true]))
  return g.nodes.filter((n) => nodeTickOf(n, ticks) === true).map((n) => n.key)
}

const stepOf = (g: QuestGraph, page: string, item: string): QuestGraphNode => {
  const n = g.nodes.find((x) => x.step?.page === page && x.item === item)
  assert.ok(n, `${page} draws its step for ${item}`)
  return n
}

const next = (page: string): string[] => {
  const g = graph([page])
  const x = { sources: [must(CAT, page)], roots: g.questRoots, finals: g.questFinals, before: questsBefore(g), items: PACK.items, quests: [...CAT.values()], details: PACK.details, byPage: CAT, skip: new Set<string>(), outOfEra: () => false }
  return questNextAll(x).map((l) => l.page)
}

// ---- counts -----------------------------------------------------------------------------------------------------------

test('The Emissary: a troll slayer\'s necklace and the Captain\'s are two hand-ins, so two are needed', () => {
  assert.equal(need('Frog Eye Necklace', 'The Emissary'), 2)
  const g = graph(['The Emissary'])
  const hands = g.nodes.filter((n) => n.gives?.some((x) => x.item === 'Frog Eye Necklace') === true)
  assert.equal(hands.length, 2)
  const from = hands.map((h) => h.kids.map((k) => must(g.byKey, k)).filter((k) => k.item === 'Frog Eye Necklace').map((k) => k.npc))
  assert.deepEqual(from.map((f) => f.length), [1, 1])
  assert.notEqual(from[0][0], from[1][0])
})

test('ways to one copy stay one: Frostbite\'s Fish, the Bayle List, the robe', () => {
  assert.equal(need('Koalindl Fish', "Frostbite's Fish"), 1)
  assert.equal(need('Bayle List II', 'The Bayle List'), 1)
  assert.equal(need('Robe of the Lost Circle', 'Monk Epic Quest'), 1)
})

test('Shadow Knight Epic: three pieces from one quest are three items, one each, and its last hand-in takes none', () => {
  for (const pages of [['Shadow Knight Epic Quest'], ['Shadow Knight Epic Quest', 'Darkforge Armor Quests'], ['Darkforge Armor Quests', 'Shadow Knight Epic Quest']]) {
    for (const item of ['Darkforge Breastplate', 'Darkforge Greaves', 'Darkforge Helm']) assert.equal(need(item, ...pages), 1, `${item} in ${pages.join(' + ')}`)
  }
  const g = graph(['Shadow Knight Epic Quest'])
  assert.deepEqual(must(g.byKey, 'r:Shadow Knight Epic Quest').gives?.map((x) => x.item), ["Lhranc's Token"])
  assert.equal(must(g.byKey, 'q:Darkforge Armor Quests').lines[0], 'Quest for 3 items')
})

test('four combines each use up a Geozite Tool, with its quest planned too', () => {
  assert.equal(need('Geozite Tool', 'Warrior Pike Quests'), 4)
  assert.equal(must(planned('Geozite Tool Quest', 'Warrior Pike Quests').byKey, 'r:Geozite Tool Quest').need, 4)
})

test('one step per source: one buy gives both ales, and both are asked for', () => {
  const page = 'The Bones of Darak Lightforge'
  for (const combine of [false, true]) {
    const rows = questItemsNeeded(graph([page], { combine }), [page], PACK.items)
    assert.deepEqual(rows.filter((r) => /dwarven ale|^pick$/i.test(r.item)).map((r) => [r.item, r.need]).sort(), [['Dwarven Ale', 2], ['Pick', 1]], `combine ${String(combine)}`)
  }
})

test('a page and a plan of that page alone need the same', () => {
  for (const page of CAT.keys()) {
    const sum = new Map<string, number>()
    for (const r of questItemsNeeded(graph([page]), [page], PACK.items)) sum.set(questCountKey(r.item), (sum.get(questCountKey(r.item)) ?? 0) + r.need)
    const plan = new Map([...questPlanItemNeeds(planned(page), [page], PACK.items, questCountKey)].map(([k, v]) => [k, v.need]))
    assert.deepEqual([...plan].sort(), [...sum].sort(), page)
  }
})

// ---- two quests, one item name ------------------------------------------------------------------------------------------

test('a letter from one NPC is not the letter from another: both quests keep their steps', () => {
  const [cards, arena] = ["Cheslin's Illusion Cards", 'Steel Warrior Initiation']
  for (const pages of [[cards, arena], [arena, cards]]) {
    const g = planned(...pages)
    assert.notEqual(stepOf(g, cards, 'A Sealed Letter').key, stepOf(g, arena, 'A Sealed Letter').key)
    assert.equal(need('Bat Wing', ...pages), need('Bat Wing', arena))
    assert.equal(need('Chrono Cyclone', ...pages), need('Chrono Cyclone', cards))
    assert.equal(need('A Sealed Letter', ...pages), need('A Sealed Letter', cards) + need('A Sealed Letter', arena))
    const ids = new Set(g.nodes.map((n) => n.step?.id))
    assert.deepEqual(pages.flatMap((p) => graph([p]).nodes).filter((n) => n.step !== undefined && !ids.has(n.step.id)).map((n) => n.key), [])
  }
})

test('its tick is one tick, on its own page and in the plan', () => {
  const [cards, arena] = ["Cheslin's Illusion Cards", 'Steel Warrior Initiation']
  const g = planned(arena, cards)
  const [a, c] = [stepOf(g, arena, 'A Sealed Letter'), stepOf(g, cards, 'A Sealed Letter')]
  assert.deepEqual(nodeTickKeys(c), [`${cards}|i:a sealed letter`])
  assert.deepEqual(tickedBy(g, nodeTickKeys(c)), [c.key])
  assert.deepEqual(tickedBy(g, nodeTickKeys(a)), [a.key])
  assert.deepEqual(tickedBy(graph([cards]), nodeTickKeys(c)), ['i:a sealed letter'])
})

test('epics planned together keep their own chains: the two journals, the two scribbled parchments', () => {
  const journals = planned('Necromancer Epic Quest', 'Necromancer Skullcap Quests')
  assert.notEqual(stepOf(journals, 'Necromancer Epic Quest', 'Journal').npc, stepOf(journals, 'Necromancer Skullcap Quests', 'Journal').npc)
  const parchments = planned('Enchanter Epic Quest', 'Rogue Epic Quest')
  assert.equal(stepOf(parchments, 'Enchanter Epic Quest', 'Scribbled Parchment').npc, 'Bozlum Blossom')
  assert.equal(stepOf(parchments, 'Rogue Epic Quest', 'Scribbled Parchment').npc, 'Eldreth')
  assert.equal(need('Large Muddy Sandals', 'Rogue Epic Quest', 'Enchanter Epic Quest'), 1)
})

test('a step given by one NPC and the same mob killed for it: the chain is drawn', () => {
  const pages = ['Bonethunder Staff Quest', 'The Regurgitonic']
  assert.ok(need('Flask of Nitrates', ...pages) >= 1)
  assert.ok(need('Honeycomb', 'Cure for Lempeck Hargrin', 'Exotic Drinks') >= 3)
})

// ---- what stands in for what -------------------------------------------------------------------------------------------

test('a quest that hands the item back, has a small chance of it, or pays another of its name gives none', () => {
  const pvp = ["Become PvP (Ak'Anon)", 'Become PvP (Erudin)']
  assert.deepEqual(tickedBy(planned(...pvp), [`${pvp[1]}|i:tome of order and discord`]), ['i:tome of order and discord'])
  const ring = ['The Clothspinner Sisters (evil)', 'Rat Shaped Rings']
  assert.deepEqual(tickedBy(planned(...ring), ['Rat Shaped Rings|i:rat shaped ring']), ['i:rat shaped ring'])
  const skull = planned("Shakey the Scarecrow's Head", 'Hollow Skull Quest')
  assert.ok(skull.byKey.has('i:torn parchment'), "the letter to Hyrill Pon is not Sornita's")
})

test('a planned quest stands where its reward is given, not at its end: the Daily Log', () => {
  const g = planned('Duster Models', 'Series C Black Boxes')
  const hand = g.nodes.find((n) => n.step?.page === 'Duster Models' && n.gives?.some((x) => x.item === 'Daily Log') === true)
  assert.deepEqual(hand?.kids, ['i:daily log'])
})

test('an armour set\'s box opens on the piece it is asked for', () => {
  const page = 'Custom Plate Helms - Thurgadin'
  const boxes = graph([page]).nodes.filter((n) => n.kind === 'quest')
  assert.ok(boxes.length >= 4)
  const g = graph([page], { open: Object.fromEntries(boxes.map((b) => [b.key, true])) })
  for (const b of boxes) assert.deepEqual(must(g.byKey, b.key).kids.map((k) => must(g.byKey, k).item), [b.item])
  const rows = questItemsNeeded(g, [page], PACK.items).map((r) => r.item)
  for (const b of boxes) assert.ok(rows.includes(b.item ?? ''), b.item)
})

test('a quest\'s box is here where a mob drops its reward', () => {
  const sash = must(graph(['Monk Epic Quest']).byKey, 'q:Monk Sash Quests')
  assert.ok(questStepZones(sash, PACK.npcs).includes('West Freeport'))
})

test('no tick is read by two steps, on any page', () => {
  for (const page of CAT.keys()) {
    const g = graph([page])
    for (const n of g.nodes) assert.deepEqual(tickedBy(g, nodeTickKeys(n)), [n.key], `${page}: ${n.key}`)
  }
})

// ---- the last box and Next ---------------------------------------------------------------------------------------------

test('the last box: rewards by class stay, a first pike does not name the end', () => {
  const finals = (page: string): string[] => graph([page]).questFinals[page]
  assert.deepEqual([...finals('The Spirit of Garzicor')].sort(), ['Ethereal Bladed Naginata', 'Pitted Iron Ring', "Sanctum Guardian's Earring"])
  assert.equal(finals('Warrior Pike Quests')[0], "Legionnaire's Mancatcher")
  assert.equal(finals("Collier's Weapon Treatment").length, 6, 'each of the six forges is an end of its own')
})

test('Next: the brew Gharin takes under either spelling, never a parchment of another name', () => {
  assert.ok(next('The Tattered Pouch').includes("Gharin's Note (evil)"))
  assert.ok(!next("Shakey the Scarecrow's Head").includes('Hollow Skull Quest'))
})
