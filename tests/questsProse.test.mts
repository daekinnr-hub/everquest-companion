// Prose is not a step. Found by the review (2026-12-02): 136 prose nodes, and on 22 quests the first
// Next tile was a prose line ("Do: Note: If you are in a group...").

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import { questNodeTitle } from '../src/shared/quests/questGraphView'
import { questNextSteps } from '../src/shared/quests/questNext'
import { foldProse } from '../src/shared/quests/questProse'
import { shortTitle } from '../src/shared/quests/questText'
import { detailWith, entry, input, items, npcs, step } from './questsGraphFixtures.mts'

const LONG = 'Quest for the Soulfire first, ending with the Paladin turning in all four parts to Brother Hayle in Splitpaw'

const steps = [
  step({ id: 'note', part: 'A', kind: 'other', text: 'Note: If you are in a group, everyone must hail him.' }),
  step({ id: 'go', part: 'A', kind: 'travel', text: 'Go to Merko in West Freeport', npc: 'Merko Quetalis', zone: 'West Freeport' }),
  step({ id: 'give', part: 'A', kind: 'give', text: 'Give the sac', gives: [{ item: 'A Spider Venom Sac' }], receives: ['Token'] }),
  step({ id: 'prose', part: 'B', kind: 'other', text: LONG }),
  step({ id: 'end', part: 'B', kind: 'give', text: 'Final', npc: 'Gus', gives: [{ item: 'Token' }], receives: ['Hat'] })
]
const q = entry('Prosy', { giver: 'Gus', rewards: [{ name: 'Hat' }] })

test('a Note line and a travel line with an NPC draw no node; they ride on the next step', () => {
  const f = foldProse(steps)
  assert.deepEqual(f.steps.map((s) => s.id), ['give', 'prose', 'end'])
  assert.equal(f.steps[0].npc, 'Merko Quetalis')
  assert.equal(f.steps[0].zone, 'West Freeport')
  assert.deepEqual(f.notes.get('give'), ['Note: If you are in a group, everyone must hail him.', 'Go to Merko in West Freeport'])
  const g = buildQuestGraph(input([q], { details: { Prosy: detailWith(steps) } }))
  assert.ok(!g.nodes.some((n) => n.text?.startsWith('Note:')))
  const token = must(g.byKey, 'i:token')
  assert.equal(token.npc, 'Merko Quetalis')
  assert.equal(token.notes?.length, 2)
})

test('a free-text step ranks below every item, kill and hand-in; a long line is cut on the node, whole in its title', () => {
  const g = buildQuestGraph(input([q], { details: { Prosy: detailWith(steps) } }))
  const tiles = questNextSteps(g, { items, npcs }, 5)
  assert.notEqual(tiles[0].label, 'Do')
  const prose = g.nodes.find((n) => n.kind === 'other')!
  assert.ok(prose.lines[1].length <= 48, prose.lines[1])
  assert.ok(prose.lines[1].endsWith('…'))
  assert.ok(questNodeTitle(prose).includes(LONG))
  assert.equal(shortTitle('Short line'), 'Short line')
  assert.equal(shortTitle('one two three four five six', 15), 'one two three…')
})

// 2026-12-15: 86 step notes on 39 quests were on no node, so neither view said them (Odus Pearls, The Summoning of
// Fright, Escort the Cargo Clockwork, Magic Elixir for the Warriors among them). A step's own note and danger reach a
// drawn node whatever folds the step away.
test("a folded or node-less step's own note and danger are said on a node", () => {
  const marked = [
    // a needs-only line draws no node: its note goes on the item's leaf
    step({ id: 'pearl', part: 'W', kind: 'get', text: 'Obtain Pearl of Odus', needs: [{ item: 'Pearl of Odus' }], note: 'They are guarded by level 8 a sand shark.' }),
    step({ id: 'bag', part: 'W', kind: 'give', text: 'Give the pearl', npc: 'Weligon Steelherder', gives: [{ item: 'Pearl of Odus' }], receives: ['Full Bag of Pearls'] }),
    // a travel line naming its NPC folds into the next step: its note and danger ride along
    step({ id: 'walk', part: 'W', kind: 'travel', text: 'Follow Snowflake to the North Tower', npc: 'Megan', zone: 'Everfrost Peaks', note: 'If Megan is not there, wait for her return.', warn: 'orcs attack her' }),
    step({ id: 'megan', part: 'W', kind: 'give', text: 'Give Megan the bag', npc: 'Megan', gives: [{ item: 'Full Bag of Pearls' }], receives: ['Empty Bottle'] }),
    // a faction gate's node is shared: its note goes on the next step of its part
    step({ id: 'con', part: 'W', kind: 'faction', text: 'Con Teydar indifferent', gate: { faction: 'Dismal Rage', standing: 'Indifferent', text: 'indifferent' }, warn: 'DO NOT HAND IN ITEMS W/O indifferent status' }),
    step({ id: 'end', part: 'W', kind: 'give', text: 'Give Teydar the bottle', npc: 'Teydar', gives: [{ item: 'Empty Bottle' }], receives: ['Robe'] })
  ]
  const f = foldProse(marked)
  const megan = f.steps.find((s) => s.id === 'megan')
  assert.equal(megan?.note, 'If Megan is not there, wait for her return.')
  assert.equal(megan?.warn, 'orcs attack her')
  const q = entry('Marked', { giver: 'Teydar', rewards: [{ name: 'Robe' }] })
  const g = buildQuestGraph(input([q], { details: { Marked: detailWith(marked) } }))
  assert.equal(must(g.byKey, 'i:pearl of odus').note, 'They are guarded by level 8 a sand shark.')
  const handIn = g.nodes.find((n) => n.step?.id === 'megan')
  assert.equal(handIn?.note, 'If Megan is not there, wait for her return.')
  assert.equal(handIn?.warn, 'orcs attack her')
  assert.equal(g.nodes.find((n) => n.step?.id === 'end')?.warn, 'DO NOT HAND IN ITEMS W/O indifferent status')
  assert.equal(g.nodes.find((n) => n.kind === 'gate')?.warn, undefined)
})

test("an advice line's own note goes with its words onto the step it rides on", () => {
  const lines = [
    step({ id: 'kill', part: 'B', kind: 'kill', text: 'Kill A Sarnak revealer', npc: 'A Sarnak revealer', receives: ['Farsight Crystal'] }),
    step({ id: 'camp', part: 'B', kind: 'other', role: 'advice', text: 'Do a camp check at the Sarnak Fort', note: 'Sarnak Fort is a heavily camped location' }),
    step({ id: 'end', part: 'B', kind: 'give', text: 'Give the crystal', npc: 'Shrub', gives: [{ item: 'Farsight Crystal' }], receives: ['Scroll'] })
  ]
  const q = entry('Advised', { giver: 'Shrub', rewards: [{ name: 'Scroll' }] })
  const g = buildQuestGraph(input([q], { details: { Advised: detailWith(lines) } }))
  const note = g.nodes.find((n) => n.step?.id === 'kill')?.note ?? ''
  assert.ok(note.includes('Do a camp check at the Sarnak Fort'), note)
  assert.ok(note.includes('Sarnak Fort is a heavily camped location'), note)
})
