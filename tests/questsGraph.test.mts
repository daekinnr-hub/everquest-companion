// QUESTS GRAPH — flat quest steps -> one DAG for a quest or a plan (src/shared/quests/questGraph.ts).
//
// Pins: Zimel's Blades as flat steps reproduces the mockup's hand-authored graphs.js tree; Torrid
// Corruptor's SoulFire is a quest node that opens Zimel's Blades; a plan shares the SoulFire step once
// with need 2; cycles stop; the depth cut marks "more"; the no-steps fallback; every state rule.

import { test } from 'node:test'
import { zoneDisplay } from '../src/shared/quests/questZone'
import assert from 'node:assert/strict'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import { standingRank } from '../src/shared/quests/questState'
import type { QuestEvidence } from '../src/shared/quests/types'
import {
  FIERY,
  TORRID,
  ZIMEL,
  detailWith,
  entry,
  fiery,
  input,
  step,
  torrid,
  treeOf,
  zimel,
  type TreeShape,
  RZ
} from './questsGraphFixtures.mts'

const H = (n: string, npc: string, kids?: TreeShape[]): TreeShape => ({ k: 'hand', n, npc, ...(kids ? { kids } : {}) })
const KL = (n: string, npc: string, kids?: TreeShape[]): TreeShape => ({ k: 'kill', n, npc, ...(kids ? { kids } : {}) })
const I = (n: string): TreeShape => ({ k: 'item', n })
const G = (fac: string, need: string): TreeShape => ({ k: 'gate', n: `${fac}: ${need}` })

// graphs.js "Zimel's Blades (SoulFire)", node for node.
const ZIMEL_TREE = H('SoulFire', 'Brother Hayle', [
  H('Note', 'Brother Hayle', [
    H('Sealed Note', 'Assistant Kiolna', [
      H('H. K. 102', 'a prisoner', [I('Bog Juice'), I('Edible Goo'), H('Bunker Cell #1', 'Tykar Renlin', [I("Drom's Champagne")])])
    ])
  ]),
  H('Testimony', 'Merko Quetalis', [
    KL('Token of Truth', 'Guard Willia', [
      H('Token of Generosity', 'Altunic Jartin', [I('Cloth Shirt'), G('Knights of Truth', 'Amiable')]),
      H('Token of Bravery', 'Merko Quetalis', [I('A Spider Venom Sac')])
    ])
  ]),
  KL('Glowing Sword Hilt', 'Xicotl'),
  H('Brilliant Sword of Faith', 'Valeron Dushire', [KL('Testimony of Truth', "Sir Lucan D'Lere"), G('Knights of Truth', 'Warmly')]),
  G('Priests of Life', 'Warmly')
])

const ev = (o: Partial<QuestEvidence>): QuestEvidence => ({ held: {}, handIns: [], looted: {}, standings: {}, ...o })

test("Zimel's Blades as flat steps reproduces the graphs.js tree", () => {
  const g = buildQuestGraph(input([zimel]))
  assert.deepEqual(g.roots, [RZ])
  assert.deepEqual(treeOf(g, RZ), ZIMEL_TREE)
  assert.equal(g.byKey.get("i:drom's champagne")?.need, 4)
  assert.equal(g.sparse, false)
  assert.equal(g.questRoots[ZIMEL], RZ)
  // parents first, depth = longest path, col = maxDepth - depth
  const seen = new Set<string>()
  for (const n of g.nodes) {
    for (const p of n.parents) assert.ok(seen.has(p), `${n.key} after its parent ${p}`)
    seen.add(n.key)
    assert.equal(n.col, g.maxDepth - n.depth)
  }
  assert.equal(g.byKey.get("i:drom's champagne")?.depth, 5)
})

test('a needs step lends its zone, how and vendor to the leaf it feeds', () => {
  const g = buildQuestGraph(input([zimel]))
  const drom = g.byKey.get("i:drom's champagne")
  assert.equal(drom?.zone, 'Highpass Hold')
  assert.equal(drom?.how, 'Buy')
  assert.equal(drom?.from, 'Bartender Jak')
  assert.equal(drom?.verb, "Buy Drom's Champagne ×4 from Bartender Jak")
})

test('zones: step NPC main zone, a single-zone drop, a vendor in a zone the graph visits', () => {
  const g = buildQuestGraph(input([zimel]))
  assert.equal(g.byKey.get(RZ)?.zone, zoneDisplay('Splitpaw Lair'))
  const sac = g.byKey.get('i:a spider venom sac')
  assert.deepEqual([sac?.zone, sac?.how, sac?.from], ['West Commonlands', 'Loot', 'a giant spider'])
  // Cloth Shirt: two vendor zones; North Freeport is visited (Valeron, Sir Lucan), Qeynos is not
  const shirt = g.byKey.get('i:cloth shirt')
  assert.deepEqual([shirt?.zone, shirt?.how, shirt?.from], ['North Freeport', 'Buy', 'Tailor A'])
  assert.equal(g.byKey.get('i:edible goo')?.zone, undefined)
})

test('display lines and verbs follow the mockup', () => {
  const g = buildQuestGraph(input([zimel]))
  const root = g.byKey.get(RZ)
  assert.deepEqual(root?.lines, ['Final: Brother Hayle', 'SoulFire', zoneDisplay('Splitpaw Lair')])
  assert.equal(root?.verb, 'Give Note + Testimony + Glowing Sword Hilt + Brilliant Sword of Faith to Brother Hayle')
  assert.deepEqual(g.byKey.get('i:glowing sword hilt')?.lines, ['Kill Xicotl', 'Glowing Sword Hilt', 'Lake Rathetear · L45'])
  assert.equal(g.byKey.get('i:bunker cell #1')?.verb, "Give Drom's Champagne ×4 to Tykar Renlin")
  assert.deepEqual(g.byKey.get('g:Priests of Life:Warmly')?.lines, ['Faction', 'Priests of Life: Warmly', 'You: ?'])
  const bog = g.byKey.get('i:bog juice')
  assert.equal(bog?.expandable, true)
  assert.deepEqual(bog?.lines, ['Crafted  ▸ recipe', 'Bog Juice', 'Brewing'])
})

test('The Torrid Corruptor: SoulFire is a quest node that opens Zimel\'s Blades in place', () => {
  const closed = buildQuestGraph(input([torrid]))
  const q = closed.byKey.get('q:' + ZIMEL)
  assert.equal(q?.kind, 'quest')
  assert.equal(q?.item, 'SoulFire')
  assert.deepEqual(q?.kids, [])
  assert.deepEqual(q?.lines, ['Quest for SoulFire', ZIMEL, '▸ click to expand'])
  assert.equal(closed.byKey.has('i:note'), false)

  // with no item data, only a quest in view can claim the reward: alone, SoulFire stays an item
  assert.equal(buildQuestGraph(input([torrid], { items: {} })).byKey.get('i:soulfire')?.kind, 'item')
  assert.equal(buildQuestGraph(input([torrid, zimel], { items: {} })).byKey.get('q:' + ZIMEL)?.kind, 'quest')

  const open = buildQuestGraph(input([torrid], { open: { ['q:' + ZIMEL]: true } }))
  assert.deepEqual(open.byKey.get('q:' + ZIMEL)?.kids, [RZ])
  assert.deepEqual(treeOf(open, RZ), ZIMEL_TREE)
  assert.deepEqual(open.byKey.get('i:note')?.own, [ZIMEL])
  assert.deepEqual(open.byKey.get('i:note')?.qs, [TORRID, ZIMEL])
})

test('a plan of SoulFire + Fiery Avenger + Torrid Corruptor shares the SoulFire step once, need 2', () => {
  const plan = [zimel, fiery, torrid]
  const g = buildQuestGraph(input(plan, { inPlan: new Set(plan.map((q) => q.page)) }))
  const soul = g.nodes.filter((n) => n.item === 'SoulFire')
  assert.equal(soul.length, 1)
  assert.equal(soul[0].key, RZ)
  assert.equal(soul[0].kind, 'hand')
  assert.equal(soul[0].need, 2)
  assert.deepEqual(soul[0].lines[1], 'SoulFire ×2')
  assert.deepEqual([...soul[0].parents].sort(), ['r:' + FIERY, 'r:' + TORRID])
  assert.deepEqual(soul[0].qs, [ZIMEL, FIERY, TORRID])
  assert.deepEqual(g.roots, ['r:' + FIERY, 'r:' + TORRID])
  assert.equal(g.questRoots[ZIMEL], RZ)
  assert.equal(g.byKey.has('q:' + ZIMEL), false)
  assert.deepEqual(g.sparseQuests, [FIERY])
  // Fiery Defender's only way in is the Paladin epic: a collapsed quest node
  assert.equal(g.byKey.get('q:Paladin Epic Quest')?.item, 'Fiery Defender')
})

test('a cycle stops at the node already on the path', () => {
  const a = entry('A', { rewards: [{ name: 'Alpha' }] })
  const b = entry('B', { rewards: [{ name: 'Beta' }] })
  const details = {
    A: detailWith([step({ kind: 'give', text: 'a', npc: 'X', gives: [{ item: 'Beta' }], receives: ['Alpha'] })]),
    B: detailWith([step({ kind: 'give', text: 'b', npc: 'Y', gives: [{ item: 'Alpha' }], receives: ['Beta'] })])
  }
  const g = buildQuestGraph(input([a, b], { details, items: {}, inPlan: new Set(['A', 'B']), catalog: (p) => ({ A: a, B: b })[p] }))
  assert.ok(g.nodes.length >= 2)
  for (const n of g.nodes) assert.ok(!n.kids.includes(n.key))
  // every node is reachable from a root and the order is still parents first
  const seen = new Set<string>()
  for (const n of g.nodes) {
    for (const p of n.parents) assert.ok(seen.has(p))
    seen.add(n.key)
  }
})

test('the depth cut marks "more" past three nested sub-quests', () => {
  const pages = ['Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5']
  const quests = pages.map((p, i) => entry(p, { rewards: [{ name: 'R' + i }] }))
  const details = Object.fromEntries(
    pages.map((p, i) => [p, detailWith([step({ kind: 'give', text: p, npc: 'N' + i, gives: i < 5 ? [{ item: 'R' + (i + 1) }] : [], receives: ['R' + i] })])])
  )
  const items = Object.fromEntries(pages.map((p, i) => ['R' + i, { sources: [{ kind: 'questReward' as const, from: p }] }]))
  const open = Object.fromEntries(pages.map((p) => ['q:' + p, true]))
  const byPage = new Map(quests.map((q) => [q.page, q]))
  const g = buildQuestGraph(input([quests[0]], { details, items, open, catalog: (p) => byPage.get(p) }))
  assert.ok(g.byKey.has('r:Q3'))
  assert.deepEqual(g.byKey.get('q:Q4')?.more, { reason: 'depth', hidden: 0 })
  assert.deepEqual(g.byKey.get('q:Q4')?.kids, [])
  assert.equal(g.byKey.has('r:Q4'), false)
  const shallow = buildQuestGraph(input([quests[0]], { details, items, open, catalog: (p) => byPage.get(p), options: { depthLimit: 1 } }))
  assert.deepEqual(shallow.byKey.get('q:Q2')?.more?.reason, 'depth')
})

test('the fan-out cap keeps the first kids and counts the rest', () => {
  const many = Array.from({ length: 20 }, (_, i) => 'Item ' + i)
  const q = entry('Big', { giver: 'Giver', rewards: [{ name: 'Prize' }], requiredItems: many })
  const g = buildQuestGraph(input([q], { details: {}, options: { fanOut: 5 } }))
  const root = g.byKey.get('r:Big')
  assert.equal(root?.kids.length, 5)
  assert.deepEqual(root?.more, { reason: 'fanOut', hidden: 15 })
})

test('no steps: a sparse hand-in to the giver, kids from handIns else requiredItems', () => {
  const g = buildQuestGraph(input([fiery]))
  assert.equal(g.sparse, true)
  const root = g.byKey.get('r:' + FIERY)
  assert.deepEqual([root?.kind, root?.npc, root?.sparse], ['hand', 'Irontoe Brewmaster', true])
  assert.deepEqual(root?.kids, ['q:' + ZIMEL, 'q:Paladin Epic Quest'])
  const bare = entry('Bare', { giver: 'Gus, Other Npc', rewards: [{ name: 'Hat' }], requiredItems: ['Bone Chips'], coin: '2 gold' })
  const b = buildQuestGraph(input([bare]))
  assert.deepEqual(b.byKey.get('r:Bare')?.kids, ['i:bone chips', 'c:Bare:2 gold'])
  assert.equal(b.byKey.get('r:Bare')?.npc, 'Gus')
  const none = buildQuestGraph(input([entry('Nothing')]))
  assert.deepEqual(none.roots, ['r:Nothing'])
})

test("loose steps chain only when they share an NPC or an item; otherwise siblings under the part's hand-in or the root; a line with nothing to link keeps its page place", () => {
  const steps = [
    step({ id: 'hail', part: 'Start', kind: 'talk', text: 'Hail Gus', npc: 'Gus', say: 'ready' }),
    step({ id: 'walk', part: 'Start', kind: 'travel', text: 'Go to the docks' }),
    step({ id: 'hail2', part: 'Start', kind: 'talk', text: 'Hail Gus again', npc: 'Gus', say: 'done' }),
    step({ id: 'kill', part: 'Fight', kind: 'kill', text: 'Kill the boss', npc: 'Boss' }),
    step({ id: 'end', part: 'End', kind: 'give', text: 'Give the coin', npc: 'Gus', coin: '5 gold', receives: ['Hat'] })
  ]
  const q = entry('Chain', { rewards: [{ name: 'Hat' }] })
  const g = buildQuestGraph(input([q], { details: { Chain: detailWith(steps) } }))
  assert.deepEqual(treeOf(g, 'r:Chain'), {
    k: 'hand',
    n: 'Hat',
    npc: 'Gus',
    kids: [
      { k: 'coin', n: '' },
      // owner 2026-12-03 ("the app only needs to show ACTION items"): an action line sits between the steps around it, never on the root
      { k: 'talk', n: 'Hail Gus again', npc: 'Gus', kids: [{ k: 'other', n: 'Go to the docks', kids: [{ k: 'talk', n: 'Hail Gus', npc: 'Gus' }] }] },
      { k: 'kill', n: 'Kill the boss', npc: 'Boss' }
    ]
  })
  assert.equal(g.byKey.get('s:Chain:hail')?.verb, 'Talk to Gus (say "ready")')
  assert.equal(g.byKey.get('s:Chain:walk')?.step?.id, 'walk')
})

test('an any-order kill list is siblings, not a chain', () => {
  const kills = Array.from({ length: 7 }, (_, i) => step({ id: 'k' + String(i), part: 'Kills', kind: 'kill', text: 'Kill mob ' + String(i), npc: 'Mob ' + String(i) }))
  const steps = [...kills, step({ id: 'end', part: 'Kills', kind: 'give', text: 'Report', npc: 'Gus', receives: ['Hat'] })]
  const q = entry('Path', { rewards: [{ name: 'Hat' }] })
  const g = buildQuestGraph(input([q], { details: { Path: detailWith(steps) } }))
  assert.equal(g.maxDepth, 1)
  assert.equal(g.byKey.get('r:Path')?.kids.length, 7)
})

test('standing words rank on the con ladder', () => {
  assert.ok(standingRank('Ally') > standingRank('Warmly'))
  assert.ok(standingRank('Amiable') > standingRank('Indifferent'))
  assert.equal(standingRank('amiably'), standingRank('Amiable'))
  assert.equal(standingRank('Scowls'), 0)
  assert.equal(standingRank('nonsense'), -1)
})

test('states: tick, hand-in, held, standing, parent, and a tick of false over a detected hand-in', () => {
  const evidence = ev({
    handIns: [{ ts: 100, npc: 'tykar renlin', item: "drom's champagne", count: 4 }],
    held: { 'bog juice': 1, 'a spider venom sac': 1 },
    heldFrom: { 'bog juice': 'inventory' },
    looted: { 'a spider venom sac': { ts: 50, source: 'a giant spider', zone: 'West Commonlands' } },
    standings: { 'knights of truth': 'Kindly', 'Priests of Life': 'Indifferent' }
  })
  const g = buildQuestGraph(input([zimel], { evidence, progress: { ticks: { [ZIMEL + '|i:edible goo']: true }, plan: [], pins: [] } }))
  const s = (k: string) => must(g.byKey, k)
  assert.deepEqual([s('i:bunker cell #1').state, s('i:bunker cell #1').why], ['done', 'handIn'])
  assert.deepEqual(s('i:bunker cell #1').evidence, { ts: 100, npc: 'Tykar Renlin' })
  assert.deepEqual([s("i:drom's champagne").state, s("i:drom's champagne").why], ['done', 'parent'])
  assert.deepEqual([s('i:bog juice').state, s('i:bog juice').evidence?.source], ['held', 'inventory'])
  assert.deepEqual(s('i:a spider venom sac').evidence, { count: 1, ts: 50, source: 'a giant spider', zone: 'West Commonlands' })
  assert.deepEqual([s('i:edible goo').state, s('i:edible goo').why], ['done', 'tick'])
  assert.deepEqual([s('g:Knights of Truth:Amiable').state, s('g:Knights of Truth:Amiable').why], ['met', 'standing'])
  assert.equal(s('g:Knights of Truth:Warmly').state, 'todo')
  assert.equal(s('g:Priests of Life:Warmly').state, 'todo')
  // ready: every kid of H. K. 102 is done or held; Token of Bravery's only kid is held
  assert.deepEqual([s('i:h. k. 102').state, s('i:h. k. 102').why], ['ready', 'kids'])
  assert.equal(s('i:token of bravery').state, 'ready')
  assert.equal(s('i:token of generosity').state, 'todo')
  assert.equal(s('i:token of generosity').missing, 1)

  const back = buildQuestGraph(input([zimel], { evidence, progress: { ticks: { [ZIMEL + '|i:bunker cell #1']: false }, plan: [], pins: [] } }))
  assert.equal(back.byKey.get('i:bunker cell #1')?.state, 'todo')
  assert.equal(back.byKey.get("i:drom's champagne")?.state, 'todo')
})

test('a done or held producer settles everything below it; the hand-in count must be met', () => {
  const short = ev({ handIns: [{ ts: 1, npc: 'tykar renlin', item: "drom's champagne", count: 3 }] })
  assert.equal(buildQuestGraph(input([zimel], { evidence: short })).byKey.get('i:bunker cell #1')?.state, 'todo')
  const g = buildQuestGraph(input([zimel], { evidence: ev({ held: { note: 1 } }) }))
  assert.equal(g.byKey.get('i:note')?.state, 'held')
  for (const k of ['i:sealed note', 'i:h. k. 102', 'i:bog juice', "i:drom's champagne"]) assert.equal(g.byKey.get(k)?.state, 'done', k)
  const tick = buildQuestGraph(input([zimel], { progress: { ticks: { [ZIMEL + '|' + RZ]: true }, plan: [], pins: [] } }))
  assert.ok(tick.nodes.every((n) => n.state === 'done'))
})

test('held counts use the count key and must reach the summed need', () => {
  const plan = [zimel, fiery, torrid]
  const one = ev({ held: { soulfire: 1 } })
  const g = buildQuestGraph(input(plan, { inPlan: new Set(plan.map((q) => q.page)), evidence: one }))
  assert.equal(g.byKey.get(RZ)?.state, 'todo')
  assert.equal(g.byKey.get(RZ)?.have, 1)
  const plus = buildQuestGraph(input([zimel], { evidence: ev({ held: { 'bog juice': 1 } }), options: { countKey: (n) => n.toLowerCase() + '!' } }))
  assert.equal(plus.byKey.get('i:bog juice')?.state, 'todo')
})

test('an open crafted item expands one recipe level', () => {
  const g = buildQuestGraph(input([zimel], { open: { 'i:bog juice': true } }))
  const bog = g.byKey.get('i:bog juice')
  assert.deepEqual(bog?.kids, ['i:water flask', 'i:bog muck'])
  assert.deepEqual(bog?.kidCounts, [1, 2])
  assert.equal(g.byKey.get('i:bog muck')?.need, 2)
  assert.deepEqual(bog?.lines[0], 'Crafted  ▾ recipe')
})

test("a gate's state reads the standing past the alias table, as its mark does (Temple Of Sol Ro is Temple of Solusek Ro)", () => {
  const ROD = 'Rod of Insidious Glamour Quest'
  const rod = entry(ROD)
  const steps = [step({ id: 'rod', part: 'Rod', kind: 'give', text: 'Give the gem', npc: 'Hyrill Woodsong', gives: [{ item: 'Gem' }], receives: ['Rod'], gate: { faction: 'Temple Of Sol Ro', standing: 'Amiable', text: 'amiable' } })]
  const evidence = ev({ standings: { 'Temple of Solusek Ro': 'Ally' } })
  const g = buildQuestGraph(input([rod], { catalog: (p) => (p === ROD ? rod : undefined), details: { [ROD]: detailWith(steps) }, evidence }))
  const gate = g.nodes.find((n) => n.kind === 'gate')
  assert.deepEqual([gate?.state, gate?.why, gate?.evidence?.standing], ['met', 'standing', 'Ally'])
})
