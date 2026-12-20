// Warrior Epic Quest after the 2026-12-10 delta and quest review (owner 2026-12-10): the three combines all list the
// Red Scabbard they are done in ("Combine ... in the Red Scabbard"), so the graph took it three times: "Mark of the
// Sword ×3", Tiny Lute 0/3, Hand of the Maestro 1/3, and a held Totem of Fiery War (1 of 3) proved nothing below it.
// A combine in the container an earlier combine already used takes no new copy (questSameItem.ts
// `questContainerKept`). Holding the Totem then proves its hand-in and every step under it, with no ticks.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import { buildQuestEvidence, questCountKey } from '../src/shared/quests/questEvidence'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { nodeTickKeys, nodeTickOf } from '../src/shared/quests/questProgressStore'
import { encodeTickKey, questIdMaps } from '../src/shared/quests/questProgressKeys'
import { questContainerKept } from '../src/shared/quests/questSameItem'
import { questAwayOf, questAwayTag, questAwayWords } from '../src/shared/quests/questAway'
import type { WhereIndex } from '../src/shared/outputs/heldWhere'
import type { QuestStep } from '../src/shared/quests/types'
import type { QuestEntry } from '../src/shared/types'

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const FULL = hydrateQuestPack(REAL)
const CAT = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))
const PAGE = 'Warrior Epic Quest'
const BELOW_TOTEM = ['i:totem of the freezing war', 'i:heart of frost', "i:redblade's legacy", 'i:tiny lute', 'i:wax sealed note']

function warriorEpic(held: Record<string, number>, ticks: Record<string, boolean> = {}) {
  const evidence = buildQuestEvidence({ held, turnIns: [], loot: [], standings: {}, itemKey: questCountKey })
  return buildQuestGraph({ quests: [must(CAT, PAGE)], catalog: (p) => CAT.get(p), details: FULL.details, items: FULL.items, npcs: FULL.npcs, inPlan: new Set([PAGE]), progress: { ticks, plan: [PAGE], pins: [] }, evidence, options: { countKey: questCountKey } })
}

test('the three combines in the one Red Scabbard need it once: the Red Scabbard chain asks one of each', () => {
  const g = warriorEpic({})
  for (const k of ['i:red scabbard', 'i:spiroc wingblade', "i:tenal`s note to kargek", 'i:hand of the maestro', 'i:mark of the sword', 'i:totem of fiery war', 'i:tiny lute']) {
    assert.equal(must(g.byKey, k).need, 1, k)
  }
  // the combine making the Jagged Blade of War is the quest's last step (questSwap.ts): its root
  assert.deepEqual(must(g.byKey, 'i:red scabbard').parents, ['r:Warrior Epic Quest'])
})

test('a held Totem of Fiery War proves its hand-in and every step under it, with no ticks', () => {
  const g = warriorEpic({ 'totem of fiery war': 1 })
  assert.equal(must(g.byKey, 'i:totem of fiery war').state, 'held')
  for (const k of BELOW_TOTEM) assert.equal(must(g.byKey, k).state, 'done', k)
})

test('a Spiroc Wingblade in the bank: its kill is held, not Ready, and flagged "In bank" (owner 2026-12-10)', () => {
  const held = { 'spiroc wingblade': 1 }
  const where: WhereIndex = new Map([['spiroc wingblade', [{ storage: 'bank', count: 1, at: 1 }]]]) as WhereIndex
  const evidence = buildQuestEvidence({ held, turnIns: [], loot: [], standings: {}, itemKey: questCountKey, inventory: { counted: true, only: true, counts: held, where } })
  const g = buildQuestGraph({ quests: [must(CAT, PAGE)], catalog: (p) => CAT.get(p), details: FULL.details, items: FULL.items, npcs: FULL.npcs, inPlan: new Set([PAGE]), progress: { ticks: {}, plan: [PAGE], pins: [] }, evidence, options: { countKey: questCountKey } })
  const kill = must(g.byKey, 'i:spiroc wingblade')
  assert.equal(kill.state, 'held')
  assert.deepEqual(kill.away, { place: 'bank', count: 1, at: 1 })
  assert.equal(questAwayTag(kill.away), 'In bank')
})

test('the stored i: ticks still check the give steps (keys unchanged: "#15168|i:tiny lute")', () => {
  const { pageToId } = questIdMaps(FULL.details)
  const ticks = Object.fromEntries(['i:tiny lute', "i:redblade's legacy", 'i:totem of the freezing war', 'i:heart of frost', 'i:totem of fiery war'].map((k) => [`${PAGE}|${k}`, true]))
  const g = warriorEpic({}, ticks)
  for (const k of Object.keys(ticks)) {
    const n = must(g.byKey, k.slice(PAGE.length + 1))
    assert.equal(nodeTickOf(n, ticks), true, k)
    assert.equal(n.state, 'done', k)
    assert.deepEqual(nodeTickKeys(n), [k])
  }
  assert.equal(encodeTickKey(`${PAGE}|i:tiny lute`, pageToId), '#15168|i:tiny lute')
})

test('a combine in a container an earlier combine used takes no new copy; one after a hand-over of it does', () => {
  const s = (order: number, text: string, needs: string[], kind: QuestStep['kind'] = 'craft'): QuestStep =>
    ({ id: String(order), order, kind, text, needs: needs.map((item) => ({ item })) }) as QuestStep
  const a = s(1, 'Combine A and B in the Box', ['A', 'B', 'Box'])
  const b = s(2, 'Combine C in the Box', ['C', 'Box'])
  assert.equal(questContainerKept([a, b], 'Box', a), false)
  assert.equal(questContainerKept([a, b], 'Box', b), true)
  assert.equal(questContainerKept([a, b], 'C', b), false)
  const gave = { ...s(2, 'Give the Box to Bob', []), kind: 'give', gives: [{ item: 'Box' }] } as QuestStep
  const c = s(3, 'Combine C in the Box', ['C', 'Box'])
  assert.equal(questContainerKept([a, gave, c], 'Box', c), false)
  // a fresh one got between (Enchanter Epic: a new Enchanters Sack from each NPC) is a new copy
  const got = { ...s(2, 'Ask Bob for a Box', [], 'get'), receives: ['Box'] } as QuestStep
  assert.equal(questContainerKept([a, got, c], 'Box', c), false)
  // a combine that made the container into its result used it up (Enchanter Epic: "Sack for Polzin")
  const made = { ...s(1, 'Combine A and B in the Box', ['A', 'B', 'Box']), receives: ['Box for Bob'] } as QuestStep
  assert.equal(questContainerKept([made, b], 'Box', b), false)
  // "in the Box" is not "in the B"
  assert.equal(questContainerKept([a, b], 'B', b), false)
})

test("a step taking several copies names how many are stored: 1 in bags and 3 in the Hoard of 3 is '2 in Dragon's Hoard'", () => {
  const where: WhereIndex = new Map([['red dragon scales', [{ storage: 'carried', count: 1, at: 1 }, { storage: 'hoard', count: 3, at: 1 }]]]) as WhereIndex
  const a = questAwayOf('red dragon scales', 4, 3, where)
  assert.ok(a !== undefined)
  assert.equal(a.count, 2)
  assert.equal(questAwayTag(a), "2 in Dragon's Hoard")
  assert.equal(questAwayWords(a), "2 in Dragon's Hoard: take 2 out of the Dragon's Hoard")
  // the epic needs one: the one in the bags is enough
  assert.equal(questAwayOf('red dragon scales', 4, 1, where), undefined)
})
