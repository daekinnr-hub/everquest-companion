// A talk ticks itself from what the NPC said back (owner, 2026-12-06, asked whether quest talk steps should tick from
// the NPC's reply line: "Yes"; Malkil's report: Broom of Trilon's `Vira says, 'I will construct a replica of the broom
// of Trilon for you'`, Shovel of Ponz's real line `... 'I will create a replica of the shovel of Ponz for you'`).
// shared/quests/questTalk.ts (the rule), questState.ts `nodeVerdict` (the talk verdict after the kill's),
// questNodeLog.ts (the panel line), questSubQuest.ts `startedSubQuests` (a talk that starts sub-quests), the engine's
// `npcTalk` rows (shared/npcTalk.ts). Synthetic rows only: no player's raw lines are committed.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import type { HailRow } from '../src/shared/hails'
import type { NpcTalkRow } from '../src/shared/npcTalk'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import type { QuestGraph, QuestGraphNode } from '../src/shared/quests/questGraphTypes'
import { buildQuestEvidence, questCountKey } from '../src/shared/quests/questEvidence'
import { questNodeLog } from '../src/shared/quests/questNodeLog'
import { hydrateQuestPack, type QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { questHailNpcs, questReplyMatches, questSaidMatches, questSayLinesHeard, questTalkHeard, talkVerdict, zonesAgree } from '../src/shared/quests/questTalk'
import type { QuestEvidence, QuestItemIndex, QuestSayLine } from '../src/shared/quests/types'
import type { QuestEntry } from '../src/shared/types'
import { detailWith, entry, step } from './questsGraphFixtures.mts'

const row = (npc: string, said: string, text: string, ts: number): NpcTalkRow => ({ key: npc.toLowerCase(), npc, said, text, ts })
const ev = (talks: NpcTalkRow[] = []): QuestEvidence => ({ ...buildQuestEvidence({ held: {}, turnIns: [], loot: [], standings: {}, itemKey: questCountKey }), talks })

const BROOM_REPLY = 'I will construct a replica of the broom of Trilon for you, but I will need the following components to make it: a star ruby; a feather from a griffon, a broom from a magician in Najena and the toes of a cyclops.'
const SHOVEL_REPLY = 'I will create a replica of the shovel of Ponz for you, but I will need the following components to make it: a ruby, the eyes of a gargoyle, a shovel from a magician in Najena and the toes of a hill giant.'

// ---- the matching rule ------------------------------------------------------------------------------------------

test('a page quote matches the NPC line holding it or starting like it: the player\'s name for "Soandso", a typo; never another line', () => {
  assert.ok(questReplyMatches('I will construct a replica of the broom of Trilon for you, but I will need the following components to make it: a star ruby; a feather from…', BROOM_REPLY))
  assert.ok(questReplyMatches('I will create a replica of the shovel of Ponz for you, but I will need the following components to make it: a ruby, the eyes of a gargoyle,…', SHOVEL_REPLY))
  assert.ok(!questReplyMatches('I will construct a replica of the shovel of Ponz for you, but I will need the following components to make it: a ruby, the eyes of a gargoyle,…', BROOM_REPLY), 'the broom line is not the shovel quote')
  assert.ok(questReplyMatches('Oh thank you Soandso. You are a walking blessing for our family.', 'Oh thank you Tarnok. You are a walking blessing for our family. Now go! He should be locked away still.'))
  assert.ok(questReplyMatches('I hold the secrets to the construction of four tools which assist magicians with the summoning of elementals.', 'I hold the secets to the construction of four tools which assist magicians with the summoning of elementals.  I know about the [broom of Trilon].'))
  assert.ok(questReplyMatches('Ah. greetings.', 'Ah, greetings, I hope you are a student of the way of fear.'), 'a short quote opens the line')
  assert.ok(!questReplyMatches('Ah. greetings.', 'Begone from this place! Infidels like you have no place among the faithful.'))
  assert.ok(!questReplyMatches('I can trust you with the soil of Underfoot, but first you must obtain four portions…', 'The Clerics of Underfoot have yet to see your faith directed towards our wills.  Perhaps you should assist us.'), 'a refusal is not the quote')
  assert.ok(!questReplyMatches('You go, bring us gnome toy. You not come back or we eat you and then you die like the others', 'Nasty heretics use nasty spells to make bones walk! They merrrely [abandon] them anyway. You go, you bring us them back, or we eat you and you die.'), 'common words out of order are no match')
  assert.ok(!questReplyMatches('Welcome.', 'Welcome.'), 'one word says too little: the keyword decides')
})

test('the player\'s say holds one of the keywords, the question words aside; a hail is one keyword', () => {
  assert.ok(questSaidMatches('What gnoll bounty?', 'gnoll bounty'))
  assert.ok(questSaidMatches('I am interested in the broom.', 'I am interested in the broom'))
  assert.ok(!questSaidMatches('I am interested in the broom.', 'broom'), 'only part of the keyword')
  assert.ok(!questSaidMatches('What coin pouch?', 'coin'), 'another keyword of the same NPC')
  assert.ok(questSaidMatches("not, haven't seen, feed, help", "haven't seen"), 'one of a list')
  assert.ok(questSaidMatches('Hail, Vira', 'Hail, Vira'))
  assert.ok(!questSaidMatches('Hail, Bronto Thudfoot', 'Hail, Lenka Stoutheart'), 'a hail names its NPC')
  assert.ok(questSaidMatches('who', 'who are you really'), 'a say of question words only keeps them')
})

test('the heard rule: the NPC, the quote decides when the page has one, else the keyword; after the Start over', () => {
  const rows = [
    row('Priestess Ghalea', 'What soil of Underfoot', 'The Clerics of Underfoot have yet to see your faith directed towards our wills.', 1_000),
    row('Merchant Tyslin', 'Ozval sent me', 'You tell that Dark Elf that now he owes ME. Now get out of my shop!', 2_000),
    row('Vira', 'I am interested in the broom', BROOM_REPLY, 3_000),
    row('Vira', 'I am interested in the broom', 'The broom of Trilon was held by the infamous Mistress of Air of the same name.', 4_000)
  ]
  const quote = 'I can trust you with the soil of Underfoot, but first you must obtain four portions…'
  assert.equal(questTalkHeard({ npc: 'Priestess Ghalea', say: 'What soil of Underfoot', reply: quote }, rows), undefined, 'the keyword answered by a refusal')
  assert.equal(questTalkHeard({ npc: 'Priestess Ghalea', say: 'What soil of Underfoot' }, rows)?.ts, 1_000, 'no quote: the keyword answered')
  assert.equal(questTalkHeard({ npc: 'Merchant Tyslin (North Felwithe)', say: 'Ozval sent me' }, rows)?.ts, 2_000, "the page's (...) is no part of the name")
  assert.equal(questTalkHeard({ npc: 'Vira', say: 'I am interested in the broom.', reply: BROOM_REPLY.slice(0, 120) + '…' }, rows)?.ts, 3_000)
  assert.equal(questTalkHeard({ npc: 'Vira', say: 'I am interested in the broom.', reply: BROOM_REPLY.slice(0, 120) + '…' }, rows, 3_000), undefined, 'before the Start over')
  assert.equal(questTalkHeard({ npc: 'Vera', say: 'I am interested in the broom.' }, rows), undefined, 'another NPC')
  assert.equal(questTalkHeard({ npc: 'Vira', about: ['Broom of Trilon'] }, rows)?.ts, 4_000, 'no words: the NPC named what it gives')
  assert.equal(questTalkHeard({ npc: 'Vira', about: ['Broom of Trilon'] }, [row('Vira', 'x', 'I know about the [broom of Trilon] and the [shovel of Ponz].', 1)]), undefined, 'a [keyword] gives nothing')
})

test('a Start card\'s say lines: each ticks from its own quote, Vira\'s "construct" and "create" alike', () => {
  const lines: QuestSayLine[] = [
    { npc: 'Vira', say: 'Hail, Vira', reply: 'I am Vira, elementalist of Solusek Ro. I guard the secrets of the tools of [elemental summoning].' },
    { npc: 'Vira', say: 'I am interested in the broom.', reply: 'I will construct a replica of the broom of Trilon for you, but I will need the following components to make it: a star ruby; a feather from…' },
    { npc: 'Vira', say: 'I am interested in the shovel.', reply: 'I will create a replica of the shovel of Ponz for you, but I will need the following components to make it: a ruby, the eyes of a gargoyle,…' },
    { say: 'No NPC named' }
  ]
  const rows = [
    row('Vira', 'Hail, Vira', 'I am Vira, elementalist of Solusek Ro.  I guard the secrets of the tools of [elemental summoning].  If you are a magician, you might be interested.', 1_000),
    row('Vira', 'I am interested in the broom', BROOM_REPLY, 2_000),
    row('Vira', 'I am interested in the shovel', SHOVEL_REPLY, 3_000)
  ]
  assert.deepEqual(questSayLinesHeard(lines, rows).map((h) => h?.ts), [1_000, 2_000, 3_000, undefined])
  assert.deepEqual(questSayLinesHeard(lines, [rows[2] as NpcTalkRow]).map((h) => h?.ts), [undefined, undefined, 3_000, undefined], 'the shovel line, 22 of 27 words like the broom quote, is not the broom')
  assert.deepEqual(questSayLinesHeard(lines, rows, 2_500).map((h) => h?.ts), [undefined, undefined, 3_000, undefined], 'after the Start over')
  assert.deepEqual(questSayLinesHeard(lines, undefined), [undefined, undefined, undefined, undefined], 'no rows yet')
})

// ---- a graph: a talk step, and a talk that starts a sub-quest --------------------------------------------------

const MAIN = 'Staff Quest'
const SUB = 'Spade Quest'
const VERA_REPLY = 'I will create a replica of the spade of Ponz for you, but bring me a ruby and a spade.'
const mainSteps = [
  step({ id: 'ask', part: 'Start', kind: 'talk', npc: 'Akk', say: 'What staff?', text: 'Ask Akk about the staff' }),
  step({ id: 'talk', part: 'Earth', kind: 'talk', npc: 'Vera', text: 'Get the Spade of Ponz quest from Vera' }),
  step({ id: 'qfor', part: 'Earth', kind: 'other', text: 'Quest for Spade of Ponz.' }),
  step({ id: 'final', part: 'Earth', kind: 'give', npc: 'Tib', text: 'Bring these to Tib', gives: [{ item: 'Spade of Ponz' }], receives: ['Earth Staff'] })
]
const subSteps = [step({ id: 'vera', kind: 'give', npc: 'Vera', text: 'Give Ruby, A Spade to Vera', gives: [{ item: 'Ruby' }, { item: 'A Spade' }], receives: ['Spade of Ponz'] })]
const mainLines: QuestSayLine[] = [{ npc: 'Akk', say: 'What staff?', reply: 'The staff of the earth is mine to give, if you bring me what I ask.' }]
const subLines: QuestSayLine[] = [
  { npc: 'Vera', say: 'Hail, Vera', reply: 'I am Vera, keeper of the tools of [earth summoning].' },
  { npc: 'Vera', say: 'I am interested in the spade.', reply: 'I will create a replica of the spade of Ponz for you, but bring me…' }
]
const qMain = entry(MAIN, { giver: 'Tib', rewards: [{ name: 'Earth Staff' }] })
const qSub = entry(SUB, { giver: 'Vera', rewards: [{ name: 'Spade of Ponz' }], requiredItems: ['Ruby', 'A Spade'] })
const ITEMS: QuestItemIndex = { 'Spade of Ponz': { sources: [{ kind: 'questReward', from: SUB }], flags: ['No Drop'] } }
const CAT: Record<string, QuestEntry> = { [MAIN]: qMain, [SUB]: qSub }

function graph(e: QuestEvidence, o: { since?: Record<string, number>; ticks?: Record<string, boolean> } = {}): QuestGraph {
  return buildQuestGraph({
    quests: [qMain],
    catalog: (p) => CAT[p],
    details: { [MAIN]: detailWith(mainSteps, { sayLines: mainLines }), [SUB]: detailWith(subSteps, { sayLines: subLines }) },
    items: ITEMS,
    npcs: {},
    evidence: e,
    progress: { ticks: o.ticks ?? {}, plan: [], pins: [], since: o.since ?? {} },
    options: { countKey: questCountKey }
  })
}
const node = (g: QuestGraph, npc: string): QuestGraphNode => {
  const n = g.nodes.find((x) => x.kind === 'talk' && x.npc === npc)
  assert.ok(n, `the talk to ${npc}`)
  return n
}

test('a talk step ticks from its quoted reply, says who answered and when; a refusal or nothing leaves it open', () => {
  const ask = node(graph(ev([row('Akk', 'staff', 'The staff of the earth is mine to give, if you bring me what I ask.  Go now.', 5_000)])), 'Akk')
  assert.equal(ask.state, 'done')
  assert.equal(ask.why, 'talk')
  assert.deepEqual(ask.evidence, { ts: 5_000, npc: 'Akk', reply: 'The staff of the earth is mine to give, if you bring me what I ask.  Go now.' })
  const line = questNodeLog(ask, undefined)
  assert.equal(line.tone, 'ok')
  assert.match(line.text, /^Talked: Akk said "The staff of the earth is mine to give, if you bring me what I ask\. {2}Go now\." \(seen in your log\)$/)
  assert.equal(line.ts, 5_000)
  assert.equal(node(graph(ev([row('Akk', 'What staff?', 'Begone, I do not deal with your kind.', 5_000)])), 'Akk').state, 'todo', 'the keyword answered by a refusal')
  const open = node(graph(ev()), 'Akk')
  assert.equal(open.state, 'todo')
  assert.equal(questNodeLog(open, undefined).text, 'Ticks itself when Akk answers you in game (seen in your log); or tick it yourself')
})

test('a talk that starts a sub-quest is optional, names it, and ticks when the sub-quest\'s own start talk is heard', () => {
  const vera = node(graph(ev()), 'Vera')
  assert.equal(vera.optional, true)
  assert.deepEqual(vera.starts, [SUB])
  assert.equal(vera.state, 'todo')
  const hail = node(graph(ev([row('Vera', 'Hail, Vera', 'I am Vera, keeper of the tools of [earth summoning].', 1_000)])), 'Vera')
  assert.equal(hail.state, 'todo', 'a hail is not the quest given')
  const given = node(graph(ev([row('Vera', 'I am interested in the spade', VERA_REPLY, 2_000)])), 'Vera')
  assert.equal(given.state, 'done')
  assert.equal(given.evidence?.ts, 2_000)
})

test('the Start over sets older answers aside; the player\'s own untick wins', () => {
  const rows = [row('Akk', 'What staff', 'The staff of the earth is mine to give, if you bring me what I ask.', 5_000)]
  assert.equal(node(graph(ev(rows), { since: { [MAIN]: 6_000 } }), 'Akk').state, 'todo')
  const key = node(graph(ev(rows)), 'Akk').key
  assert.equal(node(graph(ev(rows), { ticks: { [`${MAIN}|${key}`]: false } }), 'Akk').state, 'todo')
})

test('talkVerdict alone: no rows, no NPC, or a non-talk node says nothing', () => {
  const n = { kind: 'talk', npc: 'Akk', say: 'What staff?', step: { page: MAIN, id: 'ask' } } as const
  const lines = (p: string): readonly QuestSayLine[] | undefined => (p === MAIN ? mainLines : undefined)
  assert.equal(talkVerdict(n, { talks: undefined, linesOf: lines, after: 0 }), undefined)
  assert.equal(talkVerdict({ ...n, kind: 'kill' }, { talks: [row('Akk', 'staff', mainLines[0]?.reply ?? '', 1)], linesOf: lines, after: 0 }), undefined)
  assert.equal(talkVerdict({ kind: 'talk', step: n.step }, { talks: [row('Akk', 'staff', 'x', 1)], linesOf: lines, after: 0 }), undefined)
})

// ---- the shipped data: Magician Epic Quest's Talk to Vira (Malkil's report) ------------------------------------

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const FULL = hydrateQuestPack(REAL)
const RCAT = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))
function real(page: string, e: QuestEvidence): QuestGraph {
  return buildQuestGraph({ quests: [must(RCAT, page)], catalog: (p) => RCAT.get(p), details: FULL.details, items: FULL.items, npcs: FULL.npcs, inPlan: new Set([page]), progress: { ticks: {}, plan: [page], pins: [] }, evidence: e, options: { countKey: questCountKey } })
}

test('Magician Epic Quest: Talk to Vira ticks from her "construct" (broom) and "create" (shovel) answers, not from one alone', () => {
  const broom = row('Vira', 'I am interested in the broom', BROOM_REPLY, 10_000)
  const shovel = row('Vira', 'I am interested in the shovel', SHOVEL_REPLY, 20_000)
  const vira = (rows: NpcTalkRow[]): QuestGraphNode => {
    const n = real('Magician Epic Quest', ev(rows)).nodes.find((x) => x.kind === 'talk' && x.npc === 'Vira')
    assert.ok(n, 'Talk to Vira')
    return n
  }
  assert.deepEqual(vira([]).starts?.slice().sort(), ['Broom Of Trilon Quest', 'Shovel Of Ponz Quest'])
  assert.equal(vira([broom]).state, 'todo', 'the broom alone')
  const both = vira([broom, shovel])
  assert.equal(both.state, 'done')
  assert.equal(both.evidence?.ts, 20_000, 'the newest answer')
  const menu = row('Vira', 'elemental summoning', 'I hold the secets to the construction of four tools which assist magicians with the summoning of elementals.  I know about the [broom of Trilon], the [shovel of Ponz], the [torch of Alna] and the [stein of Ulissa].', 5_000)
  assert.equal(vira([menu]).state, 'todo', 'the menu names both only as [keywords]')
})

test('the sub-quest pages\' Start cards: Vira\'s quoted replies tick from the game\'s lines (its "secets" typo too)', () => {
  const rows = [
    row('Vira', 'Hail, Vira', 'I am Vira, elementalist of Solusek Ro.  I guard the secrets of the tools of [elemental summoning].  If you are a magician, you might be interested.', 1_000),
    row('Vira', 'elemental summoning', 'I hold the secets to the construction of four tools which assist magicians with the summoning of elementals.  I know about the [broom of Trilon], the [shovel of Ponz], the [torch of Alna] and the [stein of Ulissa].', 2_000),
    row('Vira', 'broom of Trilon', 'The broom of Trilon was held by the infamous Mistress of Air of the same name.  Are you [interested] in the [broom]?', 3_000),
    row('Vira', 'I am interested in the broom', BROOM_REPLY, 4_000)
  ]
  const lines = FULL.details['Broom Of Trilon Quest']?.sayLines
  assert.ok(lines !== undefined && lines.length === 4)
  assert.deepEqual(questSayLinesHeard(lines, rows).map((h) => h?.ts), [1_000, 2_000, 3_000, 4_000])
  const shovel = questSayLinesHeard(FULL.details['Shovel Of Ponz Quest']?.sayLines, [...rows, row('Vira', 'I am interested in the shovel', SHOVEL_REPLY, 5_000)])
  assert.equal(shovel.at(-1)?.ts, 5_000, '"create", as the shovel page quotes it')
})

// ---- a hail step (owner 2026-12-08, "MORE CONFUSION": Warrior Epic Quest's "Hail Kargek Redblade and Wenden Blackhammer
// in East Freeport" said "Not tracked from the log" though the log has both hails). The owner's own lines:
//   [Tue Dec 08 15:53:19 2026] You say, 'Hail, Kargek Redblade'
//   [Tue Dec 08 15:53:19 2026] Kargek Redblade looks up from his forge and says, 'Hello there. Can I help you?' ...
//   [Tue Dec 08 15:54:48 2026] You say, 'Hail, Wenden Blackhammer'
//   [Tue Dec 08 15:54:48 2026] Wenden Blackhammer says, 'What do you need?  Be specific, I'm busy right now!'
// The engine's `hails` files both hails; its `npcTalk` files only Wenden's answer (Kargek's is an emote, no "says, '").

const KARGEK_TS = Date.parse('2026-12-08T15:53:19')
const WENDEN_TS = Date.parse('2026-12-08T15:54:48')
const hail = (name: string, ts: number, zone = 'East Freeport'): HailRow => ({ key: name.toLowerCase(), name, ts, zone })
const WENDEN_ANSWER = row('Wenden Blackhammer', 'Hail, Wenden Blackhammer', "What do you need?  Be specific, I'm busy right now!", WENDEN_TS)
const evH = (hails: HailRow[], talks: NpcTalkRow[] = []): QuestEvidence => ({ ...ev(talks), hails })
const HAIL_TEXT = 'Hail Kargek Redblade and Wenden Blackhammer in East Freeport'
function warriorHail(e: QuestEvidence): QuestGraphNode {
  const n = real('Warrior Epic Quest', e).nodes.find((x) => x.kind === 'talk' && x.text === HAIL_TEXT)
  assert.ok(n, 'the Warrior Epic hail step')
  return n
}

test('a hail line names its NPCs: the step\'s own first, then the quest\'s others before its place; not one that wants words', () => {
  const names = ['Kargek Redblade', 'Wenden Blackhammer', 'Tenal Redblade', 'Mentrax Mountainbone']
  assert.deepEqual(questHailNpcs(HAIL_TEXT, 'Kargek Redblade', names), ['Kargek Redblade', 'Wenden Blackhammer'])
  assert.deepEqual(questHailNpcs('Hail Stofo Olan in Erudin (Must be level 50)', 'Stofo Olan', []), ['Stofo Olan'])
  assert.deepEqual(questHailNpcs('Talk to Capt Linarius, who sends you to Camlend Serbold', 'Capt Linarius', ['Camlend Serbold']), ['Capt Linarius'], 'the "who" clause names no one to hail')
  assert.deepEqual(questHailNpcs('Talk to an iksar knight in Warsliks Wood', 'an iksar knight', []), ['an iksar knight'])
  assert.deepEqual(questHailNpcs('Hail the Lich of Miragul', 'Lich of Miragul', ['Miragul']), ['Lich of Miragul'], 'a longer name keeps its words')
  assert.equal(questHailNpcs('Hail Umvera Dekash and agree to gather information', 'Umvera Dekash', []), undefined, 'words the page does not give')
  assert.equal(questHailNpcs('Talk to Brother Estle about the blessed oil', 'Brother Estle', []), undefined)
  assert.equal(questHailNpcs('Ask Clurg about the imposter drink', 'Clurg', []), undefined, 'no hail line')
  assert.equal(questHailNpcs('Return to Dzan Amo for the reward', 'Dzan Amo', []), undefined)
})

test('zones agree: unknown, one zone, or one name inside the other ("Freeport" holds "East Freeport")', () => {
  assert.ok(zonesAgree('Freeport', 'East Freeport'))
  assert.ok(zonesAgree(undefined, 'East Freeport'))
  assert.ok(zonesAgree('East Freeport', undefined))
  assert.ok(!zonesAgree('Erudin', 'East Freeport'))
})

test('Warrior Epic Quest: "Hail Kargek Redblade and Wenden Blackhammer" ticks from the owner\'s two hails', () => {
  const open = warriorHail(ev())
  assert.deepEqual(open.hails, ['Kargek Redblade', 'Wenden Blackhammer'])
  assert.equal(open.state, 'todo')
  assert.equal(questNodeLog(open, undefined).text, 'Ticks itself when you hail Kargek Redblade and Wenden Blackhammer in game (seen in your log); or tick it yourself')

  const both = warriorHail(evH([hail('Kargek Redblade', KARGEK_TS), hail('Wenden Blackhammer', WENDEN_TS)], [WENDEN_ANSWER]))
  assert.equal(both.state, 'done')
  assert.equal(both.why, 'talk')
  assert.equal(both.evidence?.ts, WENDEN_TS, 'the newest hail')
  const line = questNodeLog(both, undefined)
  assert.equal(line.tone, 'ok')
  assert.equal(line.text, 'Hailed Kargek Redblade and Wenden Blackhammer (seen in your log)')
  assert.equal(line.ts, WENDEN_TS)
})

test('Warrior Epic Quest: one NPC hailed is "1 of 2 hailed", still todo', () => {
  const one = warriorHail(evH([hail('Kargek Redblade', KARGEK_TS)]))
  assert.equal(one.state, 'todo')
  assert.deepEqual(one.evidence?.talked, ['Kargek Redblade'])
  const line = questNodeLog(one, undefined)
  assert.equal(line.tone, 'dim')
  assert.equal(line.text, '1 of 2 hailed: Kargek Redblade (seen in your log); still to hail Wenden Blackhammer, or tick it yourself')
  const wenden = warriorHail(ev([WENDEN_ANSWER]))
  assert.deepEqual(wenden.evidence?.talked, ['Wenden Blackhammer'], "the NPC's answer counts without the hails rows")
  assert.equal(wenden.state, 'todo')
})

test('a hail step: another zone, the Start over or the player\'s untick leave it open', () => {
  const rows = [hail('Kargek Redblade', KARGEK_TS), hail('Wenden Blackhammer', WENDEN_TS)]
  assert.equal(warriorHail(evH(rows.map((r) => ({ ...r, zone: 'Erudin' })))).state, 'todo', 'hailed in another zone')
  const g = (o: { since?: Record<string, number>; ticks?: Record<string, boolean> }): QuestGraph =>
    buildQuestGraph({
      quests: [must(RCAT, 'Warrior Epic Quest')],
      catalog: (p) => RCAT.get(p),
      details: FULL.details,
      items: FULL.items,
      npcs: FULL.npcs,
      inPlan: new Set(['Warrior Epic Quest']),
      progress: { ticks: o.ticks ?? {}, plan: ['Warrior Epic Quest'], pins: [], since: o.since ?? {} },
      evidence: evH(rows),
      options: { countKey: questCountKey }
    })
  const pick = (x: QuestGraph): QuestGraphNode | undefined => x.nodes.find((n) => n.text === HAIL_TEXT)
  assert.equal(pick(g({ since: { 'Warrior Epic Quest': WENDEN_TS + 1 } }))?.state, 'todo', 'before the Start over')
  const key = pick(g({}))?.key ?? ''
  assert.equal(pick(g({ ticks: { [`Warrior Epic Quest|${key}`]: false } }))?.state, 'todo', 'unticked')
})

test('a say of "Hail, X" counts the hail itself when the NPC answers in an emote', () => {
  assert.equal(questTalkHeard({ npc: 'Kargek Redblade', say: 'Hail, Kargek Redblade', reply: 'Hello there. Can I help you?' }, [], 0, [hail('Kargek Redblade', KARGEK_TS)])?.ts, KARGEK_TS)
  assert.equal(questTalkHeard({ npc: 'Kargek Redblade', say: 'Tell me about that scabbard.' }, [], 0, [hail('Kargek Redblade', KARGEK_TS)]), undefined, 'a hail is no keyword')
  const card = questSayLinesHeard([{ npc: 'Wenden Blackhammer', say: 'Hail, Wenden Blackhammer', reply: "What do you need? Be specific, I'm busy right now!" }], [WENDEN_ANSWER], 0, [hail('Wenden Blackhammer', WENDEN_TS)])
  assert.equal(card[0]?.text, WENDEN_ANSWER.text, 'the answer, when there is one')
})
