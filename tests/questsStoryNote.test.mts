// Story is no step note (src/shared/quests/questStoryNote.ts, folded in by questStepRole.ts). Owner,
// 2026-12-04, on notes such as "She sends you to Nomsoe Jusagta" and "The author got no reward": "filter
// them out, but make sure our AI agents extract anything important from it." A fact the player acts on
// stays; a pointer to an NPC or place no later step names stays (it is the only pointer).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { hydrateQuestPack } from '../src/shared/quests/questPackCodec'
import type { QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { foldProse } from '../src/shared/quests/questProse'
import { foldAdvice } from '../src/shared/quests/questStepRole'
import { storyCover, storyVerdict, withoutStory } from '../src/shared/quests/questStoryNote'
import type { QuestStep } from '../src/shared/quests/types'
import { step } from './questsGraphFixtures.mts'

const cover = (...later: string[]): string => later.join(' \n ').toLowerCase()

/** [note, what the later steps say, the words kept] (the real notes of 2026-12-04) */
const CASES: [string, string, string][] = [
  // story: an NPC's reply, a pointer the next step follows, a hand-back, an event, the writer's tale
  ['She sends you to Nomsoe Jusagta', 'Agree to deliver a flask of blessed oil Nomsoe Jusagta', ''],
  ['He sends you to Rodgar', 'Ask Rodgar the Tall about treant wood', ''],
  ['She says Flynn Merrington robbed them', 'Ask Flynn Merrington about the taxes', ''],
  ['He has none, his brother Bidl holds it', 'Ask Bidl Frugrin for the lens', ''],
  ['It was stolen and he gives a Filthy Towel', 'Filthy Towel', ''],
  ['It was stolen', 'Ask Tol Nicelot about Moodoro Finharn', ''],
  ['He says more slaying is needed', 'Turn in the fourth canine', ''],
  ['He tosses the teeth into a cask and gives his thanks', '', ''],
  ['He prepares the wanted poster', 'Wanted Poster', ''],
  ['Its body turns to dust', '', ''],
  ['The author got no reward', '', ''],
  ['The Frayed Braided Grass Amulet is returned', 'Frayed Braided Grass Amulet', ''],
  ['She wants a Potion of Sorrow and 1000 gold', 'Give Jalen Goldsinger the Potion of Sorrow and 1000 gold', ''],
  ["Track Karg's loops across the tundra (narrative, not required)", '', ''],
  ['LOTS of running around and giving people stuff', '', ''],
  // the only pointer: no later step names it
  ['He sends you to Loveal S`Nez', 'Hand in the chest to Noxhil', 'He sends you to Loveal S`Nez'],
  ["He sends you to Earron Huntlan inside the Lion's Mane", "Tell Earron Huntlan 'Kwint sent me.'", "He sends you to Earron Huntlan inside the Lion's Mane"],
  ['She wants a Potion of Sorrow and 1000 gold', 'Give Gorth Bearsoul 500 gold', 'She wants a Potion of Sorrow and 1000 gold'],
  ['He asks for proof of orc deaths', 'As a wolf, hail Mooto', 'He asks for proof of orc deaths'],
  // facts a player acts on
  ['He attacks', 'He attacks', 'He attacks'],
  ['She turns on you', '', 'She turns on you'],
  ['Be quick, he will eventually despawn.', '', 'Be quick, he will eventually despawn.'],
  ['He is in the Kelethin tavern, at night only', 'Bidl Frugrin', 'He is in the Kelethin tavern, at night only'],
  ['MUST BE THE LIVING VERSION!', '', 'MUST BE THE LIVING VERSION!'],
  ['The one with charges', '', 'The one with charges'],
  ['Only to whoever turned in the Phylactery!', '', 'Only to whoever turned in the Phylactery!'],
  ['He runs west and drops a bag', 'Kill Captain Klunga', 'He runs west and drops a bag'],
  ['This makes Sir Hobble spawn', '', 'This makes Sir Hobble spawn'],
  ['All mobs will give a +5 faction per kill', '', 'All mobs will give a +5 faction per kill'],
  // a mix: the fact stays, the story goes
  ['It was stolen. He attacks!', '', 'He attacks!']
]

test('a note loses only its story: the closed shapes, nothing a later step does not say, no fact word', () => {
  for (const [note, later, kept] of CASES) assert.equal(withoutStory(note, cover(later)).kept, kept, note)
  assert.deepEqual(withoutStory('It was stolen. He attacks!', '').dropped, ['It was stolen.'])
})

test('the verdict says why: a fact word, a name no later step says, or no story shape', () => {
  assert.deepEqual(storyVerdict('He attacks', ''), { verdict: 'fact', why: 'attacks' })
  assert.deepEqual(storyVerdict('He sends you to Loveal S`Nez', ''), { verdict: 'news', why: 'pointer: loveal, s`nez' })
  assert.deepEqual(storyVerdict('The reward is a loud burp and 1 copper', ''), { verdict: 'plain' })
  assert.deepEqual(storyVerdict('The author got no reward', ''), { verdict: 'story', why: 'author' })
})

test("the cover is the steps after the line and the line's own NPC and items, never its own words", () => {
  const steps = [
    step({ id: 'j', kind: 'talk', text: 'Tell Jahnda; she sends you to Nomsoe Jusagta', npc: 'Priestess Jahnda' }),
    step({ id: 'n', kind: 'talk', text: 'Agree to deliver a flask', npc: 'Nomsoe Jusagta', zone: 'North Qeynos' })
  ]
  const c = storyCover(steps, 0)
  assert.ok(c.includes('nomsoe jusagta') && c.includes('north qeynos') && c.includes('priestess jahnda'))
  assert.equal(c.includes('tell jahnda'), false, 'never the line own words')
  assert.equal(storyCover(steps, 1).includes('jahnda'), false, 'no word of a step before it')
})

/** Jahnda's line first, whatever order the fixtures were made in. */
const jahnda = (next: QuestStep[]): QuestStep[] => [
  { ...step({ id: 'j', part: 'B', kind: 'talk', text: 'Tell Priestess Jahnda that Brother Estle needs the blessed oil; she sends you to Nomsoe Jusagta', npc: 'Priestess Jahnda' }), order: 0 },
  ...next
]
const jahndaOf = (steps: QuestStep[]): QuestStep | undefined => foldAdvice(steps).steps.find((s) => s.id === 'j')

test("a linked step's story tail is no note when the next step goes there; its words stay whole (The page says)", () => {
  const nomsoe = step({ id: 'n', part: 'B', kind: 'talk', text: 'Agree to deliver a flask of blessed oil', npc: 'Nomsoe Jusagta', receives: ['Blessed Oil Flask'] })
  const j = jahndaOf(jahnda([nomsoe]))
  assert.equal(j?.note, undefined)
  assert.equal(j?.text, 'Tell Priestess Jahnda that Brother Estle needs the blessed oil; she sends you to Nomsoe Jusagta')
  // no step goes to her: the tail is the only pointer and stays the note
  const other = step({ id: 'o', part: 'B', kind: 'give', text: 'Give the flask to Brother Estle', npc: 'Brother Estle', gives: [{ item: 'Blessed Oil Flask' }] })
  assert.equal(jahndaOf(jahnda([other]))?.note, 'She sends you to Nomsoe Jusagta')
})

test('a story line with nothing to link leaves the steps; its words go to a step page lines, not its note', () => {
  const give = step({ id: 'g', part: 'P', kind: 'give', text: 'Give Karg IceBear a Polar Bear Skin', npc: 'Karg IceBear', gives: [{ item: 'Polar Bear Skin' }], receives: ['Polar Bear Cloak'] })
  const karg = step({ id: 'k', part: 'P', kind: 'other', text: "Track Karg's loops across the tundra (narrative, not required)" })
  const f = foldAdvice([give, karg])
  assert.deepEqual(f.steps.map((s) => s.id), ['g'])
  assert.equal(f.steps[0].note, undefined)
  assert.deepEqual(f.notes.get('g'), ["Track Karg's loops across the tundra (narrative, not required)"])
})

test("an AI reading's role 'story' drops the line whatever the rules read; 'advice' and 'action' are as before", () => {
  const kill = step({ id: 'x', part: 'S', kind: 'kill', text: 'Kill the spy', npc: 'a spy', receives: ['Tome'] })
  // the data's type takes 'story' once the review's schema does; the app's read takes it now
  const line = { ...step({ id: 'l', part: 'S', kind: 'other', text: 'Run to the dock and wave at the ships' }), role: 'story' } as unknown as QuestStep
  const f = foldAdvice([kill, line])
  assert.deepEqual(f.steps.map((s) => s.id), ['x'])
  assert.equal(f.steps[0].note, undefined)
  assert.deepEqual(f.notes.get('x'), ['Run to the dock and wave at the ships'])
  const asAction = foldAdvice([kill, { ...line, role: 'action' as const }])
  assert.deepEqual(asAction.steps.map((s) => s.id), ['x', 'l'])
})

test("an act's story tail leaves its note and stays on its own page lines", () => {
  const line = step({ id: 'a', part: 'T', kind: 'other', text: 'Run to the old tower - it was stolen' })
  const end = step({ id: 'e', part: 'T', kind: 'give', text: 'Hand in the box', npc: 'Gus', gives: [{ item: 'Box' }] })
  const f = foldAdvice([line, end])
  const a = f.steps.find((s) => s.id === 'a')
  assert.equal(a?.text, 'Run to the old tower')
  assert.equal(a?.note, undefined)
  assert.deepEqual(f.notes.get('a'), ['It was stolen'])
})

const REAL: QuestPackFiles = {
  details: questDetailsJson as unknown as QuestPackFiles['details'],
  items: questItemsJson as unknown as QuestPackFiles['items'],
  npcs: questNpcsJson as unknown as QuestPackFiles['npcs'],
  quests: questsJson.quests
}

/** The folded step of a real page whose words start with `start`. */
function realStep(page: string, start: string): QuestStep {
  const d = hydrateQuestPack(REAL).details[page]
  assert.ok(d?.steps, page)
  const p = foldProse([...d.steps].sort((a, b) => a.order - b.order))
  const s = foldAdvice(p.steps, p.notes).steps.find((x) => x.text.startsWith(start))
  assert.ok(s, `${page}: ${start}`)
  return s
}

test("the real files: the owner's examples are no notes; facts and the only pointer stay", () => {
  // re-read 2026-12-04 with READER.md's story label: the reader keeps `text` to the act, a pointer becomes its own
  // step, a fact its `note`; the filter is left nothing to cut on these pages
  assert.equal(realStep('Blessed Oil Quest', 'Ask Priestess Jahnda').note, undefined)
  assert.equal(realStep('Blessed Oil Quest', 'Accept the flask delivery').npc, 'Nomsoe Jusagta', '"she sends you to Nomsoe Jusagta" is a step')
  assert.doesNotMatch(realStep('Terrorantula Quest', 'Hand the legs off Terrorantula').note ?? '', /author/)
  assert.doesNotMatch(realStep('Telescope Lenses', 'Ask Tindo Frugrin').note ?? '', /has none|brother/)
  assert.match(realStep('Telescope Lenses', 'Ask Bidl Frugrin').note ?? '', /tavern.*\bat night\b/)
  assert.deepEqual(realStep('Telescope Lenses', 'Say "Do you have a spare lens?" to Phiz Frugrin').receives, ['Filthy Towel'], '"he gives a Filthy Towel" is the Reward')
  assert.equal(realStep('Mammoth Tusks Quest', 'Ask Noxhil V`Sek what about the dead').note, 'He sends you to Loveal S`Nez')
  assert.equal(realStep('The Bloody Shank', 'Hand Bronin Higginsbot').note, 'He attacks')
  assert.equal(realStep('The Torrid Corruptor', 'Loot Pestilence Scythe').note, 'The one with charges')
  // the reader's note and the page's own tail say one fact: the fuller one stays (joinNotes, `restates`)
  assert.equal(realStep('The Fiery Avenger', "Obtain Miragul's Robe").note, 'only the character that turned in the Phylactery can receive the Head and Robe from Miragul')
})
