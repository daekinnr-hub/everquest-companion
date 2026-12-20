// "Expand earlier quests" (owner, 2026-12-16: "we need a "expand all prior uncompleted quests" type of button too").
// questEarlier.ts: every unfinished quest before the one on the page opens, at every depth the graph draws; a finished one
// stays shut; what the player opened or shut by hand keeps its place; a press with nothing left to open folds all back.
// And the player's place on screen when the graph grows (questGraphView.ts `questKeepPlace`).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { questEarlierPress, questHandToggle, questWithEarlier, type QuestEarlierAsk } from '../src/shared/quests/questEarlier'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import type { QuestGraph } from '../src/shared/quests/questGraphTypes'
import { questKeepPlace, readQuestGraphState } from '../src/shared/quests/questGraphView'
import { layoutQuestGraph } from '../src/shared/quests/questLayout'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { DEFAULT_QUEST_VIEW_PREFS, readQuestViewPrefs, writeQuestViewPrefs } from '../src/shared/quests/questViewPrefs'
import { EMPTY_QUEST_EVIDENCE, EMPTY_QUEST_PROGRESS } from '../src/shared/quests/types'
import type { QuestDetailIndex, QuestItemIndex } from '../src/shared/quests/types'
import type { QuestEntry } from '../src/shared/types'
import { detailWith, entry, step } from './questsGraphFixtures.mts'

// Q0 needs Q1's item, Q1 needs Q2's, ... each only from that quest; Q0 also needs the finished quest's
const name = (i: number): string => `Q${String(i)}`
const item = (i: number): string => `Thing ${String(i)}`
const N = 6
const give = (i: number, extra: string[] = []) => step({ kind: 'give', text: `Give ${item(i + 1)}`, npc: `Npc ${String(i)}`, gives: [item(i + 1), ...extra].map((x) => ({ item: x })), receives: [item(i)] })
const CAT: Record<string, QuestEntry> = { Done: entry('Done', { giver: 'D', rewards: [{ name: 'Done Thing' }] }) }
const DETAILS: QuestDetailIndex = { Done: detailWith([step({ kind: 'give', text: 'Give a rock', npc: 'D', gives: [{ item: 'Rock' }], receives: ['Done Thing'] })]) }
const ITEMS: QuestItemIndex = { 'Done Thing': { sources: [{ kind: 'questReward', from: 'Done' }] } }
for (let i = 0; i < N; i++) {
  CAT[name(i)] = entry(name(i), { giver: `Npc ${String(i)}`, rewards: [{ name: item(i) }] })
  DETAILS[name(i)] = detailWith([give(i, i === 0 ? ['Done Thing'] : [])])
  ITEMS[item(i)] = { sources: [{ kind: 'questReward', from: name(i) }] }
}
const build = (open: Record<string, boolean>): QuestGraph =>
  buildQuestGraph({
    quests: [must(new Map(Object.entries(CAT)), 'Q0')],
    catalog: (p) => CAT[p],
    details: DETAILS,
    items: ITEMS,
    npcs: {},
    open,
    progress: { ...EMPTY_QUEST_PROGRESS, ticks: { 'Q0|q:Done': true } },
    evidence: EMPTY_QUEST_EVIDENCE
  })
const ask = (x: Partial<QuestEarlierAsk> = {}) => questWithEarlier(build, { open: {}, shut: {}, expand: false, ...x })
const opened = (g: QuestGraph): string[] => g.nodes.filter((n) => n.kind === 'quest' && n.open).map((n) => n.key).sort()

test('off: the boxes are shut and counted, the finished one is not', () => {
  const { graph, earlier } = ask()
  assert.deepEqual(opened(graph), [])
  assert.deepEqual(earlier, { shut: ['q:Q1'], open: [] })
})

test('on: each opened quest\'s own quests open too, to the depth limit; nothing is left to open, the finished one stays shut', () => {
  const { graph, earlier } = ask({ expand: true })
  assert.deepEqual(opened(graph), ['q:Q1', 'q:Q2', 'q:Q3'], 'three deep, the graph\'s limit')
  assert.equal(must(graph.byKey, 'q:Q4').open, false, 'the box at the limit is drawn shut, as before')
  assert.deepEqual(earlier.shut, [], 'and never counted: a press could not open it')
  assert.equal(must(graph.byKey, 'q:Done').open, false)
})

test('by hand after it: a box shut stays shut and is counted again; one opened with the choice off stays open', () => {
  const on = ask({ expand: true })
  const hand = questHandToggle({ open: {}, shut: {} }, 'q:Q2', must(on.graph.byKey, 'q:Q2').open)
  assert.deepEqual(hand, { open: {}, shut: { 'q:Q2': true } })
  const after = ask({ expand: true, ...hand })
  assert.deepEqual([opened(after.graph), after.earlier.shut], [['q:Q1'], ['q:Q2']])
  assert.deepEqual(questHandToggle(hand, 'q:Q2', false), { open: { 'q:Q2': true }, shut: {} })
  assert.deepEqual(opened(ask({ open: { 'q:Q1': true } }).graph), ['q:Q1'])
})

test('a press opens what is shut, also what was shut by hand; with nothing shut it folds all back and leaves the recipes', () => {
  assert.deepEqual(questEarlierPress({ shut: ['q:Q2'], open: ['q:Q1'] }, { 'i:robe': true }), { expand: true, open: { 'i:robe': true }, shut: {} })
  assert.deepEqual(questEarlierPress({ shut: [], open: ['q:Q1'] }, { 'q:Q1': true, 'i:robe': true }), { expand: false, open: { 'i:robe': true }, shut: {} })
})

test('the choice is one for every quest page, off by default and kept; the hand marks are the page\'s own state', () => {
  assert.equal(readQuestViewPrefs(null).expandEarlier, false)
  assert.equal(readQuestViewPrefs(writeQuestViewPrefs({ ...DEFAULT_QUEST_VIEW_PREFS, expandEarlier: true })).expandEarlier, true)
  assert.deepEqual(readQuestGraphState({ open: { a: true }, shut: { 'q:Q2': true, bad: 1 } }), { open: { a: true }, shut: { 'q:Q2': true }, zones: false })
})

test('the player\'s place: the box clicked stays put both ways, else the step nearest the middle keeps its column', () => {
  const was = layoutQuestGraph(build({}))
  const now = layoutQuestGraph(build({ 'q:Q1': true }))
  const [a, b] = [must(was.byKey, 'q:Q1'), must(now.byKey, 'q:Q1')]
  assert.ok(b.x > a.x, 'the quest\'s steps came in on the left')
  assert.deepEqual(questKeepPlace(was, now, { held: 'q:Q1', middle: 0 }), { dx: b.x - a.x, dy: b.y - a.y })
  const free = questKeepPlace(was, now, { middle: must(was.byKey, 'r:Q0').x })
  assert.deepEqual(free, { dx: must(now.byKey, 'r:Q0').x - must(was.byKey, 'r:Q0').x, dy: 0 })
  assert.deepEqual(questKeepPlace(was, { nodes: [], byKey: new Map() }, { middle: 0 }), { dx: 0, dy: 0 })
})

// ---- the shipped pack --------------------------------------------------------------------------------------------------
const REAL = hydrateQuestPack({ details: questDetailsJson, items: questItemsJson, npcs: questNpcsJson, quests: (questsJson as { quests: QuestEntry[] }).quests } as unknown as QuestPackFiles)
const ENTRIES = (questsJson as { quests: QuestEntry[] }).quests
const BY = new Map(ENTRIES.map((q) => [q.page, q]))
const real = (page: string) => (open: Record<string, boolean>): QuestGraph =>
  buildQuestGraph({ quests: [must(BY, page)], catalog: (p) => BY.get(p), details: REAL.details, items: REAL.items, npcs: REAL.npcs, open })

test('the whole pack, every earlier quest open: no quest, hand-in or item drawn twice, and no count moved', () => {
  let widest = 0
  for (const q of ENTRIES) {
    const shut = real(q.page)({})
    if (!shut.nodes.some((n) => n.kind === 'quest')) continue
    const { graph, earlier } = questWithEarlier(real(q.page), { open: {}, shut: {}, expand: true })
    widest = Math.max(widest, graph.nodes.length)
    assert.deepEqual(earlier.shut, [], q.page)
    // a quest is a box, or steps written out, or the steps of its opened box: never two of them
    const places = graph.nodes.flatMap((n) => [...(n.folds ?? []), ...(n.kind === 'quest' && n.quest !== undefined ? [n.quest] : [])])
    assert.equal(new Set(places).size, places.length, q.page)
    // a hand-in another page's opened steps make again is one node
    const gives = graph.nodes.flatMap((n) => (n.kind === 'hand' && n.item !== undefined && n.npc !== undefined ? [`${n.npc}|${n.item}`.toLowerCase() + `|${n.own.join()}`] : []))
    const byPage = new Map<string, Set<string>>()
    for (const g of gives) {
      const [npc, item, own] = g.split('|')
      byPage.set(`${npc}|${item}`, (byPage.get(`${npc}|${item}`) ?? new Set()).add(own ?? ''))
    }
    for (const [k, pages] of byPage) assert.equal(pages.size, 1, `${q.page}: ${k} drawn from ${[...pages].join(' and ')}`)
  }
  assert.ok(widest > 50, String(widest))
})
