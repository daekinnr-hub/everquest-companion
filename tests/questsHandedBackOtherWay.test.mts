// An earlier hand-in of X counts as X's producer when X is handed in again (questStepTree.ts Walker.handedBack: the
// Burning Soul goes to Grimrot, comes back, goes to Luxio). A hand-in worded as another way ("Or give the Field Supplies
// to the Human Mercenary") is an alternative, not a run: it never hands X back to a later step, and an alternative
// hand-in never takes X back from the one before it (Field Supplies Quest, Muffin Quests: "any of the Mercenaries",
// "any of the Innkeepers" were drawn as a chain of 6 and 16 hand-ins).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import { detailWith, entry, input, step } from './questsGraphFixtures.mts'

const SUPPLIES = 'Field Supplies'

test('"Or give" hand-ins of one item are no chain: each takes it from the giver', () => {
  const steps = [
    step({ id: 'talk', kind: 'talk', text: 'Say I am interested to Noble Helssen', npc: 'Noble Helssen', receives: [SUPPLIES] }),
    step({ id: 'm1', kind: 'give', text: 'Or give the Field Supplies to the Human Mercenary', npc: 'Human Mercenary', gives: [{ item: SUPPLIES }] }),
    step({ id: 'm2', kind: 'give', text: 'Or give the Field Supplies to the Troll Mercenary', npc: 'Troll Mercenary', gives: [{ item: SUPPLIES }] }),
    step({ id: 'main', kind: 'give', text: 'Give the Field Supplies to a barbarian mercenary', npc: 'Barbarian Mercenary', gives: [{ item: SUPPLIES }] })
  ]
  const q = entry('Supplies', { giver: 'Noble Helssen' })
  const g = buildQuestGraph(input([q], { details: { Supplies: detailWith(steps) }, items: {} }))
  const kids = (key: string): string[] => must(g.byKey, key).kids
  // no alternative hangs under another one
  assert.ok(!kids('s:Supplies:m2').includes('s:Supplies:m1'), kids('s:Supplies:m2').join(', '))
  for (const k of ['s:Supplies:m1', 's:Supplies:m2']) assert.ok(kids(k).includes('i:field supplies'), `${k}: ${kids(k).join(', ')}`)
  // one pack of supplies: the other ways take no copy of their own
  assert.equal(must(g.byKey, 'i:field supplies').need, 1)
})

test('"Or give" after the plain hand-in takes nothing back from it: one copy, another way (The Painting\'s Boat Beacon)', () => {
  const steps = [
    step({ id: 'craft', kind: 'craft', text: 'Make Boat Beacon', receives: ['Boat Beacon'] }),
    step({ id: 'pal', kind: 'give', text: 'Turn the Boat Beacon in to Palatos Kynarn', npc: 'Palatos Kynarn', gives: [{ item: 'Boat Beacon' }] }),
    step({ id: 'len', kind: 'give', text: 'Or turn the Boat Beacon in to Lenka Stoutheart', npc: 'Lenka Stoutheart', gives: [{ item: 'Boat Beacon' }], receives: ["Ak`Anon's Portrait"], optional: true }),
    step({ id: 'port', kind: 'give', text: "Turn Ak`Anon's Portrait over to Palatos Kynarn", npc: 'Palatos Kynarn', gives: [{ item: "Ak`Anon's Portrait" }], optional: true })
  ]
  const q = entry('Beacon', { giver: 'Palatos Kynarn' })
  const g = buildQuestGraph(input([q], { details: { Beacon: detailWith(steps) }, items: {} }))
  const lenka = g.nodes.find((n) => n.npc === 'Lenka Stoutheart')
  assert.ok(lenka)
  assert.ok(!lenka.kids.some((k) => must(g.byKey, k).npc === 'Palatos Kynarn'), lenka.kids.join(', '))
  assert.ok(lenka.kids.includes('i:boat beacon'), lenka.kids.join(', '))
  assert.equal(must(g.byKey, 'i:boat beacon').need, 1)
})

test('a plain hand-in after a hand-in of the same item still takes it back from it (Burning Soul)', () => {
  const steps = [
    step({ id: 'k', kind: 'kill', text: 'Kill Hayle', npc: 'Brother Hayle', receives: ['Burning Soul of the Pious'] }),
    step({ id: 'grim', kind: 'give', text: 'Give the soul to Grimrot', npc: 'Lord Grimrot', gives: [{ item: 'Burning Soul of the Pious' }] }),
    step({ id: 'lux', kind: 'give', text: 'Give the soul to Luxio', npc: 'Luxio Nulsis', gives: [{ item: 'Burning Soul of the Pious' }] })
  ]
  const q = entry('Souls', { giver: 'Luxio Nulsis', rewards: [{ name: 'Torrid Corruptor' }] })
  const g = buildQuestGraph(input([q], { details: { Souls: detailWith(steps) }, items: {} }))
  assert.ok(must(g.byKey, 'r:Souls').kids.includes('s:Souls:grim'))
})
