// A hand-in a page copies from a planned sub-quest is that sub-quest's own final hand-in (owner 2026-12-09, Monk Epic
// Quest 4/41: "Kill an iksar betrayer for A Metal Pipe (Fi)" and "Loot Metal Pipe from an iksar betrayer" as two
// steps, each pipe asked twice). The epic page writes the Lost Circle sub-quest out again and names both pipes
// "A Metal Pipe"; the sub-quest's page names them as the item pages do, "Metal Pipe" (Fi, an iksar betrayer) and
// "A Metal Pipe" (Zan, a drolvarg pawbuster), two Lore items. With both planned, one path: the sub-quest's.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import type { QuestGraphNode } from '../src/shared/quests/questGraphTypes'
import { buildQuestEvidence, questCountKey } from '../src/shared/quests/questEvidence'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import type { QuestEntry } from '../src/shared/types'

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const FULL = hydrateQuestPack(REAL)
const CAT = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))
const EPIC = 'Monk Epic Quest'
const SUB = 'The Lost Circle'

function nodesOf(plan: string[]): QuestGraphNode[] {
  const evidence = buildQuestEvidence({ held: {}, turnIns: [], loot: [], standings: {}, itemKey: questCountKey })
  const g = buildQuestGraph({
    quests: plan.map((p) => must(CAT, p)),
    catalog: (p) => CAT.get(p),
    details: FULL.details,
    items: FULL.items,
    npcs: FULL.npcs,
    inPlan: new Set(plan),
    progress: { ticks: {}, plan, pins: [] },
    evidence,
    options: { countKey: questCountKey }
  })
  return [...g.nodes.values()]
}

const pipeSteps = (ns: readonly QuestGraphNode[]): QuestGraphNode[] => ns.filter((n) => /metal pipe/i.test(n.item ?? ''))

test('the epic and its planned sub-quest: one step per pipe, each needed once, in either plan order', () => {
  for (const plan of [[EPIC, SUB], [SUB, EPIC]]) {
    const ns = nodesOf(plan)
    const pipes = pipeSteps(ns)
    assert.deepEqual(pipes.map((n) => `${n.item} from ${n.npc} x${String(n.need)}`).sort(), ['A Metal Pipe from a drolvarg pawbuster x1', 'Metal Pipe from an iksar betrayer x1'], plan.join(' + '))
    const robe = ns.filter((n) => n.kind === 'hand' && n.item === 'Robe of the Whistling Fists')
    assert.equal(robe.length, 1, 'the robe is handed in once')
    assert.equal(robe[0].key, `r:${SUB}`, "the sub-quest's own hand-in stands for the epic's copy")
    assert.equal(robe[0].need, 1, "the epic's prereq link and its copied hand-in are one completion")
  }
})

test('the epic alone keeps its own steps (nothing planned to stand in)', () => {
  const pipes = pipeSteps(nodesOf([EPIC]))
  assert.equal(pipes.length, 2)
  assert.ok(pipes.every((n) => n.kind === 'kill' && n.item === 'A Metal Pipe'))
})

test('a page that makes the same hand-in twice keeps both (Trueshot: two spools of Dwarven Wire, not a copy)', () => {
  const keys = new Set(nodesOf(['Trueshot Longbow Quest', 'Tumpy Tonics']).map((n) => n.key))
  assert.ok(keys.has('i:dwarven wire') && keys.has('s:Trueshot Longbow Quest:6137b960'))
})

test("the copying page's own steps before the hand-in still show, under the planned hand-in (Armor of Ro)", () => {
  const ns = nodesOf(['Armor of Ro Quests', 'Soil of Underfoot'])
  const soil = ns.filter((n) => n.kind === 'hand' && n.item === 'Soil of Underfoot')
  assert.equal(soil.length, 1)
  assert.ok(ns.some((n) => n.key === 'g:Priests of Life:Amiable'), 'a faction gate of the chain is kept')
  assert.equal(ns.find((n) => n.key === 'i:fairy dust')?.need, 28, 'four Fairy Dust a soil, one soil for each of the seven bars, and none for the quest planned beside it')
})

test("a quest's own final hand-in is never taken over by another planned quest with the same reward", () => {
  // 48 rewards are shared; Messages For Neriak and Black Wolf Skin Quest are two such quests
  for (const [a, b] of [['Messages For Neriak', 'Black Wolf Skin Quest']]) {
    const keys = new Set(nodesOf([a, b]).map((n) => n.key))
    assert.ok(keys.has(`r:${a}`) && keys.has(`r:${b}`), `${a} and ${b} both keep their roots`)
  }
})
