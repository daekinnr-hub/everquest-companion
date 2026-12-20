// A hand-in's follow-up talk (questAfterGivePlace.ts) waits on the hand-in as an ORDER when another parent already takes
// the hand-in's item: one turn-in gives one copy. It used to add an edge of 1 beside the real taker's 1, so the item and
// its whole chain read ×2 (bug hunt 2026-12-11, A1): Necromancer Epic's Symbol of the Serpent (Emkel's hand-in, then
// "Talk to ..." after it) and Monk Epic's Eye of Kaiaren (the page names one) and everything under them.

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

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const FULL = hydrateQuestPack(REAL)
const CAT = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))

function graphOf(page: string) {
  const evidence = buildQuestEvidence({ held: {}, turnIns: [], loot: [], standings: {}, itemKey: questCountKey })
  return buildQuestGraph({ quests: [must(CAT, page)], catalog: (p) => CAT.get(p), details: FULL.details, items: FULL.items, npcs: FULL.npcs, inPlan: new Set([page]), progress: { ticks: {}, plan: [page], pins: [] }, evidence, options: { countKey: questCountKey } })
}

test('Necromancer Epic Quest: one Symbol of the Serpent, its follow-up talk waits on the hand-in as an order', () => {
  const g = graphOf('Necromancer Epic Quest')
  for (const k of ['i:symbol of the serpent', 'i:twisted symbol of the apprentice', 'i:symbol of the apprentice', 'i:rolling stone moss', 'i:flowing black robe']) {
    assert.equal(must(g.byKey, k).need, 1, k)
  }
  const after = g.nodes.find((n) => n.key.endsWith('~after') && n.kids.includes('i:symbol of the serpent'))
  assert.ok(after, 'a follow-up talk waits on the Serpent hand-in')
  assert.equal(after.kidCounts[after.kids.indexOf('i:symbol of the serpent')], 0)
})

test('Monk Epic Quest: one Eye of Kaiaren, and the chain under it is run once', () => {
  const g = graphOf('Monk Epic Quest')
  for (const k of ['i:eye of kaiaren', "i:trunt's head", 'i:breath of gwan', 'i:charred scale', "i:danl's reference", 'i:immortals']) {
    assert.equal(must(g.byKey, k).need, 1, k)
  }
})
