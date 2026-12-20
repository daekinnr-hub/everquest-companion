// Owner 2026-12-11. COUNTS: "if a single step says 'give 2 ABC to NPC' then a single step [count 2]; if it says 'Give ABC
// to NPC 1' and later 'Give ABC to NPC 2' that's 2 steps." An item obtained and then used is ONE item: Ranger Epic's four
// foraged items read x2 (the forage line and the combine both asked for them). OPTIONS: Bard Lambent Gems is a list of
// recipes ("For the X, give ... to Y"), not steps: four independent options, no Lambent Stone total of four.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import { buildQuestEvidence, questCountKey } from '../src/shared/quests/questEvidence'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import type { QuestEntry } from '../src/shared/types'
import type { QuestDetail } from '../src/shared/quests/types'
import { questLaterNeed, questMergedGives } from '../src/shared/quests/questSameItem'
import { packDetails, unpackDetails } from '../src/shared/quests/questPackDetails'
import { questDone } from '../src/shared/quests/questGraphView'
import type { QuestStep } from '../src/shared/quests/types'
import { detailWith, entry, step } from './questsGraphFixtures.mts'

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const FULL = hydrateQuestPack(REAL)
const CAT = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))

function realGraph(page: string) {
  const evidence = buildQuestEvidence({ held: {}, turnIns: [], loot: [], standings: {}, itemKey: questCountKey })
  return buildQuestGraph({ quests: [must(CAT, page)], catalog: (p) => CAT.get(p), details: FULL.details, items: FULL.items, npcs: FULL.npcs, inPlan: new Set([page]), progress: { ticks: {}, plan: [page], pins: [] }, evidence, options: { countKey: questCountKey } })
}

function fakeGraph(page: string, detail: QuestDetail) {
  const q = entry(page, { giver: 'Giver', rewards: [{ name: 'Prize' }] })
  return buildQuestGraph({ quests: [q], catalog: (p) => (p === page ? q : undefined), details: { [page]: detail }, items: {}, npcs: {}, inPlan: new Set([page]) })
}

test('Ranger Epic Quest: each foraged item is one item, forage line and combine together', () => {
  const g = realGraph('Ranger Epic Quest')
  for (const k of ['i:chilled tundra root', 'i:ripened heartfruit', 'i:speckled molded mushroom', 'i:sweetened mudroot']) assert.equal(must(g.byKey, k).need, 1, k)
})

test('an obtain line then a step using the item: the larger count stands, once', () => {
  const g = fakeGraph('Obtain Quest', detailWith([
    step({ kind: 'loot', text: 'Loot 4 Gnoll Pelt', needs: [{ item: 'Gnoll Pelt', count: 4 }] }),
    step({ kind: 'craft', text: 'Combine 3 Gnoll Pelt in the Loom', needs: [{ item: 'Gnoll Pelt', count: 3 }], receives: ['Cloth'] }),
    step({ kind: 'give', text: 'Give the Cloth to Giver', npc: 'Giver', gives: [{ item: 'Cloth' }], receives: ['Prize'] })
  ]))
  assert.equal(must(g.byKey, 'i:gnoll pelt').need, 4)
})

test('two separate obtain-and-use pairs of the same item add up (Get X, Combine X + A, Get X, Combine X + B)', () => {
  const g = fakeGraph('Two Hand Quest', detailWith([
    step({ kind: 'get', text: 'Get a Bone Chip', part: 'A', needs: [{ item: 'Bone Chip' }] }),
    step({ kind: 'craft', text: 'Combine a Bone Chip and the Left Rune', part: 'A', needs: [{ item: 'Bone Chip' }, { item: 'Left Rune' }], receives: ['Left Token'] }),
    step({ kind: 'get', text: 'Get a Bone Chip', part: 'B', needs: [{ item: 'Bone Chip' }] }),
    step({ kind: 'craft', text: 'Combine a Bone Chip and the Left Token', part: 'B', needs: [{ item: 'Bone Chip' }, { item: 'Left Token' }], receives: ['Prize'] })
  ]))
  assert.equal(must(g.byKey, 'i:bone chip').need, 2)
})

test('two hand-ins of an item to different NPCs add up', () => {
  const g = fakeGraph('Hand Ins Quest', detailWith([
    step({ kind: 'give', text: 'Give a Bone Chip to Arga', npc: 'Arga', gives: [{ item: 'Bone Chip' }], receives: ['Left Token'] }),
    step({ kind: 'give', text: 'Give a Bone Chip and the Left Token to Borga', npc: 'Borga', gives: [{ item: 'Bone Chip' }, { item: 'Left Token' }], receives: ['Prize'] })
  ]))
  assert.equal(must(g.byKey, 'i:bone chip').need, 2)
})

test('Get 4 Pelt, then four combines taking 1 each: 4, not 8', () => {
  const combine = (n: number) => step({ kind: 'craft', text: `Combine a Pelt in the Loom ${String(n)}`, part: 'A', needs: [{ item: 'Pelt' }], receives: [`Cloth ${String(n)}`] })
  const g = fakeGraph('Pelt Quest', detailWith([
    step({ kind: 'loot', text: 'Get 4 Pelt', part: 'A', needs: [{ item: 'Pelt', count: 4 }] }),
    combine(1), combine(2), combine(3), combine(4),
    step({ kind: 'give', text: 'Give the cloths to Giver', npc: 'Giver', gives: [{ item: 'Cloth 1' }, { item: 'Cloth 2' }, { item: 'Cloth 3' }, { item: 'Cloth 4' }], receives: ['Prize'] })
  ]))
  assert.equal(must(g.byKey, 'i:pelt').need, 4)
})

test('questLaterNeed: sums to the next step getting the item, the obtain line keeps what it has beyond', () => {
  const s = (order: number, o: Partial<QuestStep>): QuestStep => ({ id: String(order), order, kind: 'craft', text: 'x', ...o }) as QuestStep
  const all = (t: QuestStep): boolean => t.kind !== 'give' || t.npc !== 'gate'
  const get = s(0, { kind: 'get', needs: [{ item: 'X', count: 5 }] })
  const steps = [get, s(1, { needs: [{ item: 'X', count: 2 }] }), s(2, { needs: [{ item: 'X' }] }), s(3, { kind: 'get', receives: ['X'] }), s(4, { needs: [{ item: 'X', count: 9 }] })]
  assert.equal(questLaterNeed(steps, get, 'X', all), 3)
})

test('the options flag survives the pack', () => {
  const back = unpackDetails(packDetails({ P: { options: true, steps: [] } }))
  assert.equal(back.P.options, true)
  assert.equal(unpackDetails(packDetails({ P: { steps: [] } })).P.options, undefined)
})

test('a step naming one item twice in gives takes the sum (the owner override\'s two Ton Warrior Totems)', () => {
  assert.deepEqual(questMergedGives([{ item: 'Totem' }, { item: 'Skull' }, { item: 'totem' }]), [{ item: 'Totem', count: 2 }, { item: 'Skull' }])
})

test('Shaman Skull Quests: Mendglow Clay is asked twice, once per combine, Ton Warrior Totem once per source', () => {
  const g = realGraph('Shaman Skull Quests')
  assert.equal(must(g.byKey, 'i:mendglow clay').need, 2)
})

test('Bard Lambent Gems: four independent options, no summed Lambent Stone, the Fire Opal buy feeds one only', () => {
  const g = realGraph('Bard Lambent Gems')
  const roots = ['r:Bard Lambent Gems', ...['lambent fire opal', 'lambent star ruby', 'lambent sapphire'].map((x) => 'r:Bard Lambent Gems#' + x)]
  for (const r of roots) assert.equal(must(g.byKey, r).kids.some((k) => g.byKey.get(k)?.kind === 'hand' && !k.startsWith('i:fire opal')), false, r + ' hangs on no other gem')
  assert.equal(must(g.byKey, 'i:lambent stone').need, 1, 'not one stone per gem')
  const fire = must(g.byKey, 'r:Bard Lambent Gems#lambent fire opal')
  assert.ok(fire.kids.includes('i:fire opal'))
  assert.deepEqual(must(g.byKey, 'i:fire opal').kids, ['c:Bard Lambent Gems:550 gold'])
  for (const r of roots.filter((x) => x !== fire.key)) assert.ok(!must(g.byKey, r).kids.includes('i:fire opal'), r)
  assert.deepEqual(g.questOptions, ['Bard Lambent Gems'])
})

test('Bard Lambent Gems: the quest is done when any one gem is made, not all', () => {
  const g = realGraph('Bard Lambent Gems')
  const keys = must(new Map(Object.entries(g.questRootKeys)), 'Bard Lambent Gems')
  assert.equal(keys.length, 4)
  assert.equal(questDone(g, 'Bard Lambent Gems'), false)
  const one = must(g.byKey, keys[0])
  one.state = 'done'
  assert.equal(questDone(g, 'Bard Lambent Gems'), true)
  // an armour set (no options flag) still needs every root
  const set = { ...g, questOptions: undefined }
  assert.equal(questDone(set, 'Bard Lambent Gems'), false)
})

test('Lambent Armor Quests: seven independent piece roots, nothing chained between pieces, shared inputs asked once', () => {
  const g = realGraph('Lambent Armor Quests')
  const keys = must(new Map(Object.entries(g.questRootKeys)), 'Lambent Armor Quests')
  assert.equal(keys.length, 7)
  assert.deepEqual(g.questOptions, ['Lambent Armor Quests'])
  // no piece's subtree reaches another piece's root or hand-in
  const reach = (k: string, seen = new Set<string>()): Set<string> => { if (!seen.has(k)) { seen.add(k); for (const c of g.byKey.get(k)?.kids ?? []) reach(c, seen) } return seen }
  for (const k of keys) for (const other of keys.filter((x) => x !== k)) assert.equal(reach(k).has(other), false, k + ' does not hang on ' + other)
  assert.equal(must(g.byKey, 'i:lambent stone').need, 1, 'one stone, not one per piece')
  assert.equal(must(g.byKey, 'i:fire opal').need, 2, 'two opals for the largest hand-in, not the sum of Bracers and Greaves')
  assert.equal(must(g.byKey, 'i:ruby').need, 2)
})

test('Lambent Armor Quests: done when any one piece is made', () => {
  const g = realGraph('Lambent Armor Quests')
  const keys = must(new Map(Object.entries(g.questRootKeys)), 'Lambent Armor Quests')
  assert.equal(questDone(g, 'Lambent Armor Quests'), false)
  must(g.byKey, keys[3]).state = 'done'
  assert.equal(questDone(g, 'Lambent Armor Quests'), true)
})
