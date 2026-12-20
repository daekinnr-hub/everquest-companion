// Warrior Epic Quest's end (owner 2026-12-10): the page's last part has three combines in the Red Scabbard. The first
// makes the Jagged Blade of War and ends the quest; the other two ("Combine Jagged Blade of War in the Red Scabbard",
// "Combine Blade of Strategy and Blade of Tactics in the Red Scabbard") are a swap you can make any time, back and
// forth. The graph drew them as two more steps and then an invented "Final: Kargek Redblade" turn-in (questSwap.ts).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import { questDone } from '../src/shared/quests/questGraphView'
import { buildQuestEvidence, questCountKey } from '../src/shared/quests/questEvidence'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { questFoldSwap } from '../src/shared/quests/questSwap'
import type { QuestStep } from '../src/shared/quests/types'
import type { QuestEntry } from '../src/shared/types'

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const FULL = hydrateQuestPack(REAL)
const CAT = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))
const PAGE = 'Warrior Epic Quest'
const SWAP_NOTE = 'Switch any time in the Red Scabbard: Jagged Blade of War ⇄ Blade of Strategy + Blade of Tactics'

function warriorEpic(held: Record<string, number> = {}) {
  const evidence = buildQuestEvidence({ held, turnIns: [], loot: [], standings: {}, itemKey: questCountKey })
  return buildQuestGraph({ quests: [must(CAT, PAGE)], catalog: (p) => CAT.get(p), details: FULL.details, items: FULL.items, npcs: FULL.npcs, inPlan: new Set([PAGE]), progress: { ticks: {}, plan: [PAGE], pins: [] }, evidence, options: { countKey: questCountKey } })
}

function lastSteps() {
  const steps = [...(FULL.details[PAGE]?.steps ?? [])].sort((a, b) => a.order - b.order)
  assert.ok(steps.length >= 3)
  return steps.slice(-3)
}

// Intent kept: the page's last three steps are still the make / split / join combines in the Red Scabbard (the graph
// reads the swap from them). Checked by what each step takes and gives, not its wording: the wiki and the quest review
// reword it ("in the Red Scabbard" became "in Red Scabbard", 2026-12-18, rev 210889).
test('the page still states the three combines (the data is unchanged; the graph reads the swap)', () => {
  const [make, split, join] = lastSteps()
  const takes = (x: QuestStep): string[] => [...(x.needs ?? []).map((n) => n.item), ...(x.container ? [x.container] : [])].sort()
  for (const x of [make, split, join]) {
    assert.equal(x.kind, 'craft', x.text)
    assert.match(x.text, /^Combine .*Red Scabbard/, x.text)
    assert.ok(takes(x).includes('Red Scabbard'), x.text)
  }
  assert.deepEqual(make.receives, ['Jagged Blade of War'])
  assert.deepEqual(takes(split), ['Jagged Blade of War', 'Red Scabbard'])
  assert.deepEqual([...(split.receives ?? [])].sort(), ['Blade of Strategy', 'Blade of Tactics'])
  assert.deepEqual(takes(join), ['Blade of Strategy', 'Blade of Tactics', 'Red Scabbard'])
  assert.deepEqual(join.receives, ['Jagged Blade of War'])
})

test('the last node is combine 1, the Jagged Blade of War: no Kargek Redblade final turn-in', () => {
  const g = warriorEpic()
  const [make] = lastSteps()
  assert.deepEqual(g.questRootKeys[PAGE], [`r:${PAGE}`])
  const root = must(g.byKey, `r:${PAGE}`)
  assert.equal(root.kind, 'combine')
  assert.equal(root.item, 'Jagged Blade of War')
  assert.deepEqual(root.step, { page: PAGE, id: make.id })
  assert.deepEqual(root.parents, [])
  // nothing hands over to Kargek after the Red Scabbard: the only hand-ins to him are the page's own steps
  const toKargek = g.nodes.filter((n) => n.kind === 'hand' && n.npc === 'Kargek Redblade')
  assert.ok(toKargek.every((n) => n.step !== undefined && (n.gives?.length ?? 0) > 0), toKargek.map((n) => n.key).join(', '))
})

test('the swap is a note on that last node, never a node of the chain', () => {
  const g = warriorEpic()
  const [, split, join] = lastSteps()
  const root = must(g.byKey, `r:${PAGE}`)
  assert.ok((root.notes ?? []).includes(SWAP_NOTE), JSON.stringify(root.notes))
  assert.deepEqual(root.swapWith, ['Blade of Strategy', 'Blade of Tactics'])
  for (const id of [split.id, join.id]) assert.equal(g.nodes.find((n) => n.step?.id === id), undefined, id)
  for (const item of ['Blade of Strategy', 'Blade of Tactics']) assert.equal(g.nodes.find((n) => n.item === item), undefined, item)
  // the one Red Scabbard of the earlier fix: still needed once, by the last combine
  assert.equal(must(g.byKey, 'i:red scabbard').need, 1)
  assert.deepEqual(must(g.byKey, 'i:red scabbard').parents, [`r:${PAGE}`])
})

test('the quest is complete holding either form: the Jagged Blade of War, or Blade of Strategy and Blade of Tactics', () => {
  assert.equal(questDone(warriorEpic(), PAGE), false)
  const twoHand = warriorEpic({ 'jagged blade of war': 1 })
  assert.equal(must(twoHand.byKey, `r:${PAGE}`).state, 'held')
  assert.equal(questDone(twoHand, PAGE), true)
  const pair = warriorEpic({ 'blade of strategy': 1, 'blade of tactics': 1 })
  assert.equal(must(pair.byKey, `r:${PAGE}`).state, 'held')
  assert.equal(questDone(pair, PAGE), true)
  // every step under it reads done once the quest is
  assert.equal(must(pair.byKey, 'i:red scabbard').state, 'done')
  // one of the pair is not the other form
  assert.equal(questDone(warriorEpic({ 'blade of strategy': 1 }), PAGE), false)
})

test('questFoldSwap: only the last two combines that undo each other, after a step making the first form', () => {
  const s = (order: number, needs: string[], receives: string[], kind: QuestStep['kind'] = 'craft'): QuestStep =>
    ({ id: String(order), order, kind, text: `step ${String(order)}`, needs: needs.map((item) => ({ item })), receives }) as QuestStep
  const make = s(1, ['A', 'B', 'Box'], ['X'])
  const split = s(2, ['X', 'Box'], ['Y', 'Z'])
  const join = s(3, ['Y', 'Z', 'Box'], ['X'])
  const got = questFoldSwap([make, split, join])
  assert.ok(got !== undefined)
  assert.deepEqual(got.steps, [make])
  assert.deepEqual(got.swap, { at: '1', forms: ['X'], other: ['Y', 'Z'], note: 'Switch any time in the Box: X ⇄ Y + Z' })
  // a container given as the steps' own field (a rule read)
  const field = (x: QuestStep): QuestStep => ({ ...x, needs: x.needs?.filter((g) => g.item !== 'Box'), container: 'Box' })
  assert.equal(questFoldSwap([make, field(split), field(join)])?.swap.note, 'Switch any time in the Box: X ⇄ Y + Z')
  // not the end of the quest, a hand-in rather than a combine, no step making X first, or not an undo: no swap
  assert.equal(questFoldSwap([make, split, join, s(4, ['X'], ['W'], 'give')]), undefined)
  assert.equal(questFoldSwap([make, split, { ...join, kind: 'give' }]), undefined)
  assert.equal(questFoldSwap([s(1, ['A'], ['Q']), split, join]), undefined)
  assert.equal(questFoldSwap([make, split, s(3, ['Y', 'Box'], ['X'])]), undefined)
})

test('Warrior Epic Quest is the only page of the pack whose steps end in a swap', () => {
  const pages = Object.entries(FULL.details).flatMap(([page, d]) => (d.steps?.length && questFoldSwap(d.steps) ? [page] : []))
  assert.deepEqual(pages, [PAGE])
})
