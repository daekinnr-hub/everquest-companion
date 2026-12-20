// Action lines take their page place; advice lines are no steps (questStepTree.ts chainLoose,
// questStepRole.ts). Owner 2026-12-03, The Torrid Corruptor: five "Step" boxes hung on the final hand-in
// to Luxio Nulsis ("what is all this nonsense?"; "the app only needs to show ACTION items to users").

import { test } from 'node:test'
import assert from 'node:assert/strict'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import { questStepCount } from '../src/shared/quests/questGraphView'
import { hydrateQuestPack } from '../src/shared/quests/questPackCodec'
import type { QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { foldProse } from '../src/shared/quests/questProse'
import { foldAdvice } from '../src/shared/quests/questStepRole'
import { stepNodeKind } from '../src/shared/quests/questTemplate'
import { questShortcutFolded } from '../src/shared/quests/questShortcut'
import { questFoldSwap } from '../src/shared/quests/questSwap'
import type { QuestEntry } from '../src/shared/types'
import { detailWith, entry, input, step } from './questsGraphFixtures.mts'

const Q = 'Corruptor'
const steps = [
  step({ id: 'lead', part: 'Pious', kind: 'other', text: 'Quest for the Soulfire first, ending with...' }),
  step({ id: 'hayle', part: 'Pious', kind: 'kill', text: 'Kill Hayle for the Soul', npc: 'Brother Hayle', receives: ['Soul of the Pious'] }),
  step({ id: 'click', part: 'Pious', kind: 'other', text: 'Right-click the Soul of the Pious to get the text.' }),
  // "the clicked Soul": the page makes the read above required, so it stays an action line (questReadFold)
  step({ id: 'grim', part: 'Scythe', kind: 'give', text: 'Give Lord Grimrot the clicked Soul of the Pious', npc: 'Lord Grimrot', gives: [{ item: 'Soul of the Pious' }] }),
  step({ id: 'back', part: 'Scythe', kind: 'other', text: 'Right-click the Soul he hands you back - make sure it has no text; if it does, your turn-in did not work !' }),
  step({ id: 'kgrim', part: 'Scythe', kind: 'kill', text: 'Kill Lord Grimrot', npc: 'Lord Grimrot' }),
  step({ id: 'scythe', part: 'Scythe', kind: 'loot', text: 'Loot Pestilence Scythe', receives: ['Pestilence Scythe'] }),
  step({ id: 'keyed', part: 'Virtuous', kind: 'other', text: 'Make sure you are keyed up to Island 4' }),
  step({ id: 'dason', part: 'Virtuous', kind: 'give', text: 'Give Dason 500pp to spawn Inte Akera', npc: 'Dason Goldblade', coin: '500 platinum' }),
  step({ id: 'invis', part: 'Virtuous', kind: 'other', text: 'Invis and run up to the Windmill on Island 4' }),
  step({ id: 'inte', part: 'Virtuous', kind: 'kill', text: 'Kill Inte Akera', npc: 'Inte Akera', receives: ['Soul of the Virtuous'] }),
  step({ id: 'clickv', part: 'Virtuous', kind: 'other', text: 'Right-click the Soul of the Virtuous to get the text.' }),
  step({ id: 'luxio', part: 'Final', kind: 'give', text: 'Give Luxio the souls, the clicked Soul of the Virtuous too', npc: 'Luxio Nulsis', gives: [{ item: 'Soul of the Pious' }, { item: 'Soul of the Virtuous' }, { item: 'Pestilence Scythe' }], receives: ['Torrid Corruptor'] })
]
const q = entry(Q, { giver: 'Luxio Nulsis', rewards: [{ name: 'Torrid Corruptor' }] })
const graph = (s = steps) => buildQuestGraph(input([q], { details: { [Q]: detailWith(s) } }))
const key = (id: string): string => 's:' + Q + ':' + id
const parentsOf = (g: ReturnType<typeof graph>, k: string): string[] => must(g.byKey, k).parents

test('no line with nothing to link hangs on the final hand-in when its part has a step to sit by', () => {
  const g = graph()
  const root = must(g.byKey, 'r:' + Q)
  const plain = root.kids.filter((k) => g.byKey.get(k)?.kind === 'other')
  // the only plain step left on the root is the one after the root's own input (beside "Kill Inte Akera")
  assert.deepEqual(plain, [key('clickv')])
})

test('an action line sits after the step before it and before the next one of its part', () => {
  const g = graph()
  // a loose step right before an action line feeds it; the line feeds the next real step
  assert.deepEqual(parentsOf(g, key('dason')), [key('invis')])
  assert.deepEqual(parentsOf(g, key('invis')), ['i:soul of the virtuous'])
  // after the last real step of its part: beside it, under what it feeds
  assert.deepEqual(parentsOf(g, key('click')), [key('grim')])
  assert.ok(must(g.byKey, key('grim')).kids.includes('i:soul of the pious'))
  // "Kill Lord Grimrot", then "Loot Pestilence Scythe" naming no NPC: the loot is that kill's
  assert.deepEqual(parentsOf(g, key('kgrim')), ['i:pestilence scythe'])
  // the kill waits on the hand-in to the same NPC just before it (owner 2026-12-05, linkGiveThenKill)
  assert.ok(must(g.byKey, key('kgrim')).kids.includes(key('grim')))
})

test('an advice line is no step: its words are the quiet note of a step beside it, and the counts follow', () => {
  const g = graph()
  assert.equal(g.byKey.has(key('keyed')), false)
  assert.equal(g.byKey.has(key('lead')), false)
  assert.equal(must(g.byKey, key('dason')).note, 'Make sure you are keyed up to Island 4')
  assert.equal(must(g.byKey, 'i:soul of the pious').note, 'Quest for the Soulfire first, ending with...')
  // the hand-back check only reads the item: the note of the hand-in that handed it back (owner 2026-12-05)
  assert.equal(g.byKey.has(key('back')), false)
  assert.equal(must(g.byKey, key('grim')).note, 'Right-click the Soul he hands you back - make sure it has no text; if it does, your turn-in did not work!')
  // "N of M steps done" counts nodes: the three advice lines are not among them
  assert.equal(questStepCount(g).total, g.nodes.length)
  assert.equal(g.nodes.filter((n) => n.kind === 'other').length, 3)
  assert.ok(!g.nodes.some((n) => n.text?.startsWith('Make sure')))
})

test('a run of action lines are siblings before the next real step, never a chain (a list of names is any order)', () => {
  const run = [
    step({ id: 'a', part: 'Kills', kind: 'other', text: 'Priest Grenk - roams in the Wakening Land. 24h Respawn' }),
    step({ id: 'b', part: 'Kills', kind: 'other', text: 'Priest Bjek' }),
    step({ id: 'c', part: 'Kills', kind: 'other', text: 'Priest Delar' }),
    step({ id: 'end', part: 'Kills', kind: 'give', text: 'Hand in the heads', npc: 'Gus', receives: ['Gloves'] })
  ]
  const g = buildQuestGraph(input([entry('Run', { rewards: [{ name: 'Gloves' }] })], { details: { Run: detailWith(run) } }))
  assert.deepEqual(must(g.byKey, 'r:Run').kids, ['s:Run:a', 's:Run:b', 's:Run:c'])
  assert.equal(must(g.byKey, 's:Run:a').text, 'Priest Grenk')
  assert.equal(must(g.byKey, 's:Run:a').note, 'Roams in the Wakening Land. 24h Respawn')
})

const REAL: QuestPackFiles = {
  details: questDetailsJson as unknown as QuestPackFiles['details'],
  items: questItemsJson as unknown as QuestPackFiles['items'],
  npcs: questNpcsJson as unknown as QuestPackFiles['npcs'],
  quests: questsJson.quests
}

test('the real files: every step that draws a node is still in its quest graph (a page place never drops a step)', () => {
  const full = hydrateQuestPack(REAL)
  const cat = new Map<string, QuestEntry>(REAL.quests.map((x) => [x.page, x as QuestEntry]))
  let checked = 0
  for (const quest of cat.values()) {
    const d = full.details[quest.page]
    if (!d?.steps?.length) continue
    const g = buildQuestGraph({ quests: [quest], catalog: (p) => cat.get(p), details: full.details, items: full.items, npcs: full.npcs, options: { fanOut: 1000, everyWay: true } })
    const drawn = new Set(g.nodes.flatMap((n) => (n.step ? [n.step.id] : [])))
    const folded = foldAdvice(foldProse([...d.steps].sort((a, b) => a.order - b.order)).steps).steps
    // a swap's two combines are a note on the last step, not steps (questSwap.ts)
    const kept = questFoldSwap(folded)?.steps ?? folded
    // a heading's kill written out in its own part is the heading's shortcut node (questShortcut.ts `writtenKills`)
    const asShortcut = questShortcutFolded(d.steps)
    for (const s of kept) {
      if (asShortcut.has(s.id)) {
        assert.ok(g.nodes.some((n) => n.step?.id.endsWith('~or') === true), `${quest.page}: "${s.text}" has no shortcut node`)
        continue
      }
      const kind = stepNodeKind(s)
      if (kind === null || kind === 'gate') continue
      checked++
      assert.ok(drawn.has(s.id), `${quest.page}: "${s.text}" has no node`)
    }
  }
  assert.ok(checked > 0)
})
