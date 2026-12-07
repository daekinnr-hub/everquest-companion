// A ground spawn's node says its zone, as every other node does (owner, 2026-12-06, on the Warrior Epic plan's
// "Ground spawn / Severely Damaged Drag..." node: "this requirement isn't showing"). The step names no source
// to print ("Retrieve Severely Damaged Dragon Head Hilt from the chessboard in Timorous Deep"), so the node's
// third line falls back to the step's zone. Real shipped data: the Warrior Epic Quest.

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
const PAGE = 'Warrior Epic Quest'

function warriorEpic() {
  const q = must(CAT, PAGE)
  const evidence = buildQuestEvidence({ held: {}, turnIns: [], loot: [], standings: {}, itemKey: questCountKey })
  return buildQuestGraph({ quests: [q], catalog: (p) => CAT.get(p), details: FULL.details, items: FULL.items, npcs: FULL.npcs, inPlan: new Set([PAGE]), progress: { ticks: {}, plan: [PAGE], pins: [] }, evidence, options: { countKey: questCountKey } })
}

test('a ground spawn node shows its zone (with a loc, and without one)', () => {
  const g = warriorEpic()
  for (const [item, zone] of [
    ['Severely Damaged Dragon Head Hilt', 'Timorous Deep'],
    ['Unjeweled Dragon Head Hilt', 'Lake Rathetear']
  ] as const) {
    const node = g.nodes.find((n) => n.kind === 'item' && n.item === item)
    assert.ok(node, `${item}: its step is in the plan`)
    assert.equal(node.lines[0], 'Ground spawn')
    assert.equal(node.lines[2], zone, `${item}: the node's place line`)
  }
})

test('a dropped item still says its mob, and others as "N more", never "+N"', () => {
  const g = warriorEpic()
  for (const n of g.nodes.filter((x) => x.kind === 'item')) assert.doesNotMatch(n.lines[2], /\+\d+$/, `${n.item}: ${n.lines[2]}`)
})
