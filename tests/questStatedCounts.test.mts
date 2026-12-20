// Counts the page states that no field of the final details carries (scripts/sources/questStatedCounts.ts, rules a to f,
// 2026-12-16). Each case is the shape of a real page; the real pages themselves are tests/questsShortCounts.test.mts.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { withStatedCounts } from '../scripts/sources/questStatedCounts'
import type { QuestItemNeed, QuestStep } from '../src/shared/quests/types'

const step = (s: Partial<QuestStep>): QuestStep => ({ id: 'x', order: 0, kind: 'give', text: '', ...s })
const steps = (list: Partial<QuestStep>[], page = '', required: string[] = []): QuestStep[] => withStatedCounts({ steps: list.map((s, order) => step({ ...s, id: String(order), order })) }, page, required).steps ?? []
const counts = (list: readonly QuestItemNeed[] | undefined): (number | undefined)[] => (list ?? []).map((g) => g.count)

test('a: the step\'s own words, before the whole name or by the last word of the one thing it takes', () => {
  assert.deepEqual(counts(steps([{ text: 'Give the four Crows Special Brew to Gharin', gives: [{ item: 'Crows Special Brew' }] }])[0].gives), [4])
  assert.deepEqual(counts(steps([{ text: 'Return the 4 combined teeth to Lanena', gives: [{ item: 'Piranha Tooth' }] }])[0].gives), [4])
  assert.deepEqual(counts(steps([{ kind: 'craft', text: 'Combine the six skulls in the skull chest', needs: [{ item: 'Tiny Glowing Skull' }, { item: 'A Skull Chest' }] }])[0].needs), [6, undefined])
  // several things share the number, or it is part of a name: no count
  assert.deepEqual(counts(steps([{ text: 'Hand all three heads to Jarah', gives: [{ item: "Hector's Head" }, { item: "Renaldo's Head" }, { item: "Jerald's Head" }] }])[0].gives), [undefined, undefined, undefined])
  assert.deepEqual(counts(steps([{ text: 'Hand the Four Warbeads to Vyzer', gives: [{ item: 'Four Warbeads' }] }])[0].gives), [undefined])
  // another line's words on a hand-in are no count of it
  assert.deepEqual(counts(steps([{ text: '2x sapphire - Bought', gives: [{ item: 'sapphire' }] }])[0].gives), [undefined])
  // a stated count stands
  assert.deepEqual(counts(steps([{ text: 'Give 4 Gems', gives: [{ item: 'Gem', count: 2 }] }])[0].gives), [2])
})

test('b: the line that gets it counts the one hand-in that takes it, never one of several', () => {
  const get = { kind: 'get' as const, text: 'Collect four Rhino', needs: [{ item: 'Rhino', count: 4 }] }
  assert.deepEqual(counts(steps([get, { text: 'Give Rhino to the Panther', gives: [{ item: 'Rhino' }] }])[1].gives), [4])
  const two = steps([get, { text: 'Give Rhino to the Panther', gives: [{ item: 'Rhino' }] }, { text: 'Give Rhino to the Bear', gives: [{ item: 'Rhino' }] }])
  assert.deepEqual(two.slice(1).flatMap((s) => counts(s.gives)), [undefined, undefined])
})

test('c: the page on getting it, never a guess or what is received', () => {
  const take = [{ text: 'Hand them over', gives: [{ item: 'Skull' }] }]
  assert.deepEqual(counts(steps(take, 'Keep killing until you have collected the six [[Skull]]s.')[0].gives), [6])
  assert.deepEqual(counts(steps(take, 'You get a 4-slot [[Bone Box]].\n\nFill it with [[Skull]] and combine')[0].gives), [4])
  assert.deepEqual(counts(steps(take, 'I looted around 2 [[Skull]] per hour. You receive 2 [[Skull]].')[0].gives), [undefined])
  const mob = [{ kind: 'kill' as const, npc: 'a froglok bounder', text: 'Kill a froglok bounder', receives: ['Javelin'] }, { kind: 'craft' as const, text: 'Combine the javelins', needs: [{ item: 'Javelin' }] }]
  assert.deepEqual(counts(steps(mob, "find four javelins, two from [[a froglok bounder|froglok bounders]]")[1].needs), [2])
})

test('d: a page with no steps asks for its counted items; with no count it stays as it was', () => {
  const d = withStatedCounts({}, 'For turning in 2 x regular [[Trunk]]: ... 1 x [[Horn]]', ['Trunk', 'Horn'])
  assert.deepEqual(d.handIns, [{ count: 2, item: 'Trunk' }, { item: 'Horn' }])
  const plain = {}
  assert.equal(withStatedCounts(plain, 'Bring the [[Trunk]].', ['Trunk']), plain)
})

test('e and f: what a combine line names goes in, and a thing to have along is on the step the page goes on to', () => {
  const [fill] = steps([{ kind: 'other', text: 'Fill the container with 4 Sulfur and combine to make a Bag of Sulfur.', receives: ['Bag of Sulfur'] }], '', ['Sulfur'])
  assert.deepEqual(fill.needs, [{ count: 4, item: 'Sulfur' }])
  const page = "You'll need your {{:Room Key}} first. The {{:Sketch}} is on the table.\n== Next =="
  const along = steps([{ kind: 'talk', text: 'Hail Bob' }, { kind: 'loot', text: 'Pick up the Sketch' }], page, ['Room Key', 'Sketch'])
  assert.deepEqual(along.map((s) => s.carry), [undefined, ['Room Key']])
  assert.deepEqual(steps([{ kind: 'loot', text: 'Pick up the Sketch' }], 'This quest no longer requires {{:Room Key}}. The {{:Sketch}} is here.', ['Room Key', 'Sketch']).map((s) => s.carry), [undefined])
})
