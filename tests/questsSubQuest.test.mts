// A quest's sub-quests inside its own step tree (Malkil, 2026-12-05, relayed by the owner, on Magician Epic Quest):
// "The Quest for Broom of Trilon step should check as complete if you have the Broom of Trilon in your inventory",
// "Both Quest for Broom of Trilon and Quest for Shovel of Ponz should include a link to the sub quests", "For these two
// sub quests the 'Talk to Vira' steps are optional". shared/quests/questSubQuest.ts, questStepTree.ts `subQuestStep` /
// `startsSubQuest` / `toSubQuest`, questState.ts `subQuestHandedIn` (owner 2026-12-03: "a sub-quest input is satisfied
// when the item it gives is held or when the sub-quest is done"), `handKey` (his log names the pages' "A Broom" and
// "A Shovel" as "Broom +4" and "Shovel"), `readyPass` (an optional kid never holds a required step back).
// Synthetic fixtures only; the shipped pack is checked as a property and on the three pages the rule moved.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import type { QuestGraph, QuestGraphNode } from '../src/shared/quests/questGraphTypes'
import { buildQuestEvidence, questCountKey } from '../src/shared/quests/questEvidence'
import { questNodeLog } from '../src/shared/quests/questNodeLog'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { handInVerdict, makeStateCtx } from '../src/shared/quests/questState'
import { questForName, startsSubQuestLine, takenSpelling } from '../src/shared/quests/questSubQuest'
import type { QuestEvidence, QuestHandInEvidence, QuestItemIndex } from '../src/shared/quests/types'
import type { QuestEntry } from '../src/shared/types'
import { detailWith, entry, step } from './questsGraphFixtures.mts'

const MAIN = 'Staff Quest'
const SUB = 'Spade Quest'
const ev = (held: Record<string, number> = {}, handIns: QuestHandInEvidence[] = []): QuestEvidence => ({
  ...buildQuestEvidence({ held, turnIns: [], loot: [], standings: {}, itemKey: questCountKey }),
  handIns
})

const mainSteps = [
  step({ id: 'pages', part: 'Pages', kind: 'kill', npc: 'A Mage', text: 'Kill A Mage until you have the page', receives: ['Torn Page'] }),
  step({ id: 'keep', part: 'Pages', kind: 'get', text: 'Keep the spade that drops here', needs: [{ item: 'A Spade' }] }),
  step({ id: 'tome', part: 'Pages', kind: 'give', npc: 'Akk', text: 'Give the page to Akk', gives: [{ item: 'Torn Page' }], receives: ['Tome'] }),
  step({ id: 'talk', part: 'Earth', kind: 'talk', npc: 'Vera', text: 'Get the Spade of Ponz quest from Vera' }),
  step({ id: 'qfor', part: 'Earth', kind: 'other', text: 'Quest for Spade of Ponz.' }),
  step({ id: 'final', part: 'Earth', kind: 'give', npc: 'Tib', text: 'Bring these to Tib', gives: [{ item: 'Tome' }, { item: 'Spade of Ponz' }], receives: ['Earth Staff'] })
]
const subSteps = [
  step({ id: 'spade', kind: 'get', text: 'A Spade drops from magicians', needs: [{ item: 'A Spade' }] }),
  step({ id: 'vera', kind: 'give', npc: 'Vera', text: 'Give Ruby, A Spade to Vera', gives: [{ item: 'Ruby' }, { item: 'A Spade' }], receives: ['Spade of Ponz'] })
]
const qMain = entry(MAIN, { giver: 'Tib', rewards: [{ name: 'Earth Staff' }] })
const qSub = entry(SUB, { giver: 'Vera', rewards: [{ name: 'Spade of Ponz' }], requiredItems: ['Ruby', 'A Spade'] })
const ITEMS: QuestItemIndex = {
  'Spade of Ponz': { sources: [{ kind: 'questReward', from: SUB }], flags: ['No Drop'] },
  'A Spade': { sources: [{ kind: 'dropped', from: 'A Mage' }] },
  Ruby: { sources: [{ kind: 'purchased', from: 'Jeweler' }] }
}
const CAT: Record<string, QuestEntry> = { [MAIN]: qMain, [SUB]: qSub }
const SUBQ = `q:${SUB}`

function graph(e: QuestEvidence, since: Record<string, number> = {}): QuestGraph {
  return buildQuestGraph({
    quests: [qMain],
    catalog: (p) => CAT[p],
    details: { [MAIN]: detailWith(mainSteps), [SUB]: detailWith(subSteps) },
    items: ITEMS,
    npcs: {},
    evidence: e,
    progress: { ticks: {}, plan: [], pins: [], since },
    options: { countKey: questCountKey }
  })
}
/** The sub-quest's hand-in as the game names its items ("Spade +4", the page's "A Spade"). */
const VERA_TRADE: QuestHandInEvidence[] = [
  { ts: 1_000, npc: 'Vera', item: 'Ruby', count: 1 },
  { ts: 1_000, npc: 'Vera', item: 'Spade +4', count: 1 }
]

test('the words: "Quest for X" names X; the steps\' own spelling is found; a line to get the sub-quest from its giver', () => {
  assert.equal(questForName('Quest for Shovel of Ponz.'), 'Shovel of Ponz')
  assert.equal(questForName('Quest for the Soulfire first, ending with...'), 'the Soulfire')
  assert.equal(questForName('Complete quest for The Fiery Avenger, which includes the quest for SoulFire'), 'The Fiery Avenger')
  assert.equal(questForName('Leads to the Gnoll Bounty quest'), undefined)
  assert.equal(takenSpelling('the Soulfire', ['Dark Reaver', 'SoulFire']), 'SoulFire')
  const subs = [{ page: SUB, item: 'Spade of Ponz', giver: 'vera' }]
  assert.ok(startsSubQuestLine('Get the Spade of Ponz quest from Vera', 'Vera', subs))
  assert.ok(!startsSubQuestLine('Ask Vera about the spade', 'Vera', subs), 'no "quest": a talk about something else')
  assert.ok(!startsSubQuestLine('Get the Spade of Ponz quest from Vera', 'Tib', subs), 'not the giver')
})

test('the "Quest for" line IS the sub-quest node: it links the sub-quest, the hand-in takes it once', () => {
  const g = graph(ev())
  const n = must(g.byKey, SUBQ)
  assert.equal(n.kind, 'quest')
  assert.equal(n.quest, SUB)
  assert.equal(n.text, 'Quest for Spade of Ponz.')
  assert.deepEqual(n.step, { page: MAIN, id: 'qfor' })
  assert.equal(g.byKey.has(`s:${MAIN}:qfor`), false, 'no second node for the line')
  assert.equal(n.need, 1, 'its page place is an order: the need is not doubled')
  assert.ok(must(g.byKey, `r:${MAIN}`).kids.includes(SUBQ))
})

test('held reward: the line reads held; the sub-quest\'s final hand-in in the log (game spelling): done, "Handed in to Vera"', () => {
  assert.equal(must(graph(ev({ 'spade of ponz': 1 })).byKey, SUBQ).state, 'held')
  const done = must(graph(ev({}, VERA_TRADE)).byKey, SUBQ)
  assert.equal(done.state, 'done')
  assert.equal(done.why, 'handIn')
  assert.deepEqual(questNodeLog(done, undefined), { tone: 'ok', text: 'Handed in to Vera', ts: 1_000 })
  assert.equal(must(graph(ev({}, VERA_TRADE), { [SUB]: 2_000 }).byKey, SUBQ).state, 'todo', 'before the sub-quest\'s Start over: not counted')
  assert.equal(must(graph(ev({}, VERA_TRADE.slice(0, 1))).byKey, SUBQ).state, 'todo', 'half the hand-in: not done')
})

test('a hand-in takes the page\'s "A Spade" as the game\'s "Spade +4"; a held count keeps the two apart', () => {
  const ctx = makeStateCtx({ ticks: {}, evidence: ev({ spade: 1 }, VERA_TRADE), countKey: questCountKey })
  assert.equal(handInVerdict({ npc: 'Vera', own: [SUB], need: 1 }, [{ item: 'A Spade' }, { item: 'Ruby' }], ctx)?.state, 'done')
  assert.equal(handInVerdict({ npc: 'Tib', own: [SUB], need: 1 }, [{ item: 'A Spade' }], ctx), undefined, 'another NPC: no')
  assert.equal(must(graph(ev({ spade: 1 })).byKey, SUBQ).have, 0)
})

test('"Keep the spade": the item the sub-quest takes is no input of the next hand-in; the line is the sub-quest\'s note', () => {
  const g = graph(ev())
  assert.deepEqual(must(g.byKey, 'i:tome').kids, ['i:torn page'])
  assert.equal(g.byKey.has('i:a spade'), false)
  assert.deepEqual(must(g.byKey, SUBQ).notes, ['Keep the spade that drops here'])
})

test('the talk to the sub-quest\'s giver is optional and never holds the hand-in back', () => {
  const g = graph(ev({ tome: 1, 'spade of ponz': 1 }))
  const talk = must(g.byKey, `s:${MAIN}:talk`)
  assert.equal(talk.optional, true)
  assert.equal(talk.state, 'todo')
  const root = must(g.byKey, `r:${MAIN}`)
  assert.ok(root.kids.includes(talk.key))
  assert.equal(root.state, 'ready')
  assert.equal(root.missing, 0)
})

test('an optional kid that stands for an item the step hands over still holds it back (handed over first, given back)', () => {
  const Q = 'Key Quest'
  const steps = [
    step({ id: 'first', part: 'A', kind: 'give', npc: 'Whysia', optional: true, text: 'At night, give the key to Whysia', gives: [{ item: 'Old Key' }] }),
    step({ id: 'last', part: 'A', kind: 'give', npc: 'Tyokan', text: 'Give the key to Tyokan', gives: [{ item: 'Old Key' }], receives: ['Oil'] })
  ]
  const q = entry(Q, { giver: 'Tyokan', rewards: [{ name: 'Oil' }] })
  const g = buildQuestGraph({ quests: [q], catalog: (p) => (p === Q ? q : undefined), details: { [Q]: detailWith(steps) }, items: {}, npcs: {}, evidence: ev(), progress: { ticks: {}, plan: [], pins: [] }, options: { countKey: questCountKey } })
  assert.equal(must(g.byKey, `r:${Q}`).state, 'todo')
})

// ---- the shipped data -------------------------------------------------------------------------------------------

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const FULL = hydrateQuestPack(REAL)
const RCAT = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))
function real(page: string, e: QuestEvidence = ev()): QuestGraph {
  return buildQuestGraph({ quests: [must(RCAT, page)], catalog: (p) => RCAT.get(p), details: FULL.details, items: FULL.items, npcs: FULL.npcs, inPlan: new Set([page]), progress: { ticks: {}, plan: [page], pins: [] }, evidence: e, options: { countKey: questCountKey } })
}
const find = (g: QuestGraph, pred: (n: QuestGraphNode) => boolean, what: string): QuestGraphNode => {
  const n = g.nodes.find(pred)
  assert.ok(n, what)
  return n
}

test('Magician Epic Quest: "Quest for Broom of Trilon / Shovel of Ponz" are the sub-quests, Akksstaff takes only the torn pages, Talk to Vira is optional', () => {
  const g = real('Magician Epic Quest')
  // the 2026-12-09 review's override writes the lines without their full stop, and has them receive their item
  for (const [page, text] of [['Broom Of Trilon Quest', 'Quest for Broom of Trilon'], ['Shovel Of Ponz Quest', 'Quest for Shovel of Ponz']]) {
    const n = must(g.byKey, `q:${page}`)
    assert.equal(n.text, text)
    assert.equal(n.need, 1)
  }
  assert.ok(!g.nodes.some((n) => n.kind === 'other' && /^Quest for/.test(n.text ?? '')), 'no plain "Quest for" box left')
  const akk = find(g, (n) => n.npc === 'Akksstaff', 'the Akksstaff hand-in')
  assert.ok(akk.kids.every((k) => k.startsWith('i:torn page of mastery')), akk.kids.join(', '))
  assert.equal(find(g, (n) => n.kind === 'talk' && n.npc === 'Vira', 'Talk to Vira').optional, true)
  const earth = find(g, (n) => n.npc === 'Tiblner Milnik', 'the Tiblner Milnik hand-in')
  assert.ok(earth.kids.includes('i:dirt of underfoot') && earth.kids.includes('q:Shovel Of Ponz Quest') && earth.kids.includes('q:Broom Of Trilon Quest'))
})

test('Magician Epic Quest with the sub-quests\' Vira hand-ins in the log, as the game names the items: both read done', () => {
  const trades: QuestHandInEvidence[] = [
    ...['Star Ruby', 'Broom +4', 'Cyclops Toes', 'Griffon Feathers'].map((item) => ({ ts: 5_000, npc: 'Vira', item, count: 1 })),
    ...['Hill Giant Toes', 'Ruby', 'Shovel', 'Gargoyle Eye'].map((item) => ({ ts: 6_000, npc: 'Vira', item, count: 1 }))
  ]
  const g = real('Magician Epic Quest', ev({}, trades))
  assert.equal(must(g.byKey, 'q:Broom Of Trilon Quest').state, 'done')
  assert.equal(must(g.byKey, 'q:Shovel Of Ponz Quest').state, 'done')
  assert.equal(real('Broom Of Trilon Quest', ev({}, trades)).nodes.find((n) => n.key === 'r:Broom Of Trilon Quest')?.state, 'done', 'the sub-quest\'s own page too')
})

test('The Torrid Corruptor: "Quest for the Soulfire first" is the SoulFire sub-quest, still before Kill Hayle, needed once', () => {
  const g = real('The Torrid Corruptor')
  const q = must(g.byKey, "q:Zimel's Blades (SoulFire)")
  assert.equal(q.text, 'Quest for the Soulfire first, ending with...')
  assert.equal(q.need, 1)
  const hayle = find(g, (n) => n.kind === 'kill' && n.item === 'Burning Soul of the Pious', 'Kill Hayle for the Soul')
  assert.ok(hayle.kids.includes(q.key))
  assert.equal(hayle.kidCounts[hayle.kids.indexOf(q.key)], 0, 'an order, not an input')
})

test('the whole pack: a sub-quest node carrying a step is an input of a hand-in that takes its item, needed as that hand-in says', () => {
  let carried = 0
  for (const q of REAL.quests) {
    const g = real(q.page)
    for (const n of g.nodes) {
      if (n.kind !== 'quest' || n.step === undefined || n.item === undefined) continue
      carried++
      const item = n.item.toLowerCase()
      // a hand-in takes it, or a combine (the Necromancer Skullcap's bookmark goes into a hilt)
      const takers = n.parents.map((k) => must(g.byKey, k)).filter((p) => (p.gives ?? []).some((x) => x.item.toLowerCase() === item) || (p.kind === 'combine' && p.kidCounts[p.kids.indexOf(n.key)] > 0))
      assert.ok(takers.length > 0, `${q.page}: ${n.key} feeds no hand-in that takes ${n.item}`)
    }
  }
  assert.ok(carried >= 4, `found ${String(carried)}`)
})
