// ONE STEP PER TALK and the timed run's length (owner, 2026-12-08, Shaman Epic's Test of Patience: "i feel we need a sort of
// step for each interaction on this step it's so long and complicated with copies of say commands you know?"; "we need a
// warning on the step that starts this indicating how long it will take ... and we can measure it all"). The rules:
// src/shared/quests/questSayChain.ts `withRun`, questWaitTime.ts; the owner's log notes: questPageWarns.ts `questAddObserved` and
// scripts/sources/questObservations.ts.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import type { QuestGraph, QuestGraphNode } from '../src/shared/quests/questGraphTypes'
import { buildQuestEvidence, questCountKey } from '../src/shared/quests/questEvidence'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { questNodeSays } from '../src/shared/quests/questSay'
import { questAfterGiveId, questIsAfterGiveId, questStepsWithAfterGives } from '../src/shared/quests/questSayChain'
import type { QuestSayLine, QuestStep } from '../src/shared/quests/types'
import { questAboutShort, questAboutTime, questTakesLines, questWaitMinutes } from '../src/shared/quests/questWaitTime'
import { questOverlayWarnLine } from '../src/shared/quests/questOverlayView'
import { applyQuestObservations, questObservationRetired, type QuestObservationFile } from '../scripts/sources/questObservations'
import type { QuestEntry } from '../src/shared/types'

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const FULL = hydrateQuestPack(REAL)
const RCAT = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))
function real(page: string): QuestGraph {
  const evidence = buildQuestEvidence({ held: {}, turnIns: [], loot: [], standings: {}, itemKey: questCountKey })
  return buildQuestGraph({ quests: [must(RCAT, page)], catalog: (p) => RCAT.get(p), details: FULL.details, items: FULL.items, npcs: FULL.npcs, inPlan: new Set([page]), progress: { ticks: {}, plan: [page], pins: [] }, evidence, options: { countKey: questCountKey } })
}

/** The Test of Patience's steps, the hand-in to Ooglyn first, each after the one before. Found by NPC, kind and item, never
 *  by a step id: the AI review's override of 2026-12-09 renamed the hand-in (408fc66a to 931fa621) and added steps of its
 *  own for Abe and the greater spirit, and the run keeps them (questSayChain.ts, THE RUN KEEPS ITS STEPS). */
function patience(g: QuestGraph): QuestGraphNode[] {
  const byStep = new Map(g.nodes.flatMap((n) => (n.step === undefined ? [] : [[n.step.id, n] as const])))
  const hand = g.nodes.find((n) => n.kind === 'hand' && n.npc === 'Ooglyn' && (n.gives ?? []).some((x) => x.item === 'Opaque Gem'))
  assert.ok(hand?.step, 'the Opaque Gem to Ooglyn')
  const ids = byStep.get(questAfterGiveId(hand.step.id))?.waitRun?.steps ?? []
  assert.equal(ids[0], hand.step.id, 'the run starts at the hand-in')
  return ids.map((id) => {
    const n = byStep.get(id)
    assert.ok(n, id)
    return n
  })
}

test('Shaman Epic Quest (shipped data): the Test of Patience is one step per talk, in page order, each after the one before', () => {
  const run = patience(real('Shaman Epic Quest'))
  assert.deepEqual(
    run.map((n) => n.npc),
    ['Ooglyn', 'Srafen the Soaked', 'Dillon the Drowned', 'Srafen the Soaked', 'Dillon the Drowned', 'Froham the Forgotten', 'Abe the Abandoned', 'Abe the Abandoned', 'a greater spirit']
  )
  for (let k = 1; k < run.length; k++) assert.ok(run[k].kids.includes(run[k - 1].key), `${run[k].verb} waits on ${run[k - 1].verb}`)
  // the page has Srafen answer "I am not an illusion." (he asks "are you [an illusion], shaman?"): his talk again
  assert.deepEqual(questNodeSays(run[2]), ['Hail, Dillon the Drowned'])
  assert.deepEqual(questNodeSays(run[3]), ['I am not an illusion.'])
  assert.deepEqual(questNodeSays(run[4]), ["You won't bore me.", 'What were the magical enhancements?', 'What was disastrous?'])
  assert.deepEqual(questNodeSays(run[7]), ['I will give them the arrow.'])
  assert.deepEqual(questNodeSays(run[8]), ['Hail a greater spirit', 'What is the next path?'])
  assert.equal(run[2].afterLead, 'Three minutes after Srafen appears, Dillon the Drowned will appear.')
  assert.equal(run[4].afterLead, '11 minutes after Dillon the Drowned appears, Srafen will speak.')
  assert.equal(run[6].afterLead, '5 minutes later, Abe the Abandoned will appear.')
  assert.equal(run[8].afterLead, '3-4 minutes later a greater spirit will spawn.')
  assert.match(run[4].text ?? '', /^Talk to Dillon the Drowned \(again\)/)
  // the NPCs that leave asking you along: DON'T follow, on their own step
  assert.deepEqual(run[4].pageWarns, ["DON'T follow: 3 minutes after Srafen speaks, he will say this and depart."])
  assert.deepEqual(run[5].pageWarns, ["DON'T follow: 6 minutes after he appears, he will depart and say this."])
  assert.deepEqual(run[7].pageWarns, ["DON'T follow: 3 minutes later, Abe will depart and say.", 'Do NOT follow him.'])
})

test('THE RUN KEEPS ITS STEPS: a talk step of the quest\'s own for a talk of the run takes that talk\'s place, its id kept', () => {
  const steps: QuestStep[] = [
    { id: 'gem', order: 0, kind: 'give', text: 'Give the Opaque Gem to Ooglyn', npc: 'Ooglyn', gives: [{ item: 'Opaque Gem' }] },
    { id: 'abe', order: 1, kind: 'talk', text: 'Talk to Abe the Abandoned', npc: 'Abe the Abandoned', say: 'I will give them the arrow.' },
    { id: 'spirit', order: 2, kind: 'talk', text: 'Hail the greater spirit after the wait', npc: 'a greater spirit' },
    { id: 'next', order: 3, kind: 'give', text: 'Turn gem into a wandering spirit', npc: 'a wandering spirit', gives: [{ item: 'A Small Gem' }] }
  ]
  const lines: QuestSayLine[] = [
    { npc: 'Srafen the Soaked', say: 'Hail, Srafen the Soaked', gave: 'Give her the gem.', go: 'Follow Ooglyn. Go to the location.', wait: ['Four minutes later, Srafen the Soaked will appear.'] },
    { npc: 'Abe the Abandoned', say: 'Hail Abe the Abandoned', wait: ['5 minutes later, Abe the Abandoned will appear.'] },
    { npc: 'Abe the Abandoned', say: 'I will give them the arrow.', wait: ['4 minutes after he appears, Abe will say this:'] },
    { say: 'Hail a greater spirit', wait: ['3-4 minutes later a greater spirit will spawn.'] }
  ]
  const { steps: out, after } = questStepsWithAfterGives(steps, lines)
  assert.deepEqual(out.map((s) => s.id), ['gem', 'gem~after', 'gem~after2', 'abe', 'spirit', 'next'])
  assert.ok(out.every((s, k) => k === 0 || s.order > out[k - 1].order), 'in page order')
  assert.equal(out[3].text, 'Talk to Abe the Abandoned', 'its own text')
  assert.equal(out[4].say, 'Hail a greater spirit', 'a wordless one says the talk\'s last line')
  assert.deepEqual(after.get('gem~after')?.takes?.steps, ['gem', 'gem~after', 'gem~after2', 'abe', 'spirit'])
  assert.equal(after.get('gem~after')?.takes?.minutes, 4 + 5 + 4 + 4)
  assert.equal(after.get('spirit')?.prev, 'abe')
})

test('Shaman Epic Quest (shipped data): the first step says how long the run takes, the owner\'s measured hour over the page\'s 46 minutes', () => {
  const g = real('Shaman Epic Quest')
  const run = patience(g)
  const srafen = run[1]
  assert.deepEqual(srafen.waitRun?.steps, run.map((n) => n.step?.id))
  assert.equal(srafen.waitRun?.minutes, 46, '4 + 3 + 11 + 3 + 3 + 6 + 5 + 4 + 3 + 4')
  assert.equal(srafen.waitRun?.observed, 59)
  const lines = questTakesLines(srafen.waitRun ?? { minutes: 0, steps: [] }, g.byKey.values())
  assert.equal(lines.warn, 'WARNING: This step takes about 1 hour')
  assert.equal(lines.took, undefined, 'no log, no time of your own')
  assert.match(questOverlayWarnLine({ waitShort: lines.short, warns: srafen.pageWarns }), /^⚠ ~1 hour · Stand completely still/)
  // what the owner saw in his log, on its step
  assert.match(run[2].observed?.[0]?.note ?? '', /answer "no"/)
  assert.match(run[6].observed?.[0]?.note ?? '', /about 23 minutes after Froham left/)
  assert.ok(srafen.observed?.some((o) => o.source === 'owner log 2026-12-08 20:13:57-21:12:44'))
})

test('the run\'s own time from the log: the hand-in to the last step', () => {
  const at = (h: number, m: number, s: number): number => new Date(2026, 11, 8, h, m, s).getTime()
  const takes = { minutes: 46, steps: ['a', 'b', 'c'] }
  const nodes = [
    { step: { id: 'a' }, evidence: { ts: at(20, 13, 57) } },
    { step: { id: 'b' }, evidence: { ts: at(20, 27, 34) } },
    { step: { id: 'c' }, evidence: { ts: at(21, 12, 44) } }
  ]
  assert.deepEqual(questTakesLines(takes, nodes), { warn: 'WARNING: This step takes about 1 hour', took: 'Took you 59 min (Dec 8)', short: '~1 hour' })
  assert.equal(questTakesLines(takes, nodes.slice(0, 2)).took, undefined, 'not finished: no time')
  assert.equal(questTakesLines(takes, []).warn, 'WARNING: This step takes about 45 minutes')
})

test('wait sentences: minutes, words, ranges; plain lengths', () => {
  assert.equal(questWaitMinutes('Four minutes later, Srafen the Soaked will appear.'), 4)
  assert.equal(questWaitMinutes('11 minutes after Dillon the Drowned appears, Srafen will speak.'), 11)
  assert.equal(questWaitMinutes('3-4 minutes later a greater spirit will spawn.'), 4)
  assert.equal(questWaitMinutes('Six minutes after he appears, he will depart.'), 6)
  assert.equal(questWaitMinutes('Wait a while.'), undefined)
  assert.equal(questAboutTime(46), 'about 45 minutes')
  assert.equal(questAboutTime(59), 'about 1 hour')
  assert.equal(questAboutTime(95), 'about 1.5 hours')
  assert.equal(questAboutShort(38), '~40 min')
})

test('Warrior, Magician, Wizard Epic and Bard Reports gain no split talk and no timed run', () => {
  for (const page of ['Warrior Epic Quest', 'Magician Epic Quest', 'Wizard Epic Quest', 'Bard Reports']) {
    const nodes = real(page).nodes
    assert.deepEqual(nodes.filter((n) => questIsAfterGiveId(n.step?.id ?? '') || n.waitRun !== undefined).map((n) => n.verb), [], page)
  }
})

const FILE: QuestObservationFile = {
  pageId: 15208,
  page: 'Shaman Epic Quest',
  observations: [{ step: { npc: 'Dillon the Drowned', kind: 'talk' }, note: 'On EQL, answer "no".', source: 'owner log', retireWhen: '/answer\\W+no\\b/i' }]
}

test('an owner observation survives a new wiki revision and retires once the page says it', () => {
  const details = (rev: number): Record<string, { pageId: number; pageRev: number; sayLines: { say: string }[] }> => ({ 'Shaman Epic Quest': { pageId: 15208, pageRev: rev, sayLines: [{ say: 'Hail, Dillon the Drowned' }] } })
  const before = details(100)
  assert.deepEqual(applyQuestObservations([FILE], before, () => 'old page'), { retired: [], unmatched: [] })
  const after = details(101)
  applyQuestObservations([FILE], after, () => 'the page was edited: new text, new revision')
  assert.equal((after['Shaman Epic Quest'] as { observed?: unknown[] }).observed?.length, 1, 'a changed revision keeps it')
  const said = details(102)
  const report = applyQuestObservations([FILE], said, () => 'When Srafen asks, answer "no".')
  assert.equal((said['Shaman Epic Quest'] as { observed?: unknown[] }).observed, undefined, 'the wiki says it: not packed')
  assert.equal(report.retired.length, 1)
  assert.ok(questObservationRetired({ retireWhen: 'completely still' }, 'Stand Completely Still here.'))
  // a step key matching nothing on the page is reported, and kept
  const moved = details(103)
  const r = applyQuestObservations([{ ...FILE, observations: [{ ...FILE.observations[0], step: { npc: 'Nobody Here' } }] }], moved, () => '')
  assert.deepEqual(r.unmatched, ['Shaman Epic Quest: Nobody Here'])
  assert.equal((moved['Shaman Epic Quest'] as { observed?: unknown[] }).observed?.length, 1)
})
