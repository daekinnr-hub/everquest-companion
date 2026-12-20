// A quest step's say line as the game command to paste (owner, 2026-12-08, on the quest overlay's 'Talk to Brother
// Balatin (say "I follow the brotherhood of the Lost Circle.")': "give me a copy command for the text to say").
// src/shared/quests/questSay.ts (the one builder), the say lines riding the overlay payload (questOverlay.ts), and the
// note the overlay's `/say` chip leaves (src/renderer/src/overlay/questSayCopy.tsx).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { questSayCommand, questSayCopies, questSayPhrases, questSayTip } from '../src/shared/quests/questSay'
import { questSayCommand as pageViewSayCommand } from '../src/shared/quests/questPageView'
import { buildQuestOverlayPayload, parseQuestOverlay, type QuestOverlayRow } from '../src/shared/quests/questOverlay'
import { NO_MARKS } from '../src/shared/quests/questMarks'
import { questSayNote } from '../src/renderer/src/overlay/questSayCopy'

const BALATIN = 'I follow the brotherhood of the Lost Circle.'

test("the owner's step copies `/say` with the exact words, the full stop kept", () => {
  assert.equal(questSayCommand(BALATIN), `/say ${BALATIN}`)
  assert.deepEqual(questSayCopies(BALATIN, 'Brother Balatin'), [
    { phrase: BALATIN, command: `/say ${BALATIN}`, tip: 'Target Brother Balatin first, then paste it into the chat box' }
  ])
  // the Start card and the step panel go through the same builder
  assert.equal(pageViewSayCommand(BALATIN), `/say ${BALATIN}`)
})

test('surrounding quotes are stripped, straight or curly; trailing punctuation stays', () => {
  assert.equal(questSayCommand(`"${BALATIN}"`), `/say ${BALATIN}`)
  assert.equal(questSayCommand(`“${BALATIN}”`), `/say ${BALATIN}`)
  assert.equal(questSayCommand(`'${BALATIN}'`), `/say ${BALATIN}`)
  assert.equal(questSayCommand('  "What gnoll bounty?"  '), '/say What gnoll bounty?')
  assert.equal(questSayCommand('"For the Dain, attack!"'), '/say For the Dain, attack!')
  assert.equal(questSayCommand('I am ready...'), '/say I am ready...')
})

test('an apostrophe is no quote: only a pair of single quotes around the words is stripped', () => {
  assert.equal(questSayCommand("I'll help"), "/say I'll help")
  assert.equal(questSayCommand("We hunt the Ogres'"), "/say We hunt the Ogres'")
  assert.equal(questSayCommand("'I'll help'"), "/say I'll help")
})

test('several say lines on one step each get their own copy', () => {
  const two = questSayCopies('"Hail, Brother Balatin" then "I follow the brotherhood of the Lost Circle."', 'Brother Balatin')
  assert.deepEqual(
    two.map((c) => c.command),
    ['/say Hail, Brother Balatin', `/say ${BALATIN}`]
  )
  assert.ok(two.every((c) => c.tip.startsWith('Target Brother Balatin first')))
  assert.deepEqual(questSayPhrases('“Churn protect me!” or “Corbin, attack!”'), ['Churn protect me!', 'Corbin, attack!'])
  // one quoted phrase in prose is just that phrase
  assert.deepEqual(questSayPhrases('"Hail"'), ['Hail'])
})

test('nothing to say gives no copy; no NPC named still says to target one', () => {
  assert.deepEqual(questSayCopies(undefined), [])
  assert.deepEqual(questSayCopies('   '), [])
  assert.deepEqual(questSayCopies('""'), [])
  assert.equal(questSayTip(undefined), 'Target the NPC first, then paste it into the chat box')
  assert.equal(questSayTip('  '), 'Target the NPC first, then paste it into the chat box')
})

test('the say lines and whom to target survive the overlay payload; a broken one is dropped', () => {
  const row: QuestOverlayRow = { key: 'k', verb: `Talk to Brother Balatin (say "${BALATIN}")`, quests: ['Q'], state: 'todo', marks: NO_MARKS, lacks: [], box: null, says: [BALATIN], sayTo: 'Brother Balatin' }
  const back = parseQuestOverlay(JSON.stringify(buildQuestOverlayPayload({ loaded: true, plan: 1, rows: [row] }))).rows[0]
  assert.deepEqual(back?.says, [BALATIN])
  assert.equal(back?.sayTo, 'Brother Balatin')
  const broken = parseQuestOverlay(JSON.stringify(buildQuestOverlayPayload({ loaded: true, plan: 1, rows: [{ ...row, says: [7, '', '  '] as unknown as string[], sayTo: undefined }] }))).rows[0]
  assert.equal(broken?.says, undefined)
  assert.equal(broken?.sayTo, undefined)
})

test("the overlay's note after a copy names the command and whom to target, or says the clipboard refused", () => {
  assert.equal(questSayNote(true, `/say ${BALATIN}`, 'Brother Balatin'), `Copied /say ${BALATIN} Target Brother Balatin first, then paste it into the chat box.`)
  assert.equal(questSayNote(false, `/say ${BALATIN}`, 'Brother Balatin'), `The clipboard refused: /say ${BALATIN}`)
})
