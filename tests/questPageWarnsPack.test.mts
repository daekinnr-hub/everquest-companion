// Every WARNING / NOTE / DO NOT sentence the walkthroughs hold lands on some step, and on the step it is about (owner,
// 2026-12-08, Shaman Epic: "again our steps are lacking important information and warnings"; the booklet's NOTE and
// "DO NOT give the scale to the Spirit Sentinel near CoM" sat on "Give Sparkling Gem", Part 7's "DO NOT give the 3
// books" was lost). The rule: src/shared/quests/questPageWarns.ts, WHAT IT NAMES WINS OVER PAGE ORDER and NEVER DROPPED.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import type { QuestGraph } from '../src/shared/quests/questGraphTypes'
import { buildQuestEvidence, questCountKey } from '../src/shared/quests/questEvidence'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { questGiveTo } from '../src/shared/quests/questPageWarns'
import { parseSayLines } from '../scripts/sources/questSay'
import type { QuestEntry } from '../src/shared/types'

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const FULL = hydrateQuestPack(REAL)
const RCAT = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))
function real(page: string): QuestGraph {
  const evidence = buildQuestEvidence({ held: {}, turnIns: [], loot: [], standings: {}, itemKey: questCountKey })
  return buildQuestGraph({ quests: [must(RCAT, page)], catalog: (p) => RCAT.get(p), details: FULL.details, items: FULL.items, npcs: FULL.npcs, inPlan: new Set([page]), progress: { ticks: {}, plan: [page], pins: [] }, evidence, options: { countKey: questCountKey } })
}

test('every warning of the shipped walkthroughs lands on a step (the ones that do not are printed)', () => {
  const lost: string[] = []
  let all = 0
  for (const q of REAL.quests) {
    const lines = FULL.details[q.page]?.sayLines ?? []
    const warns = new Set(lines.flatMap((l) => [...(l.warn ?? []), ...(l.giveWarn ?? [])]))
    if (warns.size === 0) continue
    const placed = new Set(real(q.page).nodes.flatMap((n) => n.pageWarns ?? []))
    for (const w of warns) {
      all++
      if (!placed.has(w)) lost.push(`${q.page}: ${w}`)
    }
  }
  if (lost.length > 0) console.log(`warnings on no step (${String(lost.length)} of ${String(all)}):\n  ${lost.join('\n  ')}`)
  assert.ok(all > 30, `the pack's warnings: ${String(all)}`)
  assert.deepEqual(lost, [])
})

const BOOKLET = /^NOTE: it appears that the spirit can give you the container/
const FACTION = "NOTE: THIS TURN IN REQUIRES TRUE SPIRIT FACTION. IT CANNOT BE MQ'd BY SOMEONE WITHOUT TP FACTION."
const SCALE = 'NOTE: DO NOT give the scale to the Spirit Sentinel near CoM, this is NOT the right npc.'
const BOOKS = 'NOTE: DO NOT give the 3 books to the Spirit Sentinel near CoM, this is NOT the right npc.'

test('Shaman Epic Quest (shipped data): each NOTE on the step it is about, none on "Give Sparkling Gem"', () => {
  const g = real('Shaman Epic Quest')
  const on = (w: string | RegExp): string[] =>
    g.nodes.filter((n) => (n.pageWarns ?? []).some((x) => (typeof w === 'string' ? x === w : w.test(x)))).map((n) => n.key)
  // each step by its NPC and what it hands in, never by step id (the review's override of 2026-12-09 renamed several)
  const hand = (npc: string, item: string): string => {
    const n = g.nodes.find((x) => x.kind === 'hand' && x.npc === npc && (x.gives ?? []).some((i) => i.item === item))
    assert.ok(n, `${item} to ${npc}`)
    return n.key
  }
  const ghiosk = g.nodes.find((x) => x.kind === 'kill' && x.npc === 'Lord Ghiosk')
  const books = g.nodes.find((x) => x.kind === 'hand' && x.npc === 'Spirit Sentinel' && ghiosk !== undefined && x.kids.includes(ghiosk.key))
  assert.ok(books, 'the books to the Spirit Sentinel, after Lord Ghiosk')
  assert.deepEqual(on(BOOKLET), [hand('Spirit Sentinel', 'booklet')], 'the booklet hand-in')
  assert.deepEqual(on(FACTION), [hand('High Scale Kirn', 'Icon of the High Scale')], 'the turn-in it follows: the Icon to High Scale Kirn')
  assert.deepEqual(on(SCALE), [hand('Spirit Sentinel', 'Iksar Scale')], 'the Iksar Scale hand-in')
  assert.deepEqual(on(BOOKS), [books.key], 'the books to the Spirit Sentinel, after Lord Ghiosk')
  assert.deepEqual(on(/^If by this point you DON'T have max ally/), [hand('Neh`Ashiir', 'Engraved Ring')], 'the ring to Neh`Ashiir, the paragraph it sits in')
  const gem = g.nodes.find((n) => n.key === hand('Spirit Sentinel', 'Sparkling Gem'))
  assert.equal(gem?.pageWarns, undefined)
})

test('"give the X to NPC" is read from a warning or the paragraph placing it', () => {
  assert.deepEqual(questGiveTo(SCALE), { obj: 'scale', npc: 'Spirit Sentinel near CoM' })
  assert.deepEqual(questGiveTo(BOOKS), { obj: 'books', npc: 'Spirit Sentinel near CoM' })
  assert.deepEqual(questGiveTo("Return to the City of Mist and give the ring to Neh'Ashiir."), { obj: 'ring', npc: "Neh'Ashiir" })
  assert.equal(questGiveTo('DO NOT say the following line until you have received the gem.'), undefined)
})

test('the parser keeps every warning between two say lines: each hand-in after a heading keeps its own', () => {
  const page = [
    "You say, 'Hail, Vex'",
    '=== Part 1 ===',
    "'''NOTE: DO NOT give the books to the wrong Vex.'''",
    'Give the books to Vex.',
    '=== Part 2 ===',
    "'''NOTE: DO NOT give the ring to the wrong Vex.'''",
    'Give the ring to Vex.',
    "You say, 'I am done.'"
  ].join('\n')
  const lines = parseSayLines(page, ['Vex']).sayLines
  const done = lines.find((l) => l.say === 'I am done.')
  assert.deepEqual(done?.giveWarn, ['NOTE: DO NOT give the books to the wrong Vex.', 'NOTE: DO NOT give the ring to the wrong Vex.'])
  assert.deepEqual(done?.near, ['Give the books to Vex.', 'Give the ring to Vex.'])
})
