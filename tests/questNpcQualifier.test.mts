// Monk Epic Quest's two NPCs named Kaiaren (owner, 2026-12-17): the mad one in the undead ruins takes the book first and
// hands it back; the sane one spawns at the lake hut (p305, p2470), turns it into the Book of Celestial Fists, then takes
// that book and the Demon Fangs for the epic. The card names each by the page's word ("To: mad Kaiaren"), each hand-in
// states its own spot (an owner-format override written by an agent: scripts/sources/quest-review/15741.json), and the
// walkthrough's "Do NOT hand this book in yet" NOTE sits on the sane hand-in, not the mad one.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import { buildQuestEvidence, questCountKey } from '../src/shared/quests/questEvidence'
import { questFocus, questFocusToWords } from '../src/shared/quests/questFocus'
import { questNpcQualifier } from '../src/shared/quests/questNpcQualifier'
import { questNodeWay } from '../src/shared/quests/questWay'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import type { QuestDetailIndex } from '../src/shared/quests/types'
import type { QuestEntry } from '../src/shared/types'
import { locFault } from '../scripts/sources/questReviewValidate'
import { pageHaystack } from '../scripts/sources/questReviewText'

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const FULL = hydrateQuestPack(REAL)
const CAT = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))
const PAGE = 'Monk Epic Quest'
// The three Kaiaren hand-ins found by what they take and give, not by step id: an id is the review's, and moves when the
// page is read again (2026-12-18: the AI review of the delta replaced the owner-format override of 2026-12-17).
const handIn = (gives: string, receives: string): string => {
  const s = (FULL.details[PAGE]?.steps ?? []).filter((x) => x.kind === 'give' && x.npc === 'Kaiaren' && x.gives?.some((g) => g.item === gives) && x.receives?.includes(receives))
  assert.equal(s.length, 1, `one hand-in of ${gives} for ${receives}`)
  return s[0].id
}
/** the book in, the book back, then a punch: mad Kaiaren in the ruins */
const MAD = handIn('Celestial Fists (book)', 'Celestial Fists (book)')
/** the book in, the Book of Celestial Fists back: sane Kaiaren at the lake hut */
const SANE = handIn('Celestial Fists (book)', 'Book of Celestial Fists')
/** the Book of Celestial Fists and the Demon Fangs for the epic: sane Kaiaren */
const FINAL = handIn('Demon Fangs', 'Celestial Fists')

function graph() {
  const evidence = buildQuestEvidence({ held: {}, turnIns: [], loot: [], standings: {}, itemKey: questCountKey })
  return buildQuestGraph({ quests: [must(CAT, PAGE)], catalog: (p) => CAT.get(p), details: FULL.details, items: FULL.items, npcs: FULL.npcs, inPlan: new Set([PAGE]), progress: { ticks: {}, plan: [PAGE], pins: [] }, evidence, options: { countKey: questCountKey } })
}

test('the page word before a shared NPC name tells the two apart; one word, or none, says nothing', () => {
  assert.equal(questNpcQualifier(FULL.details, PAGE, MAD), 'mad')
  assert.equal(questNpcQualifier(FULL.details, PAGE, SANE), 'sane')
  assert.equal(questNpcQualifier(FULL.details, PAGE, FINAL), 'sane')
  const one: QuestDetailIndex = {
    Q: {
      pageId: 1,
      pageRev: 1,
      steps: [
        { id: 'a', order: 0, kind: 'give', npc: 'Guard Helminth', text: 'Give the seal to Guard Helminth' },
        { id: 'b', order: 1, kind: 'kill', npc: 'Guard Helminth', text: 'Kill Guard Helminth' },
        { id: 'c', order: 2, kind: 'talk', npc: 'Guard Helminth', text: 'Hail the angry Guard Helminth' }
      ]
    } as never
  }
  // "to" and "kill" are no qualifier; "angry" alone has nothing to be told apart from
  assert.equal(questNpcQualifier(one, 'Q', 'c'), undefined)
  assert.equal(questNpcQualifier(one, 'Q', 'a'), undefined)
})

test('Monk Epic: the mad hand-in is at the ruins, the sane ones at the lake hut, and the cards say which Kaiaren', () => {
  const g = graph()
  const ctx = { byKey: g.byKey, details: FULL.details, items: FULL.items, npcs: FULL.npcs }
  const node = (id: string) => must(new Map(g.nodes.flatMap((n) => (n.step?.id === id ? [[id, n]] : []))), id)
  // each hand-in's spot, as the card and the overlay's /way take it: a stated `loc`, else (no `loc` in an AI review) the one
  // the step's own words state, never the one NPC record's lake hut on the mad hand-in (questWay.ts `stepLoc`)
  const way = { details: FULL.details, items: FULL.items, npcs: FULL.npcs, byPage: CAT }
  const at = (id: string) => {
    const w = questNodeWay(node(id), way)
    return w === undefined ? undefined : { from: w.from, y: w.y, x: w.x }
  }
  assert.deepEqual(at(MAD), { from: 'step', y: -1609, x: -2679 })
  assert.deepEqual(at(SANE), { from: 'step', y: 305, x: 2470 })
  assert.deepEqual(at(FINAL), { from: 'step', y: 305, x: 2470 })
  assert.match(questFocusToWords(questFocus(node(MAD), ctx as never)), /^To: mad Kaiaren/)
  assert.match(questFocusToWords(questFocus(node(SANE), ctx as never)), /^To: sane Kaiaren/)
  // the walkthrough's NOTE on the sane hand-in ("Do NOT hand this book in yet") is not on the mad one: a page warning or the
  // step's own note, whichever the reading put it in (2026-12-18: the AI review keeps it as the sane step's note)
  const said = (id: string): string[] => {
    const n = node(id)
    return [...(n.pageWarns ?? []), ...(n.notes ?? []), n.note ?? '', n.warn ?? '']
  }
  assert.ok(!said(MAD).some((w) => /Do NOT hand this book in yet/.test(w)), said(MAD).join(' | '))
  assert.ok(said(SANE).some((w) => /Do NOT hand this book in yet/.test(w)), said(SANE).join(' | '))
  // the final hand-in takes both pieces and warns about mad Kaiaren
  assert.deepEqual((node(FINAL).gives ?? []).map((x) => x.item).sort(), ['Book of Celestial Fists', 'Demon Fangs'])
  assert.match(node(FINAL).warn ?? '', /mad Kaiaren/)
})

test("an owner step's loc stands only on the page's own numbers", () => {
  const hay = pageHaystack('He is located at Loc -1609, -2679. Sane spawns at p305, p2470.')
  assert.equal(locFault({ y: -1609, x: -2679 }, hay), undefined)
  assert.equal(locFault({ y: 305, x: 2470 }, hay), undefined)
  assert.equal(locFault({ y: 30, x: 2470 }, hay), 'its numbers are not on the page')
})

test("a step's own words give its spot only for one of two NPCs of one name; else the NPC record's", () => {
  const steps = (b: string) => [
    { id: 'a', order: 0, kind: 'give' as const, npc: 'Kaiaren', gives: [{ item: 'Book' }], text: 'Give the Book to mad Kaiaren (ruins, Loc -1609, -2679)' },
    { id: 'b', order: 1, kind: 'give' as const, npc: 'Kaiaren', gives: [{ item: 'Book' }], text: `Give the Book to ${b} Kaiaren (lake hut, Loc 305, 2470)` }
  ]
  const at = (b: string, id: string) => {
    const details = { Q: { pageId: 1, pageRev: 1, steps: steps(b) } } as unknown as QuestDetailIndex
    const n = { key: id, kind: 'hand', npc: 'Kaiaren', own: ['Q'], qs: ['Q'], step: { page: 'Q', id } } as never
    const w = questNodeWay(n, { details, items: {}, npcs: { Kaiaren: { zones: ["Trakanon's Teeth"], loc: { y: 305, x: 2470 } } } as never, byPage: new Map() })
    return w === undefined ? undefined : [w.from, w.y, w.x]
  }
  assert.deepEqual(at('sane', 'a'), ['step', -1609, -2679])
  assert.deepEqual(at('sane', 'b'), ['step', 305, 2470])
  // one word only ("mad" and "to"): nothing to tell apart, the record's spot stands
  assert.deepEqual(at('to', 'a'), ['npc', 305, 2470])
})
