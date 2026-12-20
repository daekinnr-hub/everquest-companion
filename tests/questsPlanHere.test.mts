// The Quests tab plan page's "This zone" (owner, 2026-12-08: "need a ZONE I'M in filter here also"):
// steps + the player's zone -> the steps drawn, by the quest overlay's same-zone rule (aliases through the
// zone table), the empty case with the nearest zone, and the list's tree still reaching a kept step.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { QuestGraph, QuestGraphNode } from '../src/shared/quests/questGraphTypes'
import type { QuestNpcIndex } from '../src/shared/quests/types'
import type { ZoneGraph } from '../src/shared/zoneTravel'
import { questPlanHere, questPlanHereEmpty, questPlanHereLine, questPlanNearestZone, questStepZone } from '../src/shared/quests/questPlanHere'
import { questZoneHere } from '../src/shared/quests/questOverlayZones'
import { questTree } from '../src/shared/quests/questGraphView'
import { readQuestViewPrefs } from '../src/shared/quests/questViewPrefs'

const node = (key: string, o: Partial<QuestGraphNode> = {}): QuestGraphNode =>
  ({ key, kind: 'item', state: 'todo', depth: 0, col: 0, need: 1, have: 0, qs: ['Q'], own: ['Q'], kids: [], kidCounts: [], parents: [], missing: 0, expandable: false, open: false, lines: ['', key, ''], verb: key, ...o }) as QuestGraphNode

/** A hand-made graph: roots are the nodes with no parent. */
function questGraphIndexOf(nodes: QuestGraphNode[]): QuestGraph {
  const roots = nodes.filter((n) => n.parents.length === 0).map((n) => n.key)
  return { nodes, byKey: new Map(nodes.map((n) => [n.key, n])), roots, questRoots: {}, questRootKeys: {}, maxDepth: Math.max(0, ...nodes.map((n) => n.col)), sparse: false, sparseQuests: [] } as unknown as QuestGraph
}

// root hand-in in Cabilis <- kill in The Overthere <- loot in Firiona Vie (the wiki's old name); a gate with no zone
function plan(): QuestGraph {
  return questGraphIndexOf([
    node('hand', { kind: 'hand', zone: 'Cabilis East', kids: ['kill', 'gate'], kidCounts: [1, 1], col: 2 }),
    node('kill', { kind: 'kill', zone: 'The Overthere', kids: ['loot'], kidCounts: [1], parents: ['hand'], col: 1 }),
    node('loot', { zone: 'Firiona Vie', parents: ['kill'], col: 0 }),
    node('gate', { kind: 'gate', parents: ['hand'], col: 1 }),
    node('npc', { kind: 'talk', npc: 'Zazlan Furscale', col: 0 })
  ])
}
const npcs: QuestNpcIndex = { 'Zazlan Furscale': { zones: ['Cabilis'] } } as unknown as QuestNpcIndex

test('the overlay\'s same-zone rule: one map stem through the zone table, else the same name', () => {
  assert.ok(questZoneHere('Firiona Vie', "Tomar's Terrorfields"), 'the rebuilt zone keeps its stem')
  assert.ok(questZoneHere('Cabilis East', 'Cabilis'))
  assert.ok(!questZoneHere('Cabilis West', 'Cabilis'), 'West keeps its own stem')
  assert.ok(questZoneHere('Nowhere Known', ' nowhere known'), 'unknown names compare as written')
  assert.ok(!questZoneHere('The Overthere', 'Cabilis'))
  assert.equal(questStepZone({ npc: 'Zazlan Furscale' }, npcs), 'Cabilis', 'no zone of its own: the NPC\'s')
})

test('only the steps in the zone are drawn; a kept step whose parents left is a root the list reaches', () => {
  const g = plan()
  const r = questPlanHere(g, "Tomar's Terrorfields", npcs)
  assert.deepEqual(r.graph.nodes.map((n) => n.key), ['loot'])
  assert.equal(r.shown, 1)
  assert.equal(r.noZone, 1, 'the gate')
  assert.deepEqual(r.graph.roots, ['loot'])
  assert.deepEqual(r.graph.byKey.get('loot')?.parents, [])
  assert.deepEqual(questTree(r.graph).map((t) => t.key), ['loot'])
  assert.equal(questPlanHereLine("Tomar's Terrorfields", r.shown), "Steps in Tomar's Terrorfields: 1")
})

test('Cabilis takes the alias step and the NPC\'s step; the edge between kept steps stays', () => {
  const r = questPlanHere(plan(), 'Cabilis', npcs)
  assert.deepEqual(r.graph.nodes.map((n) => n.key).sort(), ['hand', 'npc'])
  assert.deepEqual(r.graph.byKey.get('hand')?.kids, [], 'the kill and the gate left')
  assert.deepEqual([...r.graph.roots].sort(), ['hand', 'npc'])
  const two = questPlanHere(plan(), 'The Overthere', npcs)
  assert.deepEqual(two.graph.nodes.map((n) => n.key), ['kill'])
  assert.equal(two.graph.maxDepth, 0, 'empty columns close up')
})

test('no step in the zone: nothing drawn, and the nearest zone with an open step is named', () => {
  const g = plan()
  const r = questPlanHere(g, 'The Field of Bone', npcs)
  assert.equal(r.shown, 0)
  assert.equal(r.graph.nodes.length, 0)
  assert.equal(questPlanNearestZone(g, 'The Field of Bone', npcs, null), undefined, 'no zone graph: no nearest')
  // the walk is the overlay's (era-gated), so the nearest-zone check uses classic zones
  const exit = (zone: string, name: string) => ({ kind: 'walk' as const, zone, name, label: `to_${name.replace(/ /g, '_')}` })
  const zones: ZoneGraph = new Map([
    ['freportw', [exit('commons', 'West Commonlands')]],
    ['ecommons', [exit('commons', 'West Commonlands')]]
  ])
  const steps = questGraphIndexOf([node('far', { zone: 'East Commonlands' }), node('near', { zone: 'West Commonlands' }), node('elsewhere', { zone: 'Kaladim' })])
  assert.equal(questPlanHere(steps, 'West Freeport', npcs).shown, 0)
  assert.equal(questPlanNearestZone(steps, 'West Freeport', npcs, zones), 'West Commonlands', 'one zone away beats two')
  const nearDone = questGraphIndexOf(steps.nodes.map((n) => (n.key === 'near' ? { ...n, state: 'done' as const } : n)))
  assert.equal(questPlanNearestZone(nearDone, 'West Freeport', npcs, zones), 'East Commonlands', 'a finished step is no reason to go')
  assert.equal(questPlanHereEmpty('The Field of Bone', 'Cabilis East'), 'Nothing to do in The Field of Bone for your plan. Nearest: Cabilis East.')
  assert.equal(questPlanHereEmpty('The Field of Bone', undefined), 'Nothing to do in The Field of Bone for your plan.')
})

test('every step here: the graph comes back as it was', () => {
  const g = questGraphIndexOf([node('a', { zone: 'The Overthere' }), node('b', { zone: 'Overthere' })])
  const r = questPlanHere(g, 'The Overthere', npcs)
  assert.equal(r.graph, g)
  assert.equal(r.shown, 2)
})

test('the chip is remembered: off by default, read back from the stored prefs', () => {
  assert.equal(readQuestViewPrefs(null).thisZone, false)
  assert.equal(readQuestViewPrefs(JSON.stringify({ thisZone: true })).thisZone, true)
  assert.equal(readQuestViewPrefs(JSON.stringify({ thisZone: 'yes' })).thisZone, false)
})

test('a single quest page: the same filter over one quest\'s graph, and its empty state says "this quest"', async () => {
  const { buildQuestGraph } = await import('../src/shared/quests/questGraph')
  const { input, zimel, npcs: fixtureNpcs } = await import('./questsGraphFixtures.mts')
  const g = buildQuestGraph(input([zimel]))
  const zoneOf = (key: string): string | undefined => {
    const n = g.byKey.get(key)
    return n === undefined ? undefined : questStepZone(n, fixtureNpcs)
  }
  const r = questPlanHere(g, 'Highpass Hold', fixtureNpcs)
  assert.ok(r.shown > 0 && r.shown < g.nodes.length, 'some of Zimel\'s steps are in Highpass Hold, not all')
  for (const n of r.graph.nodes) assert.ok(questZoneHere(zoneOf(n.key) ?? '', 'Highpass Hold'), n.key)
  for (const k of r.graph.roots) assert.deepEqual(r.graph.byKey.get(k)?.parents, [], 'every kept step the list can reach')
  assert.equal(questTree(r.graph).length, r.graph.roots.length)
  assert.equal(questPlanHere(g, 'The Overthere', fixtureNpcs).shown, 0)
  assert.equal(questPlanHereEmpty('The Overthere', undefined, false), 'Nothing to do in The Overthere for this quest.')
  assert.equal(questPlanHereEmpty('The Overthere', 'Highpass Hold', true), 'Nothing to do in The Overthere for your plan. Nearest: Highpass Hold.')
})
