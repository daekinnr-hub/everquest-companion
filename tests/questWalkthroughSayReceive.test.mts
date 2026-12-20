// A say line, then "You receive [[X]]" (quest parser audit B7, 2026-12-11): a say line whose NPC is known (the NPC who
// answers it, else the one it greets), followed before the next say line and within a few lines by a receipt line
// whose received thing is a linked item, is a talk step { npc, say, receives }. Only blank lines and that NPC's own
// lines may stand between them: a hand-in, an emote or another speaker in between means the item came of something
// else, and the step is dropped rather than guessed. The lines are quoted from the cached pages; wiki text, not game log.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildQuestNames } from '../scripts/sources/questNames'
import { parseSayLines } from '../scripts/sources/questSay'
import { stepsFromWalkthrough } from '../scripts/sources/questWalkthrough'
import type { QuestStep } from '../src/shared/quests/types'

const NAMES = buildQuestNames({
  itemTitles: [
    'tax collection box', 'a tattered book', 'low quality cougarskin', 'fatty walrus meat', 'cougarskin sleeves', 'snake scales', 'snake fang',
    'bag of snake parts', "rebby's rat whiskers", 'empty shark bag', 'heretic shark skin', 'glowing torch', "di'zok signet of service"
  ],
  items: {},
  mobs: ['Vicus Nonad', 'Oracle of K`Arnon', 'Herald Telcha', 'Ernax the Scholar', 'Ergrez Shortpaw', 'Hekzin G`Zule', 'Rebby Willend', 'Weligon Steelherder', 'diseased shark'].map((page) => ({
    page,
    name: page,
    zones: [],
    factions: []
  })),
  redirects: [],
  questPages: []
})

const talks = (steps: readonly QuestStep[]): { text: string; npc?: string; say?: string; receives?: string[] }[] =>
  steps.filter((s) => s.kind === 'talk').map((s) => ({ text: s.text, npc: s.npc, say: s.say, receives: s.receives }))

test('Taxes: the say line Vicus Nonad answers, then a bold "You receive a [[Tax Collection Box]]", is a talk that yields the box', () => {
  const page = [
    ": Vicus Nonad says 'Oh, <cough> I am sorry, but it seems I have fallen a bit ill. If only someone would [help] me with today's [collections].. <cough>'",
    '',
    "You say, 'I'll help with today's collections'",
    '',
    ": Vicus Nonad says 'Oh thank <cough> you so <cough> <cough> much <cough> Here is the official collection box. Please collect from each merchant on the <cough> [list]. Then bring me back the combined total of all your collections.'",
    '',
    "'''You receive a [[Tax Collection Box]].'''",
    '',
    "You say, 'Tell me about this list'",
    '',
    ": Vicus Nonad says 'Oh. <cough> I am sorry.. I forgot to give it to you. Here you go. Be sure to give that back when your job is finished. <cough>'",
    '',
    // no link: what is received is not an item this reader can name
    "'''You receive a List of Debtors. In South Qeynos, you need to see:'''"
  ].join('\n')
  const steps = stepsFromWalkthrough(page, { names: NAMES, npcs: ['Vicus Nonad'] })
  assert.deepEqual(talks(steps), [
    { text: `Say "I'll help with today's collections" to Vicus Nonad`, npc: 'Vicus Nonad', say: "I'll help with today's collections", receives: ['Tax Collection Box'] }
  ])
})

test("Azraxs' Legacy: an italic receipt line after Ernax's answer", () => {
  const page = [
    "You say, 'I wish to speak to you on a matter of the soul'",
    '',
    ": Ernax the Scholar says, 'Hrmm. That's a phrase I have not heard for some time. Take this and follow its instructions.'",
    '',
    "''You receive [[A Tattered Book]].''",
    '',
    'Which reads:'
  ].join('\n')
  const steps = stepsFromWalkthrough(page, { names: NAMES, npcs: ['Ernax the Scholar'] })
  assert.deepEqual(talks(steps), [
    { text: 'Say "I wish to speak to you on a matter of the soul" to Ernax the Scholar', npc: 'Ernax the Scholar', say: 'I wish to speak to you on a matter of the soul', receives: ['A Tattered Book'] }
  ])
})

test('Barnacle Breastplate: the item linked right after "You receive" is the one received, not the mob the sentence names next', () => {
  const page = [
    "You say, 'I will hunt the diseased shark.'",
    '',
    ": Weligon Steelherder says 'Ah, yes! Take this bag with you.'",
    '',
    "'''You receive an [[Empty Shark Bag]], a 4-slot SMALL container. The [[diseased shark]] will drop a lore [[Heretic Shark Skin|Shark Skin]].'''"
  ].join('\n')
  const steps = stepsFromWalkthrough(page, { names: NAMES, npcs: ['Weligon Steelherder'] })
  assert.deepEqual(
    talks(steps).map((t) => t.receives),
    [['Empty Shark Bag']]
  )
})

test('Animal Skin Armor: a hand-in between the say line and the receipt means the item is the hand-in reward, no talk step', () => {
  const page = [
    ";You say, 'I have a Low Quality Cougarskin.'",
    ":Ergrez Shortpaw says 'More cat skin. You bring more meat but this time bring fatty walrus meat.'",
    ';Give Ergrez Shortpaw 1 x [[Low Quality Cougarskin]] and 1 x [[Fatty Walrus Meat]].',
    ':Ergrez Shortpaw works with the fur for awhile by skinning it and sewing it.',
    ';You recieve [[Cougarskin Sleeves]].'
  ].join('\n')
  assert.deepEqual(talks(stepsFromWalkthrough(page, { names: NAMES, npcs: ['Ergrez Shortpaw'] })), [])
})

test('Note for Rebby: a bold hand-in line between the greeting and the receipt, no talk step', () => {
  const page = [
    "You say, 'Hail, Rebby Willend' ",
    '',
    "'''Hand in: Message to Rebby. This turn-in requires a certain faction level.'''",
    '',
    '{{exp}}',
    '',
    "You receive: [[Rebby's Rat Whiskers]]."
  ].join('\n')
  assert.deepEqual(talks(stepsFromWalkthrough(page, { names: NAMES, npcs: ['Rebby Willend'] })), [])
})

test('Moss Snakes: a receipt whose received thing is unlinked (an Empty Bag ... combine [[Snake Scales]]) names no item, no talk step', () => {
  const page = [
    "You say, 'I am interested in joining this house of rogues' ",
    '',
    ": Hekzin G`Zule says 'We of the Ebon Mask must first be sure you are skilled with a blade.' ",
    '',
    'You receive an Empty Bag in which you need to combine three [[Snake Scales]] and three [[Snake Fang]]s. This produces a [[Bag of Snake Parts]]. Give this to Hekzin.'
  ].join('\n')
  assert.deepEqual(talks(stepsFromWalkthrough(page, { names: NAMES, npcs: ['Hekzin G`Zule'] })), [])
})

test('a say line nobody known answers is no talk step, even with a receipt under it', () => {
  const page = ["You say, 'I will help'", '', ": A stranger says 'Take this.'", '', "'''You receive a [[Tax Collection Box]].'''"].join('\n')
  assert.deepEqual(talks(stepsFromWalkthrough(page, { names: NAMES, npcs: [] })), [])
})

test('a receipt more than six lines below the say line is not its result', () => {
  const page = ["You say, 'I'll help with today's collections'", ": Vicus Nonad says 'Here.'", '', '', '', '', '', '', "'''You receive a [[Tax Collection Box]].'''"].join('\n')
  assert.deepEqual(talks(stepsFromWalkthrough(page, { names: NAMES, npcs: ['Vicus Nonad'] })), [])
})

test('a say line that holds more than the words read (a second saying after the first) is no talk step: which one yields is not said', () => {
  const page = [
    "You say, 'I have contributed' and then 'I am ready'",
    '',
    ": Vicus Nonad says, 'So we have heard. Here, then. Take this coin.'",
    '',
    "'''You receive a [[Tax Collection Box]].'''"
  ].join('\n')
  assert.deepEqual(talks(stepsFromWalkthrough(page, { names: NAMES, npcs: ['Vicus Nonad'] })), [])
})

test("Book of Turmoil: the NPC's second line is the hand-in's answer, so the receipt under it is that hand-in's reward, no talk step", () => {
  const page = [
    "You say, 'What about the Book of Turmoil?' ",
    '',
    ": Oracle of K`Arnon says 'Ah, yes! The Book of Turmoil. I seek this book, and should you find it and return it to me, I will reward you with secret knowledge.'",
    '',
    ": Oracle of K`Arnon says 'Thank thee for this tome. Be sure to check back with me later, as I might have another task for thee.'",
    '',
    'You receive a [[Glowing Torch]].'
  ].join('\n')
  assert.deepEqual(talks(stepsFromWalkthrough(page, { names: NAMES, npcs: ['Oracle of K`Arnon'] })), [])
})

test("Di'Zok Signet of Service: the same say, NPC and receipt again under a faction part is the same act, one step", () => {
  const telcha = ": Herald Telcha says 'Indeed you do my friend, indeed you do! Walk among us in safety, wear this ring as a symbol of your service to our cause.'"
  const ring = "'''You receive the first ring: [[Di'Zok Signet of Service]].'''"
  const page = ["You say, 'I serve the sarnak'", '', telcha, '', ring, '', '----', ';At warmly faction, above Level 50 (To get the ring): ', "You say, 'I serve the sarnak'", '', telcha, '', ring].join('\n')
  const steps = talks(stepsFromWalkthrough(page, { names: NAMES, npcs: ['Herald Telcha'] }))
  assert.deepEqual(steps.map((s) => s.text), ['Say "I serve the sarnak" to Herald Telcha'])
})

test("the say reader: a plural's apostrophe inside the words (\"the Scouts' cause\") does not end the saying", () => {
  const page = ["You say, 'I have contributed to the Scouts' cause'", '', ": Geeda says, 'So we have heard. Here, then. Take this coin.'"].join('\n')
  assert.deepEqual(parseSayLines(page, ['Geeda']).sayLines.map((l) => l.say), ["I have contributed to the Scouts' cause"])
  // a closing quote with an editor's note or a second saying after it still ends it
  assert.deepEqual(parseSayLines("You say, 'I willin ta test.' (Note: The phrase \"I'm willing\" also works)", []).sayLines.map((l) => l.say), ['I willin ta test.'])
  assert.deepEqual(parseSayLines("You say, 'Hail, Geeda' and then 'I am ready'", []).sayLines.map((l) => l.say), ['Hail, Geeda'])
})

test('Scouts Cape: with the whole saying read, the talk step is made', () => {
  const page = ["You say, 'I have contributed to the Scouts' cause'", '', ": Vicus Nonad says, 'So we have heard.'", '', "'''You receive a [[Tax Collection Box]].'''"].join('\n')
  assert.deepEqual(talks(stepsFromWalkthrough(page, { names: NAMES, npcs: ['Vicus Nonad'] })).map((s) => s.say), ["I have contributed to the Scouts' cause"])
})
