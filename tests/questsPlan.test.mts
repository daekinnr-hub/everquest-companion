// QUESTS PLAN — totals, Still to get, the zone-grouped list and the faction conflicts for a plan of
// several quests (src/shared/quests/questPlan.ts, the mockup's planPage).

import { test } from 'node:test'
import { zoneDisplay } from '../src/shared/quests/questZone'
import assert from 'node:assert/strict'
import { buildQuestGraph } from '../src/shared/quests/questGraph'
import { questPlanConflicts, questPlanSummary, questZoneGroups } from '../src/shared/quests/questPlan'
import type { QuestEntry } from '../src/shared/types'
import type { QuestEvidence } from '../src/shared/quests/types'
import { FIERY, TORRID, ZIMEL, detailWith, fiery, input, items, step, torrid, zimel } from './questsGraphFixtures.mts'

const ev = (o: Partial<QuestEvidence>): QuestEvidence => ({ held: {}, handIns: [], looted: {}, standings: {}, ...o })
const planOf = (plan: QuestEntry[], evidence?: QuestEvidence) =>
  buildQuestGraph(input(plan, { inPlan: new Set(plan.map((q) => q.page)), evidence }))

test('totals: steps done, items still to get, shared steps, zones still to visit', () => {
  const plan = [zimel, fiery, torrid]
  const g = planOf(plan, ev({ held: { 'bog juice': 2 }, handIns: [{ ts: 1, npc: 'tykar renlin', item: "drom's champagne", count: 8 }] }))
  const s = questPlanSummary(g, plan, items)
  assert.equal(s.stats.stepsTotal, g.nodes.length)
  // SoulFire x2: done Bunker Cell (both hand-ins), Drom's Champagne (parent); held: Bog Juice x2
  assert.equal(s.stats.stepsDone, 3)
  assert.equal(s.stats.itemKinds, s.stillToGet.length)
  assert.equal(s.stats.itemsToGet, s.stillToGet.reduce((t, r) => t + r.left, 0))
  // SoulFire and every node under it serve both Fiery Avenger and Torrid Corruptor
  const soulfireSubtree = g.nodes.filter((n) => n.qs.includes(FIERY) && n.qs.includes(TORRID) && n.kind !== 'gate').length
  assert.equal(s.stats.shared, soulfireSubtree)
  assert.ok(s.stats.shared >= 15)
  assert.ok(s.stats.zonesToVisit.includes(zoneDisplay('Splitpaw Lair')))
  assert.ok(!s.stats.zonesToVisit.includes('Highpass Hold') || g.nodes.some((n) => n.zone === 'Highpass Hold' && n.state !== 'done'))
})

test('Still to get: item rows with need, have, where and the quests served, by zone', () => {
  const plan = [zimel, fiery, torrid]
  const g = planOf(plan, ev({ held: { 'cloth shirt': 0, 'a spider venom sac': 0 } }))
  const rows = questPlanSummary(g, plan, items).stillToGet
  const sac = rows.find((r) => r.item === 'A Spider Venom Sac')!
  assert.deepEqual([sac.need, sac.have, sac.where], [2, 0, 'West Commonlands'])
  assert.deepEqual(sac.for, [ZIMEL, FIERY, TORRID])
  const goo = rows.find((r) => r.item === 'Edible Goo')!
  assert.equal(goo.where, 'No source data')
  const zoned = rows.filter((r) => r.zone).map((r) => r.zone ?? '')
  assert.deepEqual(zoned, [...zoned].sort((a, b) => a.localeCompare(b)))
  assert.ok(rows.findIndex((r) => !r.zone) > rows.findLastIndex((r) => r.zone))
})

test('zone groups: the travel plan, no fixed zone last, "N to do of M"', () => {
  const g = planOf([zimel], ev({ handIns: [{ ts: 1, npc: 'tykar renlin', item: "drom's champagne", count: 4 }] }))
  const groups = questZoneGroups(g)
  assert.equal(groups[groups.length - 1].zone, undefined)
  assert.equal(groups.reduce((s, z) => s + z.total, 0), g.nodes.length)
  const hh = groups.find((z) => z.zone === 'Highpass Hold')!
  // Drom's Champagne (done by parent), Bunker Cell (hand-in), Kiolna's Sealed Note (todo)
  assert.deepEqual([hh.open, hh.total], [1, 3])
  const col = (k: string) => g.byKey.get(k)!.col
  for (const z of groups) assert.deepEqual(z.keys.map(col), [...z.keys.map(col)].sort((a, b) => a - b))
  const firstCols = groups.filter((z) => z.zone).map((z) => Math.min(...z.keys.map(col)))
  assert.deepEqual(firstCols, [...firstCols].sort((a, b) => a - b))
})

test('conflicts: Torrid Corruptor lowers factions SoulFire needs, so SoulFire goes first', () => {
  const plan = [zimel, fiery, torrid]
  const c = questPlanConflicts(planOf(plan), plan)
  assert.deepEqual(c.map((x) => x.text).sort(), [
    "The Torrid Corruptor lowers Knights of Truth (-15); Zimel's Blades (SoulFire) needs Knights of Truth Warmly: do Zimel's Blades (SoulFire) first.",
    "The Torrid Corruptor lowers Priests of Life (-25); Zimel's Blades (SoulFire) needs Priests of Life Warmly: do Zimel's Blades (SoulFire) first."
  ])
  assert.ok(c.every((x) => !x.bNeedsA && !x.minor && x.a === TORRID && x.b === ZIMEL))
})

test('conflicts: when B needs A first the loss is budgeted; a small loss is minor; no gate, no conflict', () => {
  const lowersRage: QuestEntry = { ...zimel, factions: [{ name: 'Dismal Rage', up: false, amount: -3 }] }
  const plan = [lowersRage, torrid]
  const c = questPlanConflicts(planOf(plan), plan).filter((x) => x.a === ZIMEL)
  assert.equal(c.length, 1)
  assert.equal(c[0].text, "Zimel's Blades (SoulFire) lowers Dismal Rage (-3); The Torrid Corruptor needs Dismal Rage Kindly: minor, The Torrid Corruptor needs Zimel's Blades (SoulFire) first, so budget the loss.")
  assert.ok(c[0].bNeedsA && c[0].minor)
  const noAmount: QuestEntry = { ...zimel, factions: [{ name: 'dismal rage', up: false }] }
  const plain = questPlanConflicts(planOf([noAmount, torrid]), [noAmount, torrid]).filter((x) => x.a === ZIMEL)
  assert.match(plain[0].text, /^Zimel's Blades \(SoulFire\) lowers dismal rage; /)
  assert.deepEqual(questPlanConflicts(planOf([zimel]), [zimel]), [])
})

test('Still to get counts kill drops too, and need minus have', () => {
  const plan = [zimel, fiery, torrid]
  const g = planOf(plan, ev({ held: { "drom's champagne": 3 } }))
  const rows = questPlanSummary(g, plan, items).stillToGet
  const names = rows.map((r) => r.item)
  for (const n of ['Glowing Sword Hilt', 'Testimony of Truth', 'Burning Soul of the Pious']) assert.ok(names.includes(n), n)
  const drom = rows.find((r) => r.item === "Drom's Champagne")!
  assert.deepEqual([drom.need, drom.have, drom.left], [8, 3, 5])
  assert.ok(!names.includes('Note'), 'a step the quest hands over is not something to get')
})

test('Items needed: every item the graph needs, a step\'s own yield marked from this quest; Also mentioned apart', async () => {
  const { questItemsNeeded, questAlsoMentioned } = await import('../src/shared/quests/questPlan')
  const g = planOf([zimel])
  const rows = questItemsNeeded(g, [], items)
  const note = rows.find((r) => r.item === 'Note')!
  assert.equal(note.fromQuest, true)
  assert.equal(rows.find((r) => r.item === 'Cloth Shirt')?.fromQuest, false)
  assert.ok(!rows.some((r) => r.item === 'SoulFire'), 'the reward is not an item the quest needs')
  const zoned = rows.filter((r) => r.zone)
  for (let i = 1; i < zoned.length; i++) assert.ok((zoned[i - 1].zone ?? '') <= (zoned[i].zone ?? ''))
  assert.deepEqual(questAlsoMentioned(['Cloth Shirt', 'Water Flask', 'Water Flask'], rows), ['Water Flask'])
})

test('a kill dropping two items is two rows in Items needed and Still to get, each with its own have', async () => {
  const { questItemsNeeded, questStillToGet } = await import('../src/shared/quests/questPlan')
  const { detailWith, entry, step } = await import('./questsGraphFixtures.mts')
  const steps = [
    step({ id: 'k', kind: 'kill', text: 'Kill Miragul', npc: 'Miragul', receives: ["Miragul's Robe", "Miragul's Head"] }),
    step({ id: 'g', kind: 'give', text: 'Give', npc: 'Gus', gives: [{ item: "Miragul's Robe" }, { item: "Miragul's Head" }], receives: ['Hat'] })
  ]
  const q = entry('Miragul', { giver: 'Gus', rewards: [{ name: 'Hat' }] })
  const g = buildQuestGraph(input([q], { details: { Miragul: detailWith(steps) }, items: {}, evidence: ev({ held: { "miragul's head": 1 } }) }))
  const rows = questItemsNeeded(g, [], {})
  assert.deepEqual(rows.map((r) => [r.item, r.have]).sort(), [["Miragul's Head", 1], ["Miragul's Robe", 0]])
  assert.equal(new Set(rows.map((r) => r.key)).size, 2)
  assert.deepEqual(questStillToGet(g, [], {}).map((r) => r.item), ["Miragul's Robe"])
})

test('conflicts: a loss and a gate on one faction spelled two ways (the alias table) still conflict', () => {
  const ROD = 'Rod of Insidious Glamour Quest'
  const LOWER = 'Lowers Sol Ro'
  const rod: QuestEntry = { name: ROD, page: ROD }
  const lower: QuestEntry = { name: LOWER, page: LOWER, factions: [{ name: 'Temple of Solusek Ro', up: false, amount: -20 }] }
  const steps = [step({ id: 'rod', part: 'Rod', kind: 'give', text: 'Give the gem', npc: 'Hyrill Woodsong', gives: [{ item: 'Gem' }], receives: ['Rod'], gate: { faction: 'Temple Of Sol Ro', standing: 'Amiable', text: 'amiable' } })]
  const plan = [lower, rod]
  const byPage = new Map(plan.map((q) => [q.page, q]))
  const g = buildQuestGraph(input(plan, { catalog: (p) => byPage.get(p), details: { [ROD]: detailWith(steps) }, inPlan: new Set(plan.map((q) => q.page)) }))
  const c = questPlanConflicts(g, plan)
  assert.deepEqual(c.map((x) => [x.a, x.b]), [[LOWER, ROD]])
})

test('Items needed says why a row has nothing left to do: held covers the need, a held later item covers it, its step is done', async () => {
  const { questItemsNeeded, questNeededFirst, QUEST_SETTLED_TAG } = await import('../src/shared/quests/questPlan')
  const why = (e: QuestEvidence): Record<string, string | undefined> =>
    Object.fromEntries(questItemsNeeded(planOf([zimel], e), [], items).map((r) => [r.item, r.settledWhy]))
  // Bog Juice x5 held for a need of 1; Bunker Cell #1 held, so the champagne Tykar takes for it is covered
  const held = why(ev({ held: { 'bog juice': 5, 'bunker cell #1': 1 } }))
  assert.deepEqual([held['Bog Juice'], held['Bunker Cell #1'], held["Drom's Champagne"], held['Edible Goo']], ['held', 'held', 'covered', undefined])
  // the champagne handed to Tykar: that step is done, and the champagne with it
  const done = why(ev({ handIns: [{ ts: 1, npc: 'tykar renlin', item: "drom's champagne", count: 4 }] }))
  assert.deepEqual([done['Bunker Cell #1'], done["Drom's Champagne"], done['Bog Juice']], ['done', 'done', undefined])
  assert.deepEqual(QUEST_SETTLED_TAG, { held: '✓ enough', done: 'done', covered: 'covered' })
  // a reason exactly on the settled rows
  const rows = questItemsNeeded(planOf([zimel], ev({ held: { 'bog juice': 5 } })), [], items)
  assert.ok(rows.every((r) => (r.settledWhy !== undefined) === r.settled))
  // still needed first, settled after, each run in its own order; nothing dropped
  const g = questNeededFirst(rows)
  assert.deepEqual([...g.needed, ...g.settled].map((r) => r.key).sort(), rows.map((r) => r.key).sort())
  assert.deepEqual(g.needed.map((r) => r.key), rows.filter((r) => !r.settled).map((r) => r.key))
  assert.deepEqual(g.settled.map((r) => r.item), ['Bog Juice'])
})

test('questSettledWhy: open is none; met is done; a parent done without a held item is done', async () => {
  const { questSettledWhy } = await import('../src/shared/quests/questPlan')
  assert.equal(questSettledWhy({ state: 'todo' }), undefined)
  assert.equal(questSettledWhy({ state: 'ready', why: 'kids' }), undefined)
  assert.equal(questSettledWhy({ state: 'met', why: 'standing' }), 'done')
  assert.equal(questSettledWhy({ state: 'done', why: 'parent' }), 'done')
  assert.equal(questSettledWhy({ state: 'done', why: 'parent', evidence: { source: 'held', item: 'Gem' } }), 'covered')
  assert.equal(questSettledWhy({ state: 'held', why: 'held' }), 'held')
})
