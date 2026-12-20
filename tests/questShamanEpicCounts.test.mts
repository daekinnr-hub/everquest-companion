// Shaman Epic Quest (pageId 15208) read ×2 and ×3 down its chain in the owner's app (2026-12-10: A Small Gem ×3, Envy +
// Woe 0/3, Marr's Promise 0/3, Black Fur Boots 0/2, Sparkling Gem ×2). Three double counts, none of them the page's:
//  1. "Combine the 6 pages in the booklet", then "Give the completed booklet to the Spirit Sentinel": the booklet was taken
//     twice from the pelt hand-in that gives it (with the Black Fur Boots). The combine only lends it now
//     (questSameItem.ts `questContainerLent`); the give takes it and waits on the combine.
//  2. "Talk to Abe the Abandoned" (A Broken Arrow, which no step takes) hung under the root as a loose step and again under
//     the follow-up talk the walkthrough puts after it (questAfterGivePlace.ts): its whole run read ×2.
//  3. With "One step per source" on (combineYields), "Take Envy, Woe, and Marr's Promise to the Wandering Spirit" yields
//     Shield of Falsehood AND Sparkling Gem in one node, and the two steps taking one each were summed (1 + 2 = 3).
//     A step run once yields every item: the most runs any one item asks (questYieldSplit.ts `questYieldsNeed`).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import { buildQuestEvidence, questCountKey } from '../src/shared/quests/questEvidence'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { questContainerLent } from '../src/shared/quests/questSameItem'
import { questYieldsNeed } from '../src/shared/quests/questYieldSplit'
import type { QuestStep } from '../src/shared/quests/types'
import type { QuestEntry } from '../src/shared/types'

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const FULL = hydrateQuestPack(REAL)
const CAT = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))

function graphOf(page: string, combineYields: boolean) {
  const evidence = buildQuestEvidence({ held: {}, turnIns: [], loot: [], standings: {}, itemKey: questCountKey })
  return buildQuestGraph({ quests: [must(CAT, page)], catalog: (p) => CAT.get(p), details: FULL.details, items: FULL.items, npcs: FULL.npcs, inPlan: new Set([page]), progress: { ticks: {}, plan: [page], pins: [] }, evidence, options: { countKey: questCountKey, combineYields } })
}

/** Every node asked more than once, gates aside (a standing is one requirement whatever its count). */
const multiples = (g: ReturnType<typeof graphOf>): string[] => g.nodes.filter((n) => n.kind !== 'gate' && n.need > 1).map((n) => `${n.key} ×${String(n.need)}`)

for (const combine of [false, true]) {
  const mode = combine ? 'combined' : 'split'
  test(`Shaman Epic Quest (${mode}): every step is needed once, the chain under the final hand-in not run three times`, () => {
    const g = graphOf('Shaman Epic Quest', combine)
    assert.deepEqual(multiples(g), [])
    for (const k of ['i:black fur boots', 'i:a small gem', 'i:envy', "i:marr's promise", 'i:shield of falsehood', 'i:a broken arrow', 'i:opaque gem', 'i:tiny gem']) {
      assert.equal(must(g.byKey, k).need, 1, k)
    }
    // the final names what it gives; the shield and the boots are earlier steps' (owner 2026-12-16, questFinalReward.ts)
    assert.deepEqual(must(g.byKey, 'r:Shaman Epic Quest').rewards, ['Spear of Fate'])
  })

  test(`Shaman Epic Quest (${mode}): the completed booklet is handed in after its combine, one booklet`, () => {
    const g = graphOf('Shaman Epic Quest', combine)
    const give = must(g.byKey, 's:Shaman Epic Quest:a7a58066')
    const combineStep = must(g.byKey, 's:Shaman Epic Quest:55450e6e')
    assert.ok(give.kids.includes(combineStep.key), 'the give waits on the combine')
    assert.equal(give.kidCounts[give.kids.indexOf(combineStep.key)], 0, 'as an order, no second copy')
    assert.equal(combineStep.kidCounts[combineStep.kids.indexOf('i:black fur boots')], 0, 'the combine only borrows the booklet')
    assert.equal(give.kidCounts[give.kids.indexOf('i:black fur boots')], 1, 'the give takes the one booklet')
  })

  test(`Shaman Epic Quest (${mode}): "Talk to Abe the Abandoned" waits under the greater spirit's talk only`, () => {
    const g = graphOf('Shaman Epic Quest', combine)
    assert.deepEqual(must(g.byKey, 'i:a broken arrow').parents, ['i:a small gem'])
  })

  test(`Warrior Epic Quest (${mode}): the Red Scabbard chain is asked once and the last node is combine 1`, () => {
    const g = graphOf('Warrior Epic Quest', combine)
    // Intent kept: nothing on the chain is asked more than once unless the page states that count (it once read
    // "i:rebreather ×2", the "two(2) Rebreathers" of Option 2; the 2026-12-18 review marks Option 2 optional, so the graph
    // drops it). Each multiple must match a count a step states; the Red Scabbard and its hand-ins stay at one.
    const stated = new Map<string, number>()
    for (const s of FULL.details['Warrior Epic Quest']?.steps ?? []) {
      for (const x of [...(s.needs ?? []), ...(s.gives ?? [])]) if ((x.count ?? 1) > 1) stated.set(`i:${x.item.toLowerCase()}`, x.count ?? 1)
    }
    for (const n of g.nodes.filter((x) => x.kind !== 'gate' && x.need > 1)) assert.equal(n.need, stated.get(n.key), `${n.key} ×${String(n.need)}`)
    for (const k of ['i:red scabbard', 'i:tenal`s note to kargek', 'i:spiroc wingblade', 'i:totem of the freezing war', "i:redblade's legacy"]) {
      assert.equal(must(g.byKey, k).need, 1, k)
    }
    const root = must(g.byKey, 'r:Warrior Epic Quest')
    assert.equal(root.kind, 'combine')
    assert.equal(root.item, 'Jagged Blade of War')
  })
}

test('questYieldsNeed: a step yielding two items runs as often as its most-asked item, not once per consumer', () => {
  const kids = (k: string, n: number, need: number) => ({ kids: [k], kidCounts: [n], need })
  const byKey = new Map([
    ['a', kids('x', 1, 2)],
    ['b', kids('x', 1, 1)],
    ['c', kids('x', 1, 1)]
  ])
  const n = { key: 'x', yields: ['Gem', 'Shield'], parents: ['a', 'b'] }
  const takes = new Map([
    ['a', [{ item: 'Gem' }]],
    ['b', [{ item: 'Shield' }]]
  ])
  assert.equal(questYieldsNeed(n, byKey, takes), 2)
  // two steps taking the same item add up; an order edge (no item) is its own count
  assert.equal(questYieldsNeed({ ...n, parents: ['a', 'b', 'c'] }, byKey, new Map([...takes, ['c', [{ item: 'Shield' }]]])), 2)
  assert.equal(questYieldsNeed({ ...n, parents: ['b', 'c'] }, byKey, new Map([['b', [{ item: 'Shield' }]], ['c', [{ item: 'Shield' }]]])), 2)
  // an item count on one edge is not a run ("a Pick and two Dwarven Ales" from one buy)
  assert.equal(questYieldsNeed({ ...n, parents: ['b'] }, byKey, new Map([['b', [{ item: 'Gem' }, { item: 'Shield', count: 2 }]]])), 1)
  // one item, or a planned quest's stand-in: the plain sum stands
  assert.equal(questYieldsNeed({ ...n, yields: ['Gem'] }, byKey, takes), undefined)
  assert.equal(questYieldsNeed({ ...n, mergedParents: [{ parent: 'a', page: 'P', via: 'hand' }] }, byKey, takes), undefined)
})

test('questContainerLent: a combine lends its container to a later step taking it, not to another combine in it', () => {
  const s = (order: number, kind: QuestStep['kind'], text: string, x: Partial<QuestStep> = {}): QuestStep => ({ id: String(order), order, kind, text, ...x }) as QuestStep
  const made = s(1, 'give', 'Turn in the pelt', { receives: ['Boots', 'booklet'] })
  const combine = s(2, 'craft', 'Combine the 6 pages in the booklet', { needs: [{ item: 'booklet' }] })
  const give = s(3, 'give', 'Give the completed booklet to the Sentinel', { gives: [{ item: 'booklet' }] })
  assert.equal(questContainerLent([made, combine, give], 'booklet', combine), true)
  assert.equal(questContainerLent([made, combine], 'booklet', combine), false)
  // a second combine in it keeps the first one's copy (Warrior Epic's Red Scabbard): nothing is lent
  const again = s(3, 'craft', 'Combine more in the booklet', { needs: [{ item: 'booklet' }, { item: 'Page' }] })
  assert.equal(questContainerLent([made, combine, again], 'booklet', combine), false)
  // a fresh one got between: that step takes the fresh copy
  const fresh = s(3, 'get', 'Get another booklet', { receives: ['booklet'] })
  assert.equal(questContainerLent([made, combine, fresh, { ...give, order: 4 }], 'booklet', combine), false)
})
