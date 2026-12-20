// A say line's `gave` is the hand-in right before it, the step it follows up (scripts/sources/questSay.ts, AfterScan).
// Necromancer Epic (page 15171, lines 280-294): "Hand him the Symbol of Testing." is followed by the golem, apprentice
// and soul fight and "Loot a Symbol of Insanity from a tortured soul." before "What do I do with the symbol of insanity?".
// That ask is about the looted symbol, not a follow-up of the Testing hand-in: a Kill or Loot instruction line between
// ends the hand-in's reach (`gave`, `go` and `lead` dropped), as a heading does.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseSayLines } from '../scripts/sources/questSay'

const NECRO = [
  "You say, 'I have a symbol of testing'",
  '',
  ": Kazen Fecae says 'Show me that you can overcome larger obstacles and manipulate servants.'",
  '',
  "'''Note: Killing Kazen Fecae (also) triggers the Bone Golem chain.'''",
  '',
  "''Hand him the Symbol of Testing.'' ",
  '',
  ": Kazen Fecae says 'As you hand Kazen the symbol, you hear him speak directly into your mind. 'Good luck, my student!''",
  '',
  ": a bone golem says 'Grrrrrrrrrrraaaaaaah!'",
  '',
  "''A bone golem spawns to the east of Emkel on a little inlet. Upon its death, a failed apprentice spawns and attacks.'' ",
  '',
  "''Loot a Symbol of Insanity from a tortured soul.'' ",
  '',
  "''Upon asking Kazen about the symbol:'' ",
  '',
  "You say, 'What do I do with the symbol of insanity?'",
  '',
  ": Kazen Fecae says 'It is time for you to meet my partner, so to speak.'"
].join('\n')

test('Necromancer Epic: a Loot line after the Symbol of Testing hand-in ends its reach; the next ask is no follow-up', () => {
  const lines = parseSayLines(NECRO, ['Kazen Fecae']).sayLines
  const insanity = lines.find((l) => l.say === 'What do I do with the symbol of insanity?')
  assert.ok(insanity)
  assert.equal(insanity.gave, undefined)
  assert.equal(insanity.go, undefined)
  assert.equal(insanity.lead, undefined)
})

test('a Kill line ends the reach too; with no kill or loot between, the hand-in still pairs', () => {
  const page = (between: string[]): string =>
    ["You say, 'Hail, Kazen Fecae'", ": Kazen Fecae says 'Bring me the bone.'", "''Give Kazen the Bone.''", ...between, "You say, 'What now?'", ": Kazen Fecae says 'Go.'"].join('\n')
  const now = (between: string[]) => parseSayLines(page(between), ['Kazen Fecae']).sayLines.find((l) => l.say === 'What now?')
  assert.equal(now(["''Kill a bone golem.''"])?.gave, undefined)
  assert.equal(now(['* Then kill [[a tortured soul]] and loot its symbol.'])?.gave, undefined)
  assert.equal(now(["''He looks pleased.''"])?.gave, 'Give Kazen the Bone.')
  // a hand-in after the kill pairs again
  assert.equal(now(["''Kill a bone golem.''", "''Give Kazen the golem's bone.''"])?.gave, "Give Kazen the golem's bone.")
})
