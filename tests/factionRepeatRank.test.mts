// The one ranking of a faction's raises against the player's items, and its words (factionRepeatRank.ts), on
// made-up quests and on the real catalog's Assist the Great Xelha (owner, 2026-12-05: "why do we not show this as
// the recommended and REPEATABLE option for getting dismal faction up?", with 1,687 Bone Chips held).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildFactionWorkIndex } from '../src/renderer/src/features/factions/factionQuests'
import {
  bestRepeats,
  heldOfCounts,
  rankRaises,
  repeatCostWords,
  repeatEachWords,
  repeatNowWords,
  repeatPlanOf,
  repeatSideWords,
  standingFloor,
  turnInsToReach
} from '../src/renderer/src/features/factions/factionRepeatRank'
import { foldInventory } from '../src/renderer/src/lib/itemName'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import type { QuestData, QuestEntry } from '../src/shared/types'

const CATALOG = (questsJson as QuestData).quests

const step = (name: string, item: string, count: number, amount: number): QuestEntry => ({
  name,
  page: name,
  factions: [
    { name: 'F', up: true, amount },
    { name: 'Other', up: false, amount: -1 }
  ],
  repeatable: true,
  repeatStep: { giver: `${name} NPC`, items: [item], count, factions: [{ name: 'F', up: true, amount }, { name: 'Other', up: false, amount: -1 }] }
})
const once = (name: string, amount: number): QuestEntry => ({ name, page: name, factions: [{ name: 'F', up: true, amount }] })
const raiseOf = (quests: QuestEntry[]): ReturnType<typeof buildFactionWorkIndex> extends Map<string, infer W> ? W : never => {
  const work = buildFactionWorkIndex(quests).get('f')
  assert.ok(work)
  return work
}

test("the held-count math: Xelha's Bone Chips with 1,687 held", () => {
  const work = buildFactionWorkIndex(CATALOG).get('dismal rage')
  const xelha = work?.raise.find((r) => r.page === 'Assist the Great Xelha')
  assert.ok(xelha)
  const plan = repeatPlanOf(xelha, 'dismal rage', heldOfCounts({ 'bone chips': 1687 }))
  assert.ok(plan)
  assert.equal(plan.item, 'Bone Chips')
  assert.equal(plan.per, 4)
  assert.equal(plan.have, 1687)
  assert.equal(plan.now, 421, '1,687 / 4, rounded down')
  assert.equal(plan.each, 5)
  assert.equal(plan.gain, 2105)
  assert.equal(repeatEachWords(plan), '+5 each')
  assert.equal(repeatNowWords(plan), 'you can do 421 now = +2105')
  assert.equal(repeatCostWords(plan), '4 x Bone Chips')
  const kot = plan.sides.find((s) => s.name === 'Knights of Truth')
  assert.ok(kot)
  assert.equal(kot.total, -421)
  assert.equal(repeatSideWords(kot), '−421 Knights of Truth')
  // Dubious at -213 points: Kindly (500) is 713 away, 143 turn-ins at +5
  assert.equal(turnInsToReach(-213, standingFloor('Kindly'), plan.each), 143)
})

test('fewer than one turn-in held, none held, and the per-turn-in loss', () => {
  const work = raiseOf([step('Again', 'Chip', 4, 5)])
  const r = work.raise[0]
  const short = repeatPlanOf(r, 'f', heldOfCounts({ chip: 3 }))
  assert.equal(short?.now, 0)
  assert.equal(short === null ? '' : repeatNowWords(short), 'you have 3 of 4')
  const none = repeatPlanOf(r, 'f', heldOfCounts({}))
  assert.equal(none === null ? 'x' : repeatNowWords(none), '')
  const loss = none?.sides.find((s) => s.name === 'Other')
  assert.equal(loss === undefined ? '' : repeatSideWords(loss), '−1 Other each')
})

test('a repeat the player can do now leads; the biggest gain now first; the rest keep the index order', () => {
  const work = raiseOf([once('Big Once', 100), step('Lanterns', 'Lantern', 1, 1), step('Chips', 'Chip', 4, 5), step('Pelts', 'Pelt', 4, 10)])
  // the index: sure repeats by payout, then the one-time quest
  assert.deepEqual(work.raise.map((r) => r.name), ['Pelts', 'Chips', 'Lanterns', 'Big Once'])
  const held = heldOfCounts({ chip: 40, lantern: 30 })
  // Chips: 10 turn-ins = +50; Lanterns: 30 = +30; Pelts: none held, kept in its place after them
  assert.deepEqual(rankRaises(work.raise, 'f', held).map((r) => r.name), ['Chips', 'Lanterns', 'Pelts', 'Big Once'])
  assert.deepEqual(rankRaises(work.raise, 'f', heldOfCounts({})).map((r) => r.name), ['Pelts', 'Chips', 'Lanterns', 'Big Once'])
})

test('a whole-quest repeat (no step read) and a mixed one get no count, never a guess', () => {
  const whole: QuestEntry = { name: 'Whole', page: 'Whole', repeatable: true, requiredItems: ['Chip'], factions: [{ name: 'F', up: true, amount: 5 }] }
  const mixed: QuestEntry = { ...whole, name: 'Mixed', page: 'Mixed', repeatMixed: true }
  const work = raiseOf([whole, mixed])
  const held = heldOfCounts({ chip: 400 })
  for (const r of work.raise) assert.equal(repeatPlanOf(r, 'f', held), null, r.name)
})

test('the pointer: sure repeats only, in the one order, never the quest on screen', () => {
  const work = raiseOf([once('Big Once', 100), step('Chips', 'Chip', 4, 5), step('Pelts', 'Pelt', 4, 10)])
  const held = heldOfCounts({ chip: 8 })
  assert.deepEqual(bestRepeats(work, 'f', held, { max: 2 }).map((p) => p.ref.name), ['Chips', 'Pelts'])
  assert.deepEqual(bestRepeats(work, 'f', held, { max: 2, skip: new Set(['Chips']) }).map((p) => p.ref.name), ['Pelts'])
  assert.deepEqual(bestRepeats(undefined, 'f', held, { max: 2 }), [])
})

test("the real catalog's Dismal Rage pointer is Xelha's Bone Chips, never The Torrid Corruptor", () => {
  const picks = bestRepeats(buildFactionWorkIndex(CATALOG).get('dismal rage'), 'dismal rage', heldOfCounts({ 'bone chips': 1687 }), { max: 2, skip: new Set(['The Torrid Corruptor']) })
  assert.equal(picks[0]?.ref.page, 'Assist the Great Xelha')
  assert.equal(picks[0]?.plan?.now, 421)
  assert.ok(picks.every((p) => p.ref.page !== 'The Torrid Corruptor'))
})

test('rungs and reach', () => {
  assert.equal(standingFloor('Kindly'), 500)
  assert.equal(standingFloor('Amiable'), 100)
  assert.equal(standingFloor('amiably'), 100)
  assert.equal(standingFloor('Warmly'), 750)
  assert.equal(standingFloor('nonsense'), undefined)
  assert.equal(turnInsToReach(600, 500, 5), undefined, 'already there')
  assert.equal(turnInsToReach(undefined, 500, 5), undefined, 'no points')
  assert.equal(turnInsToReach(0, 500, undefined), undefined, 'no stated amount')
  assert.equal(heldOfCounts({ 'leatherfoot raider skullcap': 9 })('Leatherfoot Raider Skullcap (drop)'), 9)
})

test('heldOfCounts looks the item up by its counting key', () => {
  assert.equal(heldOfCounts(foldInventory({ foo: 2 }))('Foo +1'), 2)
  assert.equal(heldOfCounts(foldInventory({ foo: 2 }))('FOO'), 2)
})

test('heldOfCounts of the folded export finds an item whose export row is a tier or starred', () => {
  assert.equal(heldOfCounts(foldInventory({ 'foo +1': 2 }))('Foo'), 2)
  assert.equal(heldOfCounts(foldInventory({ 'foo*': 3 }))('Foo'), 3)
  assert.equal(heldOfCounts(foldInventory({ 'foo*': 3 }))('Foo (drop)'), 3, 'the wiki disambiguator is tried bare')
  assert.equal(heldOfCounts(foldInventory({ 'foo*': 3 }))('Bar'), 0)
  assert.deepEqual(foldInventory({ 'foo*': 1, foo: 2 }), { foo: 3 })
})
