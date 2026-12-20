// The quest pack's three forms (src/shared/quests/questPackCodec.ts): the slim committed files, the
// full contract the loader derives from them, and the packed form the build ships. Every test over
// the real files is a property: it pins no count and no record.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import questDetailsJson from '../src/renderer/src/data/eqlegends/questDetails.json'
import questItemsJson from '../src/renderer/src/data/eqlegends/questItems.json'
import questNpcsJson from '../src/renderer/src/data/eqlegends/questNpcs.json'
import questsJson from '../src/renderer/src/data/eqlegends/quests.json'
import { hydrateQuestPack, loadQuestPack, packQuestData, unpackQuestData, usedByOf } from '../src/shared/quests/questPackCodec'
import type { QuestPackFiles } from '../src/shared/quests/questPackCodec'
import { sha1Hex, stepId, stepIdsOf, stepIdText } from '../src/shared/quests/questStepId'

const REAL: QuestPackFiles = {
  details: questDetailsJson as unknown as QuestPackFiles['details'],
  items: questItemsJson as unknown as QuestPackFiles['items'],
  npcs: questNpcsJson as unknown as QuestPackFiles['npcs'],
  quests: questsJson.quests
}

/** The packed form as a file would hold it: through JSON text and back. */
const asJson = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T

const SMALL: QuestPackFiles = {
  quests: [
    { page: 'The Hilt', requiredItems: ['Cloth Shirt', 'Old Coin'] },
    { page: 'The Blade', requiredItems: ['Old Coin'] }
  ],
  details: {
    'The Hilt': {
      pageId: 7,
      pageRev: 12,
      epic: true,
      stepsFrom: 'checklist',
      giverLoc: { y: -4.05, x: 0, z: 3 },
      sayLines: [{ npc: 'Merko', say: 'Hail, Merko', reply: '' }, { say: 'What hilt?' }, { npc: 'Merko', say: 'You can keep it.', gave: 'Give Merko the shirts.', lead: ['Follow him outside.'] }],
      keywords: ['hilt'],
      factionGates: [{ standing: 'Amiable', text: 'Amiable or better' }, { faction: 'Steel Warriors', standing: 'Kindly', text: 'Kindly' }, { faction: 'Merko Guards', standing: 'Ally', text: 'Ally or better', factionFrom: 'npc', factionNpc: 'Merko' }],
      checklist: [[1, 'The Hilt'], [2, 'Obtain 2x Cloth Shirt'], [2, 'Obtain 2x Cloth Shirt'], [2, 'Give the shirts to Merko']],
      steps: [
        { part: 'The Hilt', kind: 'get', text: 'Obtain 2x Cloth Shirt', needs: [{ item: 'Cloth Shirt', count: 2 }] },
        { part: 'The Hilt', kind: 'get', text: 'Obtain 2x Cloth Shirt', needs: [{ item: 'Cloth Shirt', count: 2 }], optional: true },
        { part: 'The Hilt', kind: 'give', text: 'Give the shirts to Merko', npc: 'Merko', zone: 'North Kaladim', loc: { y: 1, x: 2 }, gives: [{ item: 'Cloth Shirt', count: 2 }, { item: 'Silver Thread' }], receives: ['Hilt'], gate: { faction: 'Steel Warriors', standing: 'Amiable', text: 'requires Amiable', factionFrom: 'page' }, coin: '50 platinum', say: 'here', factions: [{ faction: 'Steel Warriors', up: true, amount: 10 }, { faction: 'Craknek Warriors', up: false }], warn: 'The guards attack anyone in wolf form' },
        { id: 'abcd1234', kind: 'craft', text: 'Words no checklist line holds', container: 'Forge', receives: [] },
        { kind: 'kill', text: 'Kill a rat', npc: 'a rat', factions: [{ faction: 'Steel Warriors', up: false, amount: -5, from: 'mob' }, { faction: 'Rats', up: true, from: 'mob' }], note: 'The rat is a fast runner.' },
        { kind: 'other', text: 'Make sure you are keyed to Island 4', role: 'advice' }
      ],
      handIns: [{ item: 'Cloth Shirt', count: 2 }],
      mentioned: ['Thread'],
      prereqQuests: ['The Blade', 'A Quest With No Record']
    },
    'The Blade': { pageId: 8, unsolved: true, stepsPartial: true, wikiDeleted: 'No longer in game' }
  },
  items: {
    'Cloth Shirt': {
      sources: [
        { kind: 'dropped', from: 'a rat', zone: 'North Kaladim', level: '1-2' },
        { kind: 'purchased', from: 'Merko', loc: { y: 0, x: 0 }, detail: 'by the forge', outOfEra: true },
        { kind: 'crafted', from: 'Tailoring', detail: 'trivial 21' },
        { kind: 'questReward', from: 'The Blade' },
        { kind: 'foraged', zone: 'Misty Thicket' },
        { kind: 'groundSpawn' }
      ],
      counts: { dropped: 9, questReward: 3 },
      recipe: { tradeskill: 'Tailoring', container: 'Sewing Kit', trivial: 0, ingredients: [{ item: 'Thread', count: 2 }, { item: 'Cloth' }] },
      flags: ['NO DROP']
    },
    'Old Coin': { sources: [] },
    Hilt: { sources: [], noPage: true },
    'Bunker Cell #1': { sources: [], page: 'Bunker Cell No 1', flags: ['NO DROP'] }
  },
  npcs: {
    Merko: { zones: ['North Kaladim', 'South Kaladim'], level: '30', loc: { y: 1, x: 2, z: 0 }, class: 'Warrior', factions: ['Steel Warriors'] },
    rats: { zones: ['North Kaladim'], page: 'A rat (North Kaladim)' },
    Nobody: { noPage: true },
    Bare: {}
  }
}

test('the hash is SHA-1: the standard vectors, and node:crypto on every step text of the files', () => {
  assert.equal(sha1Hex(''), 'da39a3ee5e6b4b0d3255bfef95601890afd80709')
  assert.equal(sha1Hex('abc'), 'a9993e364706816aba3e25717850c26c9cd0d89d')
  // 55, 56 and 64 bytes: the padding's three cases.
  for (const n of [55, 56, 64, 119, 120]) assert.equal(sha1Hex('a'.repeat(n)), createHash('sha1').update('a'.repeat(n)).digest('hex'), `${String(n)} bytes`)
  for (const [page, d] of Object.entries(REAL.details)) {
    for (const s of d.steps ?? []) {
      const folded = stepIdText(s.part, s.text)
      assert.match(folded, /^[a-z0-9 \n]*$/, `${page}: the folded text is one byte a char`)
      assert.equal(stepId(s.part, s.text), createHash('sha1').update(folded).digest('hex').slice(0, 8), `${page}: ${s.text}`)
    }
  }
})

test('a step id is its part and text: unchanged by a reorder or an edit elsewhere, `-2` for a repeat', () => {
  const a = { part: 'The Hilt', text: 'Obtain [Cloth Shirt] x2!' }
  const b = { text: 'Give it to Merko' }
  assert.deepEqual(stepIdsOf([a, b, a]), [stepId('The Hilt', a.text), stepId(undefined, b.text), `${stepId('The Hilt', a.text)}-2`])
  // A step that states its id keeps it, and the repeats after it are numbered as if it did not.
  assert.deepEqual(stepIdsOf([{ ...a, id: 'feedf00d' }, b, a]), ['feedf00d', stepId(undefined, b.text), `${stepId('The Hilt', a.text)}-2`])
  assert.equal(stepIdsOf([b, a])[1], stepIdsOf([a, b])[0])
  // Case, punctuation and spacing are folded away; the part is in the hash.
  assert.equal(stepId('the hilt', 'obtain  cloth shirt x2'), stepId(a.part, a.text))
  assert.notEqual(stepId('The Blade', a.text), stepId(a.part, a.text))
  assert.match(stepId(undefined, ''), /^[0-9a-f]{8}$/)
})

test('hydrate fills step order and id, derives usedBy, changes nothing else, and is idempotent', () => {
  const full = hydrateQuestPack(SMALL)
  const steps = full.details['The Hilt'].steps ?? []
  assert.deepEqual(steps.map((s) => s.order), [0, 1, 2, 3, 4, 5])
  assert.deepEqual(steps.map((s) => s.id), stepIdsOf(SMALL.details['The Hilt'].steps ?? []))
  assert.equal(steps[1].id, `${steps[0].id}-2`)
  // An id the file states is kept: the builder left it because the stored text cannot give it.
  assert.equal(steps[3].id, 'abcd1234')
  assert.equal(steps[2].id, stepId('The Hilt', 'Give the shirts to Merko'))
  // Who needs an item: required items, hand-ins, what steps hand over or say to obtain. Not what a step yields.
  assert.deepEqual(full.items['Cloth Shirt'].usedBy, ['The Hilt'])
  assert.deepEqual(full.items['Old Coin'].usedBy, ['The Blade', 'The Hilt'])
  assert.equal(full.items.Hilt.usedBy, undefined)
  assert.deepEqual(usedByOf(SMALL.quests, SMALL.details).get('Silver Thread'), ['The Hilt'])
  const { steps: _steps, ...rest } = full.details['The Hilt']
  const { steps: _slim, ...slimRest } = SMALL.details['The Hilt']
  assert.deepEqual(rest, slimRest)
  assert.deepEqual(full.npcs, SMALL.npcs)
  assert.deepEqual(hydrateQuestPack({ ...full, quests: SMALL.quests }), full)
  // The input is not written to.
  assert.ok(!('id' in (SMALL.details['The Hilt'].steps ?? [])[0]))
})

test('the packed form round-trips every field of a small pack, through JSON text', () => {
  const packed = asJson(packQuestData(SMALL))
  assert.deepEqual(unpackQuestData(packed), hydrateQuestPack(SMALL))
  assert.deepEqual([packed.details.v, packed.details.k, packed.items.k, packed.npcs.k], [1, 'details', 'items', 'npcs'])
  // Every name once; a step that is a checklist line holds the line's position, not its words.
  assert.equal(packed.details.items.filter((n) => n === 'Cloth Shirt').length, 1)
  const text = JSON.stringify(packed.details)
  assert.equal(text.split('Give the shirts to Merko').length - 1, 1)
  assert.equal(text.split('Words no checklist line holds').length - 1, 1)
  assert.ok(!text.includes('"kind"') && !text.includes('"text"'), 'no property names in the records')
  // a step's faction changes and warn have their own slots: nothing rides in extras
  const tuples = JSON.stringify(packed.details.d)
  assert.ok(!tuples.includes('"factions"') && !tuples.includes('"warn"') && !tuples.includes('"from"') && !tuples.includes('"note"') && !tuples.includes('"role"'), 'factions, warn, note and role are packed, not carried by name')
  assert.ok(!JSON.stringify(packed.items).includes('"page"'), 'an item page is packed, not carried by name')
  assert.ok(!JSON.stringify(packed.npcs).includes('"page"'), 'an NPC page is packed, not carried by name')
  assert.ok(!tuples.includes('"wikiDeleted"') && tuples.includes('"No longer in game"'), 'the {{Delete}} reason has its own slot')
  assert.equal(unpackQuestData(packed).details['The Blade'].wikiDeleted, 'No longer in game')
})

test('the round trip over the real files: unpack(pack(x)) is hydrate(x)', () => {
  const full = hydrateQuestPack(REAL)
  const packed = asJson(packQuestData(REAL))
  const back = unpackQuestData(packed)
  assert.deepEqual(Object.keys(back.details), Object.keys(full.details))
  assert.deepEqual(back.details, full.details)
  assert.deepEqual(back.items, full.items)
  assert.deepEqual(back.npcs, full.npcs)
  // What packing is for: well under the plain files, with no compression.
  const bytes = (value: unknown): number => Buffer.byteLength(JSON.stringify(value))
  const plain = bytes(REAL.details) + bytes(REAL.items) + bytes(REAL.npcs)
  const shipped = bytes(packed.details) + bytes(packed.items) + bytes(packed.npcs)
  assert.ok(shipped < plain * 0.6, `packed ${String(shipped)} bytes of ${String(plain)} plain`)
})

test('loadQuestPack takes each file packed or plain, and gives the same indexes', () => {
  const full = hydrateQuestPack(SMALL)
  const packed = asJson(packQuestData(SMALL))
  const { quests } = SMALL
  assert.deepEqual(loadQuestPack({ details: SMALL.details, items: SMALL.items, npcs: SMALL.npcs, quests }), full)
  assert.deepEqual(loadQuestPack({ details: packed.details, items: packed.items, npcs: packed.npcs, quests }), full)
  assert.deepEqual(loadQuestPack({ details: packed.details, items: SMALL.items, npcs: packed.npcs, quests }), full)
  // Already full (a second load, a fixture with ids): the same again.
  assert.deepEqual(loadQuestPack({ ...full, quests }), full)
  // A pack this build does not know is refused, not half-read.
  assert.throws(() => loadQuestPack({ details: { ...packed.details, v: 2 }, items: SMALL.items, npcs: SMALL.npcs, quests }), /version 2/)
})

test('a field the codec has no slot for rides along by name', () => {
  const files = asJson(SMALL) as QuestPackFiles & { details: Record<string, Record<string, unknown>> }
  const hilt = files.details['The Hilt'] as { steps: Record<string, unknown>[] } & Record<string, unknown>
  hilt.laterField = { a: [1, 2] }
  hilt.steps[2].alt = ['OR do this']
  ;(files.items['Old Coin'] as Record<string, unknown>).weight = 0.1
  ;(files.npcs.Bare as Record<string, unknown>).race = 'Dwarf'
  const back = unpackQuestData(asJson(packQuestData(files)))
  assert.deepEqual(back, hydrateQuestPack(files))
  assert.deepEqual((back.details['The Hilt'] as Record<string, unknown>).laterField, { a: [1, 2] })
  assert.deepEqual(((back.details['The Hilt'].steps ?? [])[2] as unknown as Record<string, unknown>).alt, ['OR do this'])
})
