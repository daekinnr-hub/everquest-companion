// After a quest's "Start over", holding an item no longer closes its steps (owner, 2026-12-18: "If they restart the
// quest, and they have one, maybe just only complete it when it sees the next message or the user clicks it"; a quest
// done again for a second copy, a pet's). shared/quests/questState.ts `heldSinceStart`: a held item counts only when
// the log shows a copy received after the Start over; before any Start over, as before. The log's own events and a
// tick stand.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildQuestGraph } from '../src/shared/quests/questGraph'
import type { QuestGraph, QuestGraphNode } from '../src/shared/quests/questGraphTypes'
import { questNodeTitle } from '../src/shared/quests/questGraphView'
import { buildQuestEvidence, questCountKey } from '../src/shared/quests/questEvidence'
import { QUEST_HELD_BEFORE_RESTART, questNodeLog } from '../src/shared/quests/questNodeLog'
import { nodeTickKeys } from '../src/shared/quests/questProgressStore'
import type { QuestEvidence, QuestHandInEvidence } from '../src/shared/quests/types'
import type { LootEvent } from '../src/shared/types'
import { detailWith, entry, step } from './questsGraphFixtures.mts'

const Q = 'Ogre Errand'
const steps = [
  step({ id: 'kill', part: 'A', kind: 'kill', text: 'Kill the Ogre Chief', npc: 'Ogre Chief' }),
  step({ id: 'tusk', part: 'A', kind: 'loot', text: 'Loot Ogre Tusk', receives: ['Ogre Tusk'] }),
  step({ id: 'ana', part: 'A', kind: 'give', text: 'Give the Ogre Tusk to Ana', npc: 'Ana', gives: [{ item: 'Ogre Tusk' }], receives: ['Tusk Charm'] }),
  step({ id: 'final', part: 'B', kind: 'give', text: 'Give the Tusk Charm to Cy', npc: 'Cy', gives: [{ item: 'Tusk Charm' }], receives: ['Reward'] })
]
const q = entry(Q, { giver: 'Cy', rewards: [{ name: 'Reward' }] })

const evidence = (held: Record<string, number>, o: { loot?: LootEvent[]; handIns?: QuestHandInEvidence[] } = {}): QuestEvidence => ({
  ...buildQuestEvidence({ held, turnIns: [], loot: o.loot ?? [], standings: {}, itemKey: questCountKey }),
  ...(o.handIns === undefined ? {} : { handIns: o.handIns })
})

function graph(ev: QuestEvidence, since?: number, ticks: Record<string, boolean> = {}): QuestGraph {
  const progress = { ticks, plan: [Q], pins: [], ...(since === undefined ? {} : { since: { [Q]: since } }) }
  return buildQuestGraph({ quests: [q], catalog: (p) => (p === Q ? q : undefined), details: { [Q]: detailWith(steps) }, items: {}, npcs: {}, evidence: ev, progress, options: { countKey: questCountKey } })
}

const byItem = (g: QuestGraph, item: string): QuestGraphNode => {
  const n = g.nodes.find((x) => x.item === item)
  assert.ok(n, item)
  return n
}
const kill = (g: QuestGraph): QuestGraphNode => {
  const n = g.nodes.find((x) => x.kind === 'kill')
  assert.ok(n)
  return n
}

const TUSK = { [questCountKey('Ogre Tusk')]: 1 }

test('before any Start over, holding the loot closes its step and the kill for it, as before', () => {
  const g = graph(evidence(TUSK))
  assert.equal(byItem(g, 'Ogre Tusk').state, 'held')
  assert.equal(kill(g).state, 'done')
})

test('after a Start over, a copy held from before closes nothing, and the step says why', () => {
  const g = graph(evidence(TUSK, { loot: [{ ts: 500, item: 'Ogre Tusk' }] }), 1000)
  const tusk = byItem(g, 'Ogre Tusk')
  assert.equal(tusk.state, 'todo')
  assert.equal(tusk.evidence?.heldBeforeRestart, true)
  assert.notEqual(kill(g).state, 'done', 'the kill for it is not proved by the old copy either')
  assert.equal(questNodeLog(tusk, undefined).text, QUEST_HELD_BEFORE_RESTART)
  assert.ok(questNodeTitle(tusk).includes("You started this quest over, so the one you already hold doesn't count"))
})

test('after a Start over, a copy the log shows received since counts again', () => {
  const g = graph(evidence(TUSK, { loot: [{ ts: 2000, item: 'Ogre Tusk' }] }), 1000)
  assert.equal(byItem(g, 'Ogre Tusk').state, 'held')
  assert.equal(kill(g).state, 'done')
  const arrived = graph({ ...evidence(TUSK), arrived: { [questCountKey('Ogre Tusk')]: 2000 } }, 1000)
  assert.equal(byItem(arrived, 'Ogre Tusk').state, 'held', 'an arrival by another road (given, bought, crafted) counts too')
})

test('after a Start over, a held product covers nothing under it; a hand-in since, or a tick, still closes a step', () => {
  const charm = { [questCountKey('Tusk Charm')]: 1 }
  assert.equal(byItem(graph(evidence(charm)), 'Tusk Charm').state, 'held', 'before: the charm held covers the hand-in that makes it')
  const g = graph(evidence(charm), 1000)
  assert.equal(byItem(g, 'Tusk Charm').state, 'todo')
  assert.notEqual(byItem(g, 'Ogre Tusk').state, 'done', 'the tusk under it is not covered by the old charm')
  const handIn = graph(evidence({}, { handIns: [{ ts: 1500, npc: 'ana', item: questCountKey('Ogre Tusk'), count: 1 }] }), 1000)
  assert.equal(byItem(handIn, 'Tusk Charm').state, 'done', 'the log shows the hand-in after the Start over')
  const tusk = byItem(graph(evidence(TUSK), 1000), 'Ogre Tusk')
  const ticked = graph(evidence(TUSK), 1000, Object.fromEntries(nodeTickKeys(tusk).map((k) => [k, true])))
  assert.equal(byItem(ticked, 'Ogre Tusk').state, 'done')
})
