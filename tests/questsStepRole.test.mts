// A page line with nothing to link is an ACTION or ADVICE (src/shared/quests/questStepRole.ts). Owner,
// 2026-12-03, on The Torrid Corruptor's graph (a column of "Step" boxes on the final hand-in): "what is
// all this nonsense?", then "the app only needs to show ACTION items to users." The table is drawn from
// the `other` lines of questDetails.json (all 114 lines that draw a plain step were read by eye that day:
// 94 action, 11 advice, 9 action with an advice tail cut off).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { hydrateQuestPack } from '../src/shared/quests/questPackCodec'
import type { QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { foldProse } from '../src/shared/quests/questProse'
import { foldAdvice, isUnlinkedStep, joinNotes, proseAdvice, questLineRole, questStepLineRole, withoutGateEcho } from '../src/shared/quests/questStepRole'
import type { QuestStep } from '../src/shared/quests/types'
import { step } from './questsGraphFixtures.mts'

/** [line, role, the action words kept (split lines), the note] */
const CASES: [string, 'action' | 'advice', string?, string?][] = [
  // actions: an imperative verb, or nothing the rules can tell (a mob's name)
  ['Right-click the Burning Soul of the Pious to get the text.', 'action'],
  ['Invis and run up to the Windmill on Island 4', 'action'],
  ['Head to North Qeynos', 'action'],
  ['Escort Guard Cheslin on his patrol in the Qeynos Hills, keeping him alive', 'action'],
  ['Escort him to safety. Wait for Corbin Blackwell to talk to Dobbin Crossaxe', 'action'],
  ['Wait for Garadain Glacierbane to yell CHARGE!, then hand him Chief Ry`Gorr\'s Head', 'action'],
  ['Optional: reach Qeynos if you did not bind in High Keep (two Translocator jumps)', 'action'],
  ['(OPTIONAL) Acquire level 50 (will need assistance from a 50+ rogue if you are not high enough)', 'action'],
  ["'Interrogate' Theodore Exanthem with the phrase", 'action'],
  ['After the resulting explosion (may kill you) pick up Pile of Rubble and bring it back to Shamus Aghllsews', 'action'],
  ['Collect foraged and looted pebbles (see list below)', 'action'],
  ['Lubricate Groflah with Tumpy Tonics if the tavern clientele require it', 'action'],
  ['Frontier Mountains: Run to -260, -300 and pick up ground spawn Gray Colored Ice', 'action'],
  ['Obtain access to Island 4 (Pegasus Island) of Plane of Sky, this requires several keys.', 'action'],
  ['The Prophet', 'action'],
  ['Spine Poison Extract', 'action'],
  // an advice sentence before an act: the act keeps the whole line (never hide something to do)
  ['A Rabid snow cougar will spawn and kill the lost pirate. Kill or avoid the Rabid snow cougar.', 'action'],
  ['In Lake of Ill Omen (on the shore), give an Astral Projection the Eye of Kaiaren to spawn Vorash. Once Vorash dies, Xenevorash will spawn. Kill Xenevorash and loot Demon Fangs.', 'action'],
  ['Kill Xicotl: he drops the hilt', 'action'],
  // advice: a check, a caution, an explanation, a pointer, something the page says is not needed
  ['Make sure you are keyed up to Island 4 in Plane of Sky', 'advice'],
  ["Make sure you don't have the first reward anywhere in your inventory.", 'advice'],
  ['A Forged Warhammer does not work with the treatment', 'advice'],
  ['Upon turn in an aggro Enraged spectral librarian will spawn. It is strongly recommended not to kill this see page for details.', 'advice'],
  ['See Ring 8 Server Roll for the Ring 8 Server Roll times.', 'advice'],
  ['Tradeskills (see above)', 'advice'],
  ["Track Karg's loops across the tundra (narrative, not required)", 'advice'],
  ['Save this until the final turn in so you may keep your robe longer.', 'advice'],
  ['LOTS of running around and giving people stuff', 'advice'],
  ['be a Rogue', 'advice'],
  ['Quest for the Soulfire first, ending with...', 'advice'],
  ['Note: If you are in a group, everyone must hail him.', 'advice'],
  ['Do not attack the guards', 'advice'],
  // both: the act stays the step's words, the advice tail is its note
  [
    'Right-click the Burning Soul of the Pious he hands you back - make sure it does not have any text in the chat window; if it does, your turn-in did not work (probably due to faction) !',
    'action',
    'Right-click the Burning Soul of the Pious he hands you back',
    'Make sure it does not have any text in the chat window; if it does, your turn-in did not work (probably due to faction)!'
  ],
  ['Priest Grenk - roams in the Wakening Land. 24h Respawn', 'action', 'Priest Grenk', 'Roams in the Wakening Land. 24h Respawn'],
  ["Derakor the Vindicator - found behind the ice wall near Kael's temple. Bring a few friends..", 'action', 'Derakor the Vindicator', "Found behind the ice wall near Kael's temple. Bring a few friends.."],
  [
    'Return the Mission Report to Lieutenant Krofer for the Report of Failure. This can be done anytime; the attack does not need to complete.',
    'action',
    'Return the Mission Report to Lieutenant Krofer for the Report of Failure.',
    'This can be done anytime; the attack does not need to complete.'
  ],
  [
    'Obtain a Confession Document from the Investigator (target the Investigator and /say "Hand me a Confession Document"). Used later in quest series.',
    'action',
    'Obtain a Confession Document from the Investigator (target the Investigator and /say "Hand me a Confession Document").',
    'Used later in quest series.'
  ],
  [
    'Go to Kael and "trade" those two bags with bags of supplies. ** Note: This mob now comes up nameless. Upon turn-in, hit me for 197 and the rubble appeared as a 3rd bag groundspawn.',
    'action',
    'Go to Kael and "trade" those two bags with bags of supplies.',
    'This mob now comes up nameless. Upon turn-in, hit me for 197 and the rubble appeared as a 3rd bag groundspawn.'
  ],
  // 2026-12-04 (owner: "show information to the person so that they can make educated decisions"): a condition in
  // capitals, a "the one ..." tail, a hyphen straight after a word, a standing the gate already says
  ['Find Lord Grimrot in Southern Karana - MUST BE THE LIVING VERSION!', 'action', 'Find Lord Grimrot in Southern Karana', 'MUST BE THE LIVING VERSION!'],
  ['Loot Pestilence Scythe - the one with charges', 'action', 'Loot Pestilence Scythe', 'The one with charges'],
  ["Obtain Miragul's Robe and Miragul's Head by killing Miragul- Only to whoever turned in the Phylactery!", 'action', "Obtain Miragul's Robe and Miragul's Head by killing Miragul", 'Only to whoever turned in the Phylactery!'],
  ['Give Inte Akera the Soulfire ALONE for the Blessing of Nobility. Warmly Faction Needed', 'action', 'Give Inte Akera the Soulfire ALONE for the Blessing of Nobility.', 'Warmly Faction Needed'],
  ['Give Dason Goldblade 500pp to spawn Inte Akera - be quick, he will eventually despawn .', 'action', 'Give Dason Goldblade 500pp to spawn Inte Akera', 'Be quick, he will eventually despawn.'],
  // a description in the middle, an act after it: the act is the line's end, nothing is cut
  ['Loot the key - the door opens. Go through it', 'action'],
  ['Run to +1523, +1109, say "you are one but two. your vengeance shall find a home." to spawn a Ghostly Presence. Make sure to have 2 spaces between those words.', 'action', 'Run to +1523, +1109, say "you are one but two. your vengeance shall find a home." to spawn a Ghostly Presence.', 'Make sure to have 2 spaces between those words.']
]

test('the table: action, advice, and an action with its advice tail cut off', () => {
  for (const [line, role, action, advice] of CASES) {
    const r = questLineRole(line)
    assert.equal(r.role, role, line)
    if (role === 'action') {
      assert.equal(r.action, action ?? line, line)
      assert.equal(r.advice, advice, line)
    } else assert.ok(r.advice !== undefined && r.advice.length > 0, line)
  }
})

test('advice that checks before acting, or leads in with "...", looks ahead to the next step', () => {
  assert.equal(questLineRole('Make sure you are keyed up to Island 4 in Plane of Sky').ahead, true)
  assert.equal(questLineRole('Quest for the Soulfire first, ending with...').ahead, true)
  assert.equal(questLineRole('A Forged Warhammer does not work with the treatment').ahead, false)
  // a truncated line ends in the one-character ellipsis: no lead-in
  assert.equal(questLineRole('Kill the boss and loot the tho…').role, 'action')
})

test("a line an AI reading labelled is not sifted for story: advice keeps its whole words, story drops them", () => {
  const steps = [
    step({ id: 'tale', part: 'P', kind: 'other', text: 'He thanks you', role: 'advice' }),
    step({ id: 'give', part: 'P', kind: 'give', text: 'Give Gus the box', npc: 'Gus', gives: [{ item: 'Box' }] })
  ]
  // the rules alone would read "He thanks you" as story and drop it; the reader said advice: it stays the note
  assert.equal(foldAdvice(steps.map((s) => ({ ...s, role: undefined }))).steps.find((s) => s.id === 'give')?.note, undefined)
  assert.equal(foldAdvice(steps).steps.find((s) => s.id === 'give')?.note, 'He thanks you')
  const story = foldAdvice([{ ...steps[0], role: 'story' }, steps[1]])
  assert.equal(story.steps.find((s) => s.id === 'give')?.note, undefined)
  assert.deepEqual(story.notes.get('give'), ['He thanks you'], "the story's words stay on the page lines")
})

test("a step's own role (an AI reading) wins over the rules", () => {
  assert.equal(questStepLineRole({ text: 'Orc Trainer', role: 'advice' }).role, 'advice')
  assert.equal(questStepLineRole({ text: 'A Forged Warhammer does not work with the treatment', role: 'action' }).role, 'action')
  assert.equal(questStepLineRole({ text: 'A Forged Warhammer does not work with the treatment' }).role, 'advice')
})

const torridLike = (): QuestStep[] => [
  step({ id: 'lead', part: 'Pious', kind: 'other', text: 'Quest for the Soulfire first, ending with...' }),
  step({ id: 'hayle', part: 'Pious', kind: 'kill', text: 'Kill Hayle for the Soul', npc: 'Brother Hayle', receives: ['Soul'] }),
  step({ id: 'click', part: 'Pious', kind: 'other', text: 'Right-click the Soul to get the text.' }),
  step({ id: 'grim', part: 'Scythe', kind: 'give', text: 'Give Lord Grimrot the Soul', npc: 'Lord Grimrot', gives: [{ item: 'Soul' }], note: 'He is grumpy.' }),
  step({ id: 'back', part: 'Scythe', kind: 'other', text: 'Right-click the Soul he hands you back - make sure it has no text; if it does, your turn-in did not work !' }),
  step({ id: 'run', part: 'Scythe', kind: 'other', text: 'Run to the docks - make sure it is night; if it is not, the ship will not come !' }),
  step({ id: 'keyed', part: 'Virtuous', kind: 'other', text: 'Make sure you are keyed up to Island 4' }),
  step({ id: 'dason', part: 'Virtuous', kind: 'give', text: 'Give Dason 500pp', npc: 'Dason Goldblade', coin: '500 platinum' }),
  step({ id: 'warhammer', part: 'Virtuous', kind: 'other', text: 'A Forged Warhammer does not work here' })
]

test('advice lines leave the steps; their words become a note on the step they follow (the next one when they look ahead)', () => {
  const f = foldAdvice(torridLike())
  const ids = f.steps.map((s) => s.id)
  // the two read lines are advice too (owner 2026-12-05: questReadFold; the page does not make either read required)
  assert.deepEqual(ids, ['hayle', 'grim', 'run', 'dason'])
  const by = new Map(f.steps.map((s) => [s.id, s]))
  assert.equal(by.get('hayle')?.note, 'Quest for the Soulfire first, ending with... Right-click the Soul to get the text.', 'a lead-in with nothing before it: the next step; the read: the step it follows')
  assert.equal(by.get('run')?.text, 'Run to the docks', 'the act stays the words')
  assert.equal(by.get('run')?.note, 'Make sure it is night; if it is not, the ship will not come!')
  assert.equal(by.get('grim')?.note, 'He is grumpy. Right-click the Soul he hands you back - make sure it has no text; if it does, your turn-in did not work!', 'a stated note stands; the hand-back check joins it')
  // "make sure" looks ahead to Dason; the warhammer remark follows Dason in its part: both notes join there
  assert.equal(by.get('dason')?.note, 'Make sure you are keyed up to Island 4. A Forged Warhammer does not work here')
  // ids never change, so a tick on a kept step still finds it
  for (const s of f.steps) assert.ok(torridLike().some((t) => t.id === s.id))
})

test('an advice line with no step to ride on stays a step; folded page lines move with an advice line', () => {
  const only = [step({ id: 'tips', part: 'T', kind: 'other', text: 'Tradeskills (see above)' }), step({ id: 'n', part: 'T', kind: 'get', text: 'Obtain 4 toes', needs: [{ item: 'Toe', count: 4 }] })]
  assert.deepEqual(foldAdvice(only).steps.map((s) => s.id), ['tips', 'n'])
  const f = foldAdvice(torridLike(), new Map([['keyed', ['Go to the Plane of Sky']]]))
  assert.deepEqual(f.notes.get('dason'), ['Go to the Plane of Sky'])
  assert.equal(f.notes.has('keyed'), false)
})

test('a hand-in, a kill, a gate keep their words; the advice tail of a linked line is said as its note too (owner 2026-12-04)', () => {
  const steps = [step({ id: 'g', part: 'A', kind: 'give', text: 'Give Dason 500pp - be quick, he will despawn', npc: 'Dason', coin: '500 platinum' })]
  assert.equal(isUnlinkedStep(steps[0]), false)
  const [dason] = foldAdvice(steps).steps
  assert.equal(dason.text, 'Give Dason 500pp - be quick, he will despawn', 'the words stay whole: they name what it links')
  assert.equal(dason.note, 'Be quick, he will despawn')
  // a stated note is kept, the tail joins it once (never twice)
  const stated = foldAdvice([step({ ...steps[0], note: 'Be quick, he will despawn' })]).steps[0]
  assert.equal(stated.note, 'Be quick, he will despawn')
})

test("a linked line's tail: the standing its gate says is dropped (the tip in brackets stays); what the NPC hands back is the Reward, not a note", () => {
  const gate = { faction: 'Deepwater Knights', standing: 'Warmly', text: 'Warmly Faction Needed' }
  const nobility = step({ id: 'n', part: 'F', kind: 'give', text: 'Give Inte Akera the Soulfire ALONE for the Blessing of Nobility. Warmly Faction Needed', npc: 'Inte Akera', gives: [{ item: 'SoulFire' }], gate })
  const final = step({
    id: 'f',
    part: 'F',
    kind: 'give',
    text: 'Give Inte Akera the head (TOGETHER) for the Fiery Avenger. Warmly Faction Needed with Deepwater Knights (Highly recommend going to Kerra Isle and killing all mobs. All mobs will give a +5 faction per kill)',
    npc: 'Inte Akera',
    gives: [{ item: "Miragul's Head" }],
    gate
  })
  const hayle = step({ id: 'h', part: 'G', kind: 'give', text: 'Give the note to Hayle. He gives you a Sealed Note. He attacks!', npc: 'Hayle', gives: [{ item: 'Note' }], receives: ['Sealed Note'] })
  const by = new Map(foldAdvice([nobility, final, hayle]).steps.map((s) => [s.id, s]))
  assert.equal(by.get('n')?.note, undefined, 'only the gate said again: no note')
  assert.equal(by.get('f')?.note, 'Highly recommend going to Kerra Isle and killing all mobs. All mobs will give a +5 faction per kill')
  assert.equal(by.get('h')?.note, 'He attacks!')
  assert.equal(withoutGateEcho('Warmly Faction Needed', {}), 'Warmly Faction Needed', 'no gate on the step: the words stay')
})

test('folded page lines (a travel line, a "Note:" line) say their advice on the step they came before; a gate passes it to the next step', () => {
  const steps = [
    step({ id: 'gate', part: 'P', kind: 'faction', text: 'Make sure you have Kindly faction with Bloodsabers', gate: { faction: 'Bloodsabers', standing: 'Kindly', text: 'Kindly' } }),
    step({ id: 'grim', part: 'P', kind: 'give', text: 'Give Lord Grimrot Dark Reaver', npc: 'Lord Grimrot', gives: [{ item: 'Dark Reaver' }] }),
    step({ id: 'kill', part: 'P', kind: 'kill', text: 'Kill Lord Grimrot', npc: 'Lord Grimrot' })
  ]
  const notes = new Map([
    ['grim', ['Find Lord Grimrot in Southern Karana - MUST BE THE LIVING VERSION!', 'Find him near the bridge']],
    ['gate', ['Note: He paths around the zone.']]
  ])
  const f = foldAdvice(steps, notes)
  const by = new Map(f.steps.map((s) => [s.id, s]))
  assert.equal(by.get('grim')?.note, 'He paths around the zone. MUST BE THE LIVING VERSION!', "the gate's line goes on the next step; a plain travel line says nothing")
  assert.equal(by.get('kill')?.note, undefined, 'said on ONE step, never on its neighbour too')
  assert.deepEqual(f.notes.get('grim'), notes.get('grim'), "the page's own lines stay for The page says")
  assert.equal(proseAdvice('Find him near the bridge'), undefined)
  assert.equal(proseAdvice('** Note: bring a light'), 'Bring a light')
})

test('two notes join with a sentence end, and words already said are not said twice', () => {
  assert.equal(joinNotes('Make sure you are keyed', 'Be quick'), 'Make sure you are keyed. Be quick')
  assert.equal(joinNotes('He attacks!', 'Be quick'), 'He attacks! Be quick')
  assert.equal(joinNotes('Be quick, he despawns', 'Be quick'), 'Be quick, he despawns')
  assert.equal(joinNotes(undefined, 'Be quick'), 'Be quick')
  // a sentence the other note holds whole is said once (the Enchanter Epic's librarian, 2026-12-10)
  assert.equal(
    joinNotes(
      'Upon turn in an aggro Enraged spectral librarian will spawn. It is strongly recommended not to kill this',
      'It is strongly recommended not to kill this, see page for details'
    ),
    'Upon turn in an aggro Enraged spectral librarian will spawn. It is strongly recommended not to kill this, see page for details'
  )
})

test("one fact in other words is said once: the note that says more stays", () => {
  // a reader's note beside the page's own tail on one step (The Fiery Avenger, The Torrid Corruptor)
  const robe = 'only the character that turned in the Phylactery can receive the Head and Robe from Miragul'
  assert.equal(joinNotes(robe, 'Only to whoever turned in the Phylactery!'), robe)
  assert.equal(joinNotes('Only to whoever turned in the Phylactery!', robe), robe)
  assert.equal(joinNotes('MUST BE THE LIVING VERSION!', 'The turn-in requires the living version.'), 'The turn-in requires the living version.')
  // a word more is news, and so is a name the other lacks, or a no the other does not say
  assert.equal(joinNotes('he will eventually despawn', 'Be quick, he will eventually despawn'), 'Be quick, he will eventually despawn')
  const fury = "will unleash the Oceanlord's fury upon those deemed 'evil' in their eyes, including your raid"
  const inte = "Inte is a Deepwater Knight of Prexus and will unleash the Oceanlord's fury upon those deemed 'evil' in their eyes"
  assert.equal(joinNotes(fury, inte), `${fury}. ${inte}`)
  assert.equal(joinNotes('Only to whoever turned in the Phylactery', 'Only to whoever turned in the Head'), 'Only to whoever turned in the Phylactery. Only to whoever turned in the Head')
  assert.equal(joinNotes('He attacks whoever hails him', 'He never attacks whoever hails him'), 'He attacks whoever hails him. He never attacks whoever hails him')
})

const REAL: QuestPackFiles = {
  details: questDetailsJson as unknown as QuestPackFiles['details'],
  items: questItemsJson as unknown as QuestPackFiles['items'],
  npcs: questNpcsJson as unknown as QuestPackFiles['npcs'],
  quests: questsJson.quests
}

const tidy = (t: string): string => t.toLowerCase().replace(/\s+([.!?,;])(?=\s|$)/g, '$1')

test('every line with nothing to link in the real files: a role, and no word lost by a split', () => {
  const full = hydrateQuestPack(REAL)
  let lines = 0
  for (const d of Object.values(full.details)) {
    for (const s of foldProse([...(d.steps ?? [])].sort((a, b) => a.order - b.order)).steps) {
      if (!isUnlinkedStep(s) && s.kind !== 'other') continue
      lines++
      const r = questLineRole(s.text)
      assert.ok(r.role === 'action' || r.role === 'advice', s.text)
      if (r.role === 'advice') {
        assert.ok(r.advice !== undefined && r.advice.length > 0, s.text)
        continue
      }
      assert.ok(r.action !== undefined && r.action.length > 0, s.text)
      assert.ok(s.text.startsWith(r.action), `the action words are the line's start: ${s.text}`)
      if (r.advice === undefined) assert.equal(r.action, s.text.trim())
      // the note drops a space before a stop ("despawn ." reads "despawn.")
      else assert.ok(tidy(s.text).includes(tidy(r.advice.slice(1))), `the note is the line's tail: ${s.text}`)
    }
  }
  assert.ok(lines > 0)
})
