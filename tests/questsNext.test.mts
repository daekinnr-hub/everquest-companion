// QUESTS NEXT — the Next / Then tiles (src/shared/quests/questNext.ts, the mockup's nextSteps).
//
// Pins: ready hand-ins first, then a sub-quest to do first, then leaf gets (closest parent first),
// factions, coin; the tile lines; an all-done graph has no tiles.

import { test } from 'node:test'
import { zoneDisplay } from '../src/shared/quests/questZone'
import assert from 'node:assert/strict'
import { buildQuestGraph } from '../src/shared/quests/questGraph'
import { questNextSteps } from '../src/shared/quests/questNext'
import type { QuestEvidence } from '../src/shared/quests/types'
import { RZ, ZIMEL, detailWith, entry, input, items, npcs, step, torrid, zimel } from './questsGraphFixtures.mts'

const ctx = { items, npcs }
const ev = (o: Partial<QuestEvidence>): QuestEvidence => ({ held: {}, handIns: [], looted: {}, standings: {}, ...o })

test('ready hand-ins come first, then leaf gets ranked by how close their parent is', () => {
  const evidence = ev({
    handIns: [{ ts: 100, npc: 'tykar renlin', item: "drom's champagne", count: 4 }],
    held: { 'bog juice': 1, 'edible goo': 1, 'a spider venom sac': 1 }
  })
  const g = buildQuestGraph(input([zimel], { evidence }))
  const tiles = questNextSteps(g, ctx, 10)
  // both ready tiles first, in the graph's parents-first order
  assert.deepEqual(new Set(tiles.slice(0, 2).map((t) => t.key)), new Set(['i:h. k. 102', 'i:token of bravery']))
  const hk = tiles.find((t) => t.key === 'i:h. k. 102')!
  assert.deepEqual([hk.label, hk.text, hk.where, hk.rank], ['Hand in', 'Give Bog Juice + Edible Goo + Bunker Cell #1 to a prisoner', 'West Freeport', 0])
  // Cloth Shirt's parent misses only it (rank 1.1 - depth); the root's kids are mostly todo
  const shirt = tiles.find((t) => t.key === 'i:cloth shirt')!
  assert.deepEqual([shirt.label, shirt.text, shirt.where], ['Get', 'Cloth Shirt', 'Purchased · Tailor A · 1 more'])
  const hilt = tiles.find((t) => t.key === 'i:glowing sword hilt')!
  assert.equal(hilt.text, 'Glowing Sword Hilt: kill Xicotl')
  assert.ok(shirt.rank < hilt.rank)
  const gate = tiles.find((t) => t.label === 'Faction')!
  assert.equal(gate.rank, 2)
  assert.deepEqual(tiles.map((t) => t.rank), [...tiles.map((t) => t.rank)].sort((a, b) => a - b))
  assert.equal(questNextSteps(g, ctx).length, 3)
})

test('a collapsed sub-quest is "Quest first", ahead of every leaf get', () => {
  const g = buildQuestGraph(input([torrid]))
  const tiles = questNextSteps(g, ctx, 4)
  assert.deepEqual([tiles[0].label, tiles[0].text, tiles[0].where, tiles[0].rank], ['Quest first', ZIMEL, 'gives SoulFire', 0.5])
  assert.deepEqual(tiles.slice(1, 3).map((t) => t.label), ['Kill', 'Kill'])
  assert.equal(tiles.find((t) => t.key === 'i:burning soul of the pious')?.where, zoneDisplay('Splitpaw Lair'))
  const open = buildQuestGraph(input([torrid], { open: { ['q:' + ZIMEL]: true } }))
  assert.ok(!questNextSteps(open, ctx, 50).some((t) => t.label === 'Quest first'))
})

test('coin ranks last; a done graph has no tiles; the NPC loc joins the where line', () => {
  const q = entry('Coins', { giver: 'Gus', rewards: [{ name: 'Hat' }], requiredItems: ['Bone Chips'], coin: '2 gold' })
  const g = buildQuestGraph(input([q], { npcs: { Gus: { zones: ['Qeynos'], loc: { y: 10, x: -20 } } } }))
  const tiles = questNextSteps(g, ctx, 5)
  assert.deepEqual(tiles.map((t) => t.label), ['Get', 'Coin'])
  assert.equal(tiles[1].where, 'Not tracked from the log')
  const held = buildQuestGraph(input([q], { npcs: { Gus: { zones: ['Qeynos'], loc: { y: 10, x: -20 } } }, progress: { ticks: { 'Coins|c:Coins:2 gold': true }, plan: [], pins: [] }, evidence: ev({ held: { 'bone chips': 1 } }) }))
  const ready = questNextSteps(held, { items, npcs: { Gus: { zones: ['Qeynos'], loc: { y: 10, x: -20 } } } })
  assert.deepEqual([ready[0].label, ready[0].where], ['Hand in', 'Qeynos (10, -20)'])
  // the loc apart, so the tile draws it as a click that copies its /waypoint (owner, 2026-12-03)
  assert.deepEqual(ready[0].at, { zone: 'Qeynos', loc: { y: 10, x: -20 }, who: 'Gus' })
  assert.equal(tiles[1].at, undefined, 'a coin tile has no spot')
  const done = buildQuestGraph(input([zimel], { progress: { ticks: { [ZIMEL + '|' + RZ]: true }, plan: [], pins: [] } }))
  assert.deepEqual(questNextSteps(done, ctx), [])
})

test('talk and plain steps make Talk / Do tiles', () => {
  const steps = [
    step({ part: 'P', kind: 'talk', text: 'Hail Gus', npc: 'Gus', say: 'hello' }),
    step({ part: 'Q', kind: 'travel', text: 'Swim to the island' }),
    step({ part: 'R', kind: 'give', text: 'Give', npc: 'Gus', gives: [{ item: 'Shell' }], receives: ['Hat'] })
  ]
  const q = entry('Talky', { rewards: [{ name: 'Hat' }] })
  const g = buildQuestGraph(input([q], { details: { Talky: detailWith(steps) } }))
  const tiles = questNextSteps(g, ctx, 5)
  assert.deepEqual(tiles.map((t) => t.label).sort(), ['Do', 'Get', 'Talk'])
  assert.equal(tiles.find((t) => t.label === 'Talk')?.text, 'Talk to Gus (say "hello")')
})
