// A talk step shows the walkthrough's "You say" lines to its NPC (owner, 2026-12-08, playing the Shaman Epic: "why
// doesn't our quest step say these? fix it if we can"). The page's talk with a lesser spirit is five lines in order
// and a wrong answer ends it; the step's own line ("Begin quest by talking to a lesser spirit ...") gives no words.
// shared/quests/questSayChain.ts (the rule), questStepTree.ts (the node's `sayChain`), questSay.ts `questNodeSays`,
// questOverlay.ts (the overlay row's say lines), questOverlayView.ts `questOverlaySayLine` (their visible text),
// questNext.ts (the Next tile's copies).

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
import { questNodeSays, questSayCopiesOf, questSayPhrases } from '../src/shared/quests/questSay'
import { questAfterGiveId, questAfterGives, questGoLead, questLeadLoc, questSayChains, questStepsWithAfterGives } from '../src/shared/quests/questSayChain'
import { QUEST_WARN_LURE, questWarnLines } from '../src/shared/quests/questPageWarns'
import { questBeforeStepWords, questFocusBefore } from '../src/shared/quests/questFocus'
import { questOverlayAfterLine, questOverlaySayLine, questOverlayWarnLine } from '../src/shared/quests/questOverlayView'
import type { QuestSayLine, QuestStep } from '../src/shared/quests/types'
import { parseSayLines, warningsOf } from '../scripts/sources/questSay'
import type { QuestEntry } from '../src/shared/types'

/** The Shaman Epic page's talk with a lesser spirit, as the parser reads it (page 15208, lines 113-131). */
const SPIRIT: QuestSayLine[] = [
  { npc: 'a lesser spirit', say: 'Hail, a lesser spirit', reply: "Did you take this person's life, shaman?" },
  { npc: 'a lesser spirit', say: 'Yes', reply: "Why have you taken this person's life? Did he threaten your life?" },
  { npc: 'a lesser spirit', say: 'He threatened my life', reply: 'I see.' },
  { npc: 'a lesser spirit', say: 'Who are you?', reply: 'What, or who, I am ...' },
  { npc: 'a lesser spirit', say: 'I wish to know more', reply: 'That is good. Take this gem.' },
  { npc: 'Bondl Felligan', say: 'Hail, Bondl Felligan' },
  { say: 'Hail a greater spirit', reply: 'Greetings, shaman.' },
  { say: 'I follow justice.' }
]
const OWNER_LINES = ['Hail, a lesser spirit', 'Yes', 'He threatened my life', 'Who are you?', 'I wish to know more']

test('a wordless talk step takes the page\'s say lines to its NPC, in order; untagged lines follow the NPC their "Hail" greets', () => {
  const chains = questSayChains(
    [
      { id: 'gem', npc: 'a lesser spirit' },
      { id: 'opaque', npc: 'A Greater Spirit' }
    ],
    [],
    SPIRIT
  )
  assert.deepEqual(chains.get('gem'), OWNER_LINES)
  assert.deepEqual(chains.get('opaque'), ['Hail a greater spirit', 'I follow justice.'])
})

test("a talk holding another step's words is that step's; several steps to one NPC need as many talks, else none", () => {
  const kargek: QuestSayLine[] = [
    { npc: 'Kargek Redblade', say: 'Hail, Kargak Redblade' },
    { npc: 'Kargek Redblade', say: 'Tell me about that scabbard.' },
    { npc: 'Kargek Redblade', say: 'What favor?' }
  ]
  assert.equal(questSayChains([{ id: 'a', npc: 'Kargek Redblade' }], [{ npc: 'Kargek Redblade', say: 'what favor' }], kargek).size, 0)
  const two: QuestSayLine[] = [
    { npc: 'Vex', say: 'Hail, Vex' },
    { npc: 'Vex', say: 'What task?' },
    { npc: 'Vex', say: 'Hail, Vex' },
    { npc: 'Vex', say: 'I am done.' }
  ]
  const both = questSayChains([{ id: 'a', npc: 'Vex' }, { id: 'b', npc: 'Vex' }], [], two)
  assert.deepEqual(both.get('a'), ['Hail, Vex', 'What task?'])
  assert.deepEqual(both.get('b'), ['Hail, Vex', 'I am done.'])
  assert.equal(questSayChains([{ id: 'a', npc: 'Vex' }, { id: 'b', npc: 'Vex' }, { id: 'c', npc: 'Vex' }], [], two).size, 0, 'three steps, two talks: no guess')
})

test('the step\'s own words win; the chain copies as /say each, in order', () => {
  assert.deepEqual(questNodeSays({ say: 'what favor', sayChain: ['Hail'] }), ['what favor'])
  assert.deepEqual(questNodeSays({ sayChain: OWNER_LINES }), OWNER_LINES)
  assert.deepEqual(
    questSayCopiesOf(OWNER_LINES, 'a lesser spirit').map((c) => c.command),
    OWNER_LINES.map((l) => `/say ${l}`)
  )
})

test('the overlay shows the say lines as text unless the row\'s words already show them', () => {
  assert.equal(questOverlaySayLine({ verb: 'Talk to a lesser spirit', says: OWNER_LINES }), 'say: "Hail, a lesser spirit" › "Yes" › "He threatened my life" › "Who are you?" › "I wish to know more"')
  assert.equal(questOverlaySayLine({ verb: 'Talk to Brother Balatin (say "I follow the brotherhood of the Lost Circle.")', says: ['I follow the brotherhood of the Lost Circle.'] }), '')
  assert.equal(questOverlaySayLine({ verb: 'Talk to X' }), '')
})

// ---- the shipped data -------------------------------------------------------------------------------------------

const REAL: QuestPackFiles = { details: questDetailsJson as never, items: questItemsJson as never, npcs: questNpcsJson as never, quests: questsJson.quests }
const FULL = hydrateQuestPack(REAL)
const RCAT = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))
function real(page: string): QuestGraph {
  const evidence = buildQuestEvidence({ held: {}, turnIns: [], loot: [], standings: {}, itemKey: questCountKey })
  return buildQuestGraph({ quests: [must(RCAT, page)], catalog: (p) => RCAT.get(p), details: FULL.details, items: FULL.items, npcs: FULL.npcs, inPlan: new Set([page]), progress: { ticks: {}, plan: [page], pins: [] }, evidence, options: { countKey: questCountKey } })
}

test("Shaman Epic Quest: the Tiny Gem step shows the owner's five lines to a lesser spirit, in order", () => {
  const n = real('Shaman Epic Quest').nodes.find((x) => x.kind === 'talk' && x.npc === 'a lesser spirit')
  assert.ok(n, 'the lesser spirit step')
  // since 2026-12-09 the page's checklist line names the five lines itself and the review's reader gives them as the step's
  // own words, a `; ` list: one say line each, for the copies and for the talk rule
  assert.deepEqual(questSayPhrases(n.say), OWNER_LINES)
  assert.deepEqual(questNodeSays(n), OWNER_LINES)
  assert.deepEqual(questSayPhrases('"Hail" then "Yes"'), ['Hail', 'Yes'], 'quoted phrases as before')
  assert.deepEqual(questSayPhrases('what favor'), ['what favor'])
})

test('Warrior Epic Quest: the hail step stays a hail step, the "what favor" step keeps its own words', () => {
  const nodes = real('Warrior Epic Quest').nodes.filter((x) => x.kind === 'talk' && x.npc === 'Kargek Redblade')
  const hail = nodes.find((x) => x.hails !== undefined)
  assert.ok(hail, 'the hail step')
  assert.equal(hail.sayChain, undefined)
  assert.ok(nodes.some((x) => questNodeSays(x).join() === 'what favor'))
})

test('Magician Epic Quest: Talk to Vira (sub-quests) gets no chain', () => {
  const vira = real('Magician Epic Quest').nodes.find((x) => x.kind === 'talk' && x.npc === 'Vira')
  assert.ok(vira)
  assert.equal(vira.sayChain, undefined)
})

test("Wizard Epic Quest: both checklists' Solomen step show the long walkthrough's talk, its Hail first", () => {
  const steps = real('Wizard Epic Quest').nodes.filter((x) => x.kind === 'talk' && x.npc === 'Solomen' && x.sayChain !== undefined)
  assert.ok(steps.length > 0)
  for (const n of steps) assert.deepEqual(questNodeSays(n), ['Hail, Solomen', 'What history?', 'What Wizards?', 'I agree.'])
})

test("Bard Reports: two talks to Jusean getting the same item keep their own lines", () => {
  const nodes = real('Bard Reports').nodes.filter((x) => x.kind === 'talk' && x.npc === 'Jusean Evanesque')
  const of = (about: string): string[] => questNodeSays(nodes.find((x) => x.text?.includes(about)) ?? {})
  assert.deepEqual(of('watch reports'), ['Hail, Jusean Evanesque', 'What watch reports?', 'Who are Anehan and Behroe?'])
  assert.deepEqual(of('North Gate'), ['Who are Leanon and Quinon?'])
})

// ---- a hand-in's follow-up talk (owner, 2026-12-08, Shaman Epic: Bondl Felligan took the Tiny Gem, walked out of the
// sewers and asked "Are you gonna let me buy some booze with this or not?"; "not" ended it: "did we not scrape something,
// he disappeared on me?", then "i feel like this needs to be a 2nd step. turn in, and then the messages") -------------

const BONDL_PAGE = [
  "You say, 'I wish to know more'",
  '',
  ": a lesser spirit says 'That is good. Take this gem. ... Give him the gem and perhaps he will tell you more of the spirits.'",
  '',
  '=== Part 2 - The Drunken Shaman ===',
  '',
  "'''Head to [[North Freeport]]. Go in the sewers ... is [[Bondl Felligan]].'''",
  '',
  "You say, 'Hail, Bondl Felligan'",
  '',
  ": Bondl Felligan burps loudly in your face and says, 'Bah! Leave me be, fool!'",
  '',
  "'''Give Bondl the \"[[Tiny Gem]]\".'''",
  '',
  ": Bondl Felligan says 'WOW, thanks! This must be worth a fortune!'",
  '{{YouGainExperience}}',
  '',
  "'''Next, wait for him to move and follow him out of the sewers. There he will stop and speak to you.'''",
  '',
  ": Bondl Felligan says 'What!? ... Are you gonna let me buy some booze with this or not?'",
  '',
  "You say, 'You can buy booze.'",
  '',
  ": Bondl Felligan suddenly becomes completely sober and says, 'Very well, shaman, please come with me.'",
  '',
  "'''Follow him to the Jade Tiger's Den. ... There you'll find a greater spirit waiting.'''",
  '',
  "You say, 'Hail a greater spirit'"
].join('\n')
const BONDL_LEAD = 'Wait for him to move and follow him out of the sewers. There he will stop and speak to you.'

test('the parser marks a say line after a hand-in with the hand-in line and the bold lead-in; a heading or a Hail first ends nothing else', () => {
  const lines = parseSayLines(BONDL_PAGE, ['Bondl Felligan', 'a lesser spirit']).sayLines
  const booze = lines.find((l) => l.say === 'You can buy booze.')
  assert.equal(booze?.gave, 'Give Bondl the "Tiny Gem".')
  assert.deepEqual(booze?.lead, ['Next, wait for him to move and follow him out of the sewers. There he will stop and speak to you.'])
  // the spirit's own "Give him the gem" is its words, not a hand-in; the heading cut the part before
  assert.equal(lines.find((l) => l.say === 'Hail, Bondl Felligan')?.gave, undefined)
  assert.equal(lines.find((l) => l.say === 'Hail a greater spirit')?.gave, undefined)
})

test("Bondl Felligan: the hand-in's follow-up is a talk step of its own right after it, the say line and the lead-in", () => {
  const steps: QuestStep[] = [
    { id: 'gem', order: 0, kind: 'talk', text: 'Begin quest by talking to a lesser spirit', npc: 'a lesser spirit', receives: ['Tiny Gem'] },
    { id: 'bondl', order: 1, kind: 'give', text: 'Take gem to North Freeport and give the gem to Bondl Felligan', npc: 'Bondl Felligan', zone: 'North Freeport', gives: [{ item: 'Tiny Gem' }] },
    { id: 'opaque', order: 2, kind: 'talk', text: 'Talk to the proper Greater Spirit', npc: 'a greater spirit', receives: ['Opaque Gem'] }
  ]
  const lines = parseSayLines(BONDL_PAGE, ['Bondl Felligan', 'a lesser spirit']).sayLines
  assert.deepEqual(questAfterGives(steps, lines).get('bondl'), { says: ['You can buy booze.'], lead: BONDL_LEAD })
  const { steps: out } = questStepsWithAfterGives(steps, lines)
  assert.deepEqual(
    out.map((s) => s.id),
    ['gem', 'bondl', 'bondl~after', 'opaque']
  )
  const after = out[2]
  assert.equal(after.kind, 'talk')
  assert.equal(after.npc, 'Bondl Felligan')
  assert.equal(after.say, 'You can buy booze.')
  assert.ok(after.order > 1 && after.order < 2)
})

test("Shaman Epic Quest (shipped data): Bondl's follow-up waits on the Tiny Gem hand-in with its own Done; the greater spirit keeps its chain", () => {
  const g = real('Shaman Epic Quest')
  const hand = g.nodes.find((x) => x.kind === 'hand' && x.npc === 'Bondl Felligan')
  const after = g.nodes.find((x) => x.kind === 'talk' && x.npc === 'Bondl Felligan')
  assert.ok(hand && after, 'the hand-in and its follow-up')
  assert.ok(after.kids.includes(hand.key), 'the follow-up comes after the hand-in')
  assert.notEqual(after.key, hand.key)
  assert.deepEqual(questNodeSays(after), ['You can buy booze.'])
  assert.equal(after.afterLead, BONDL_LEAD)
  assert.equal(questOverlayAfterLine({ after: after.afterLead }), `After the hand-in: ${BONDL_LEAD}`)
  // Part 2's greater spirit, not the Test of Patience's last talk (questTalkRun.test.mts: a talk of the run has its lead-in)
  const greater = g.nodes.find((x) => x.kind === 'talk' && x.npc === 'a greater spirit' && x.afterLead === undefined)
  assert.deepEqual(questNodeSays(greater ?? {}).slice(0, 2), ['Hail a greater spirit', 'I follow justice.'])
})

test('Warrior, Magician, Wizard and Bard Reports gain no follow-up step', () => {
  for (const page of ['Warrior Epic Quest', 'Magician Epic Quest', 'Wizard Epic Quest', 'Bard Reports']) {
    assert.deepEqual(
      real(page).nodes.filter((x) => x.afterLead !== undefined || x.step?.id.endsWith('~after')).map((x) => x.verb),
      [],
      page
    )
  }
})

// ---- travel and wait in prose, and the walkthrough's warnings (owner, 2026-12-08, Shaman Epic's Opaque Gem to Ooglyn: "our
// steps a bit lacking, no?"; then he followed Ooglyn back toward shore and left the wait spot: "again our steps are lacking
// important information and warnings") --------------------------------------------------------------------------------

const OOGLYN_PAGE = [
  "You say, 'I will walk the path of the Heyokah.'",
  '',
  ": a greater spirit says 'That is good. ... Give Ooglyn the gem and do what she asks.",
  '',
  '=== Part 3 - The Test of Patience ===',
  '',
  'Head to [[Erud\'s Crossing]]. Find [[Ooglyn]], a female ogre shaman, on the island (location -900, +1600).',
  "'''NOTE: Watch out for a killer shark, it cannot be rooted and chain dispels. It will path near the NPCs you have to speak with underwater.'''  Also, some of the wait times listed below are inaccurate.",
  '',
  " 'Hail, Ooglyn'",
  '',
  '        Ooglyn says \'Ooooh, it you, shaman . Me\'s been waitin for you cuz our frenz say you comin an need da test. So\'s I gib you',
  '',
  'Give her the gem.',
  '',
  "        Ooglyn says 'Ahhh, tank you, now me can...OH LOOK!! DA SIGN!!!! Follow me...'",
  '',
  "<div class='facblock'>",
  'Your faction standing with [[True Spirit]] got better.',
  '</div>',
  '{{YouGainExperience}}',
  '',
  'Follow Ooglyn. She will swim past a ruined boat and eventually end up at the bottom of the ocean at location -1600, +4200. If you accidentally lose her, just go to the location. She might be waiting there for you and she might not. Either way, it doesn\'t matter.',
  '',
  "'''Neither strategy is necessary as long as you stay on the sea floor at the location.'''",
  '',
  'Also worth mentioning: Some of the following NPC\'s will tell you to follow them, and then swim away. DO NOT. They are trying to trick you into leaving your spot in your "Test of Patience."',
  '',
  'During the course of this event many NPC\'s will spawn, asking you to follow them. Do NOT move from this spot or you will have to start over. You do not actually have to talk to any of the NPC\'s, you just have to wait. Four minutes later, Srafen the Soaked will appear.',
  '',
  "You say, 'Hail, Srafen the Soaked'",
  '',
  "        Srafen the Soaked says 'Why hello there!'",
  '',
  "You say, 'Where is here?'"
].join('\n')
const OOGLYN_GO = 'Follow Ooglyn. She will swim past a ruined boat and eventually end up at the bottom of the ocean at location -1600, +4200. If you accidentally lose her, just go to the location.'
const SHARK = 'NOTE: Watch out for a killer shark, it cannot be rooted and chain dispels. It will path near the NPCs you have to speak with underwater.'
const LURE = "Also worth mentioning: Some of the following NPC's will tell you to follow them, and then swim away. DO NOT."
const STAY = 'Do NOT move from this spot or you will have to start over.'

test("the parser keeps the prose instruction after a hand-in (its first sentences, the location) and each warning with the step it belongs to", () => {
  const srafen = parseSayLines(OOGLYN_PAGE, ['Ooglyn']).sayLines.find((l) => l.say === 'Hail, Srafen the Soaked')
  assert.equal(srafen?.gave, 'Give her the gem.')
  assert.equal(srafen?.go, OOGLYN_GO)
  // after the hand-in line: the follow-up's; after the heading and before it: the hand-in's own
  assert.deepEqual(srafen?.warn, [LURE, STAY])
  assert.deepEqual(srafen?.giveWarn, [SHARK])
  assert.deepEqual(warningsOf('WARNING: DO NOT say the following line until you have received the gem. The next line will cause the spirit to immediately disappear.'), ['WARNING: DO NOT say the following line until you have received the gem. The next line will cause the spirit to immediately disappear.'])
  assert.deepEqual(warningsOf('>>>>NOTE: DO NOT give the scale to the Spirit Sentinel near CoM, this is NOT the right npc.<<<'), ['NOTE: DO NOT give the scale to the Spirit Sentinel near CoM, this is NOT the right npc.'])
  assert.deepEqual(warningsOf('Do not worry, note that he paths.'), [], 'lower-case words are prose, not a warning')
})

test('a guide who can lose you reads "She leaves after; stay at the spot."; a lead-in location is read in /loc order', () => {
  assert.equal(questGoLead(OOGLYN_GO), `${OOGLYN_GO} She leaves after; stay at the spot.`)
  assert.equal(questGoLead('Head to the Rathe Mountains.'), 'Head to the Rathe Mountains.')
  assert.deepEqual(questLeadLoc(OOGLYN_GO), { y: -1600, x: 4200 })
  assert.equal(questLeadLoc('Wait for him.'), undefined)
})

test('Shaman Epic Quest (shipped data): after the Opaque Gem, the talk with Srafen the Soaked with the swim and the wait as its lead-in and the warnings on it', () => {
  const g = real('Shaman Epic Quest')
  // by NPC, kind and item, never by step id (the review's override of 2026-12-09 renamed the hand-in)
  const ooglyn = g.nodes.find((x) => x.kind === 'hand' && x.npc === 'Ooglyn' && (x.gives ?? []).some((i) => i.item === 'Opaque Gem'))
  const srafen = g.nodes.find((x) => x.step !== undefined && x.step.id === questAfterGiveId(ooglyn?.step?.id ?? ''))
  assert.ok(ooglyn && srafen, 'the hand-in and the talk with Srafen')
  assert.equal(srafen.kind, 'talk')
  assert.equal(srafen.npc, 'Srafen the Soaked')
  assert.ok(srafen.kids.includes(ooglyn.key), 'the talk comes after the hand-in')
  assert.deepEqual(questNodeSays(srafen), ['Hail, Srafen the Soaked', 'Where is here?', 'What do we wait for?', 'What about us?', 'Who else?'])
  assert.equal(srafen.afterLead, `${OOGLYN_GO} She leaves after; stay at the spot. Four minutes later, Srafen the Soaked will appear.`)
  assert.deepEqual(questLeadLoc(srafen.afterLead), { y: -1600, x: 4200 })
  // "Do NOT follow him." (Abe's leaving) is on Abe's own step since the Test of Patience is one step per talk
  assert.deepEqual(srafen.pageWarns, [LURE, STAY])
  assert.deepEqual(questWarnLines(srafen.pageWarns), [QUEST_WARN_LURE, LURE, STAY])
  assert.equal(questOverlayWarnLine({ warns: srafen.pageWarns }), `⚠ ${QUEST_WARN_LURE} (+2 more)`)
  assert.deepEqual(ooglyn.pageWarns, [SHARK])
  const greater = g.nodes.find((x) => x.kind === 'talk' && x.npc === 'a greater spirit' && x.afterLead === undefined)
  assert.match(greater?.pageWarns?.[0] ?? '', /^WARNING: DO NOT say the following line until you have received the gem\./)
  // Bondl's follow-up is unchanged
  const bondl = g.nodes.find((x) => x.kind === 'talk' && x.npc === 'Bondl Felligan')
  assert.equal(bondl?.afterLead, BONDL_LEAD)
  assert.equal(bondl?.pageWarns, undefined)
})

test('"Before that" names whose step it is, never a bare say line of another NPC', () => {
  // over every step of the Shaman Epic: the Ooglyn hand-in's own row went with the 2026-12-09 override, which reads the
  // Opaque Gem as its only input
  const g = real('Shaman Epic Quest')
  const rows = g.nodes.flatMap((n) => questFocusBefore(n, g.byKey).map(([k]) => questBeforeStepWords(k)))
  assert.ok(rows.length > 0)
  for (const r of rows) assert.ok(!/^"/.test(r), r)
  assert.ok(rows.includes('Talk to Bondl Felligan · North Freeport'), rows.join(' | '))
  assert.equal(questBeforeStepWords({ kind: 'hand', lines: ['Give to Spirit Sentinel', 'Take gem to Spirit Sentinel in Emerald Jungle.', ''], npc: 'Spirit Sentinel' }), 'Take gem to Spirit Sentinel in Emerald Jungle.')
  assert.equal(questBeforeStepWords({ kind: 'kill', lines: ['Kill an advisor', 'Kill one in the library', ''], npc: 'an advisor' }), 'Kill one in the library (an advisor)')
})

test('Warrior, Magician, Wizard and Bard Reports keep their talk steps; none gains a lead-in or a warning', () => {
  for (const page of ['Warrior Epic Quest', 'Magician Epic Quest', 'Wizard Epic Quest', 'Bard Reports']) {
    const nodes = real(page).nodes
    assert.deepEqual(nodes.filter((x) => x.afterLead !== undefined || x.pageWarns !== undefined).map((x) => x.verb), [], page)
  }
})
