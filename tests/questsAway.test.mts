// Held is not "in hand" (owner, 2026-12-08, on Ancient Sword Blade's "TURN IN · 3 OF 3 IN HAND" and "Ready" while the
// game's Find Item window showed Block of Permafrost in Bank 4-6: "this is lying!!!! It's not in my hand it's in my
// bank!!!! fix it!!!!", then "make it like YELLOW with IN bank or something"). The held count is split by where
// (shared/quests/questAway.ts over the per-storage WhereIndex): on you, or in the bank / hoard / collection.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildQuestGraph, must } from '../src/shared/quests/questGraph'
import { questAwayOf, questAwayWords } from '../src/shared/quests/questAway'
import { questFocus } from '../src/shared/quests/questFocus'
import { questInHand, questTakesLines } from '../src/shared/quests/questTakes'
import { questNextSteps } from '../src/shared/quests/questNext'
import { questOverlayRows } from '../src/shared/quests/questOverlay'
import { sameGraphEvidence, graphEvidenceRead } from '../src/shared/quests/questGraphReuse'
import type { WhereEntry, WhereIndex } from '../src/shared/outputs/heldWhere'
import { EMPTY_QUEST_EVIDENCE, type QuestEvidence } from '../src/shared/quests/types'
import { detailWith, entry, input, step } from './questsGraphFixtures.mts'

const Q = 'Ancient Sword Blade'
const steps = [
  step({ id: 'perma', part: 'Blade', kind: 'loot', text: 'Loot a Block of Permafrost', receives: ['Block of Permafrost'] }),
  step({ id: 'keg', part: 'Blade', kind: 'buy', text: 'Buy a Keg of Vox Tail Ale', receives: ['Keg of Vox Tail Ale'] }),
  step({ id: 'reb', part: 'Blade', kind: 'buy', text: 'Buy two Rebreathers', receives: ['Rebreather'] }),
  step({
    id: 'denken',
    part: 'Blade',
    kind: 'give',
    text: 'Turn in to Denken Strongpick',
    npc: 'Denken Strongpick',
    gives: [{ item: 'Block of Permafrost' }, { item: 'Keg of Vox Tail Ale' }, { item: 'Rebreather', count: 2 }],
    receives: ['Ancient Sword Blade']
  })
]
const q = entry(Q, { rewards: [{ name: 'Ancient Sword Blade' }] })
const HELD = { 'block of permafrost': 1, 'keg of vox tail ale': 1, rebreather: 2 }
const AT = Date.UTC(2026, 11, 8, 20, 12)

/** A where index: each item's storages, as the Quests tab builds it from the export's per-storage counts. */
function where(rows: Record<string, [WhereEntry['storage'], number][]>): WhereIndex {
  return new Map(Object.entries(rows).map(([k, list]) => [k, list.map(([storage, count]) => ({ storage, count, at: AT }))]))
}

function evidence(w: WhereIndex): QuestEvidence {
  return { ...EMPTY_QUEST_EVIDENCE, held: HELD, inventory: { counted: true, only: true, at: AT, counts: HELD, where: w } }
}

const build = (w: WhereIndex) => buildQuestGraph(input([q], { details: { [Q]: detailWith(steps) }, evidence: evidence(w) }))
const HAND = `r:${Q}`
const ctxOf = (g: ReturnType<typeof build>) => ({ byKey: g.byKey, standings: {} })

const ALL_ON_YOU = where({ 'block of permafrost': [['carried', 1]], 'keg of vox tail ale': [['carried', 1]], rebreather: [['carried', 2]] })
const PERMA_IN_BANK = where({ 'block of permafrost': [['bank', 1]], 'keg of vox tail ale': [['carried', 1]], rebreather: [['carried', 2]] })

test('Ancient Sword Blade, Block of Permafrost in Bank 4-6: not "3 of 3 in hand" and not Ready', () => {
  const g = build(PERMA_IN_BANK)
  const n = must(g.byKey, HAND)
  assert.equal(n.state, 'ready', 'the graph still knows every input is held')
  assert.equal(n.fetch, 'bank')
  assert.deepEqual(must(g.byKey, 'i:block of permafrost').away, { place: 'bank', count: 1, at: AT })
  assert.equal(questInHand(n), '2 of 3 in hand · 1 in bank')
  assert.deepEqual(questTakesLines(n), ['Takes, 2 of 3 in hand · 1 in bank:', '▲ In bank: Block of Permafrost', '✓ Keg of Vox Tail Ale', '✓ Rebreather ×2'])
  const f = questFocus(n, ctxOf(g))
  assert.equal(f.inHand, '2 of 3 in hand · 1 in bank')
  assert.equal(f.status.tone, 'fetch')
  assert.equal(f.status.text, 'Get from bank first: Block of Permafrost')
  const perma = f.inputs.find((i) => i.item === 'Block of Permafrost')
  assert.equal(perma?.away?.place, 'bank')
  assert.equal(perma?.tally, '1 of 1')
  assert.equal(f.inputs.find((i) => i.item === 'Keg of Vox Tail Ale')?.away, undefined)
  // the get step itself: its place, never "In hand"
  const own = questFocus(must(g.byKey, 'i:block of permafrost'), ctxOf(g))
  assert.equal(own.status.tone, 'fetch')
  assert.equal(own.status.text, 'In bank: take it out of the bank')
})

test('the hover says the counts are as of the export, since bags change between exports', () => {
  const a = questAwayOf('block of permafrost', 1, 1, PERMA_IN_BANK)
  assert.ok(a !== undefined)
  assert.equal(questAwayWords(a, () => 'Dec 8, 20:12'), 'in bank: take it out of the bank (as of your inventory export, Dec 8, 20:12: bags change between exports)')
})

test('the overlay row and the Next tile say "get from bank first", ranked after the truly ready', () => {
  const g = build(PERMA_IN_BANK)
  const row = questOverlayRows({ graph: g, standings: {}, ticks: {}, full: false, loading: false, npcs: {}, recent: [] }).find((r) => r.key === HAND)
  assert.equal(row?.state, 'ready')
  assert.equal(row?.fetch, 'Get from bank first: Block of Permafrost')
  assert.equal(row?.inHand, '2 of 3 in hand · 1 in bank')
  assert.deepEqual(row?.focus?.inputs.find((i) => i.label.startsWith('Block of Permafrost'))?.away, 'In bank')
  const tile = questNextSteps(g, { items: {}, npcs: {} }).find((t) => t.key === HAND)
  assert.equal(tile?.fetch, 'Get from bank first: Block of Permafrost')
  assert.equal(tile?.rank, 0.25)
})

test('everything on you: Ready, "3 of 3 in hand", no yellow anywhere', () => {
  const g = build(ALL_ON_YOU)
  const n = must(g.byKey, HAND)
  assert.equal(n.fetch, undefined)
  assert.equal(questInHand(n), '3 of 3 in hand')
  const f = questFocus(n, ctxOf(g))
  assert.equal(f.status.tone, 'ready')
  assert.equal(f.status.text, 'Ready')
  assert.ok(f.inputs.every((i) => i.away === undefined))
  assert.equal(questFocus(must(g.byKey, 'i:block of permafrost'), ctxOf(g)).status.text, 'In hand')
})

test('one Rebreather on you and one in the shared bank: the pair is not on you', () => {
  const g = build(where({ 'block of permafrost': [['carried', 1]], 'keg of vox tail ale': [['carried', 1]], rebreather: [['carried', 1], ['sharedBank', 1]] }))
  assert.deepEqual(must(g.byKey, 'i:rebreather').away, { place: 'sharedBank', count: 1, of: 2, at: AT })
  // the step takes two: the words name how many are stored (owner 2026-12-10)
  assert.equal(questAwayWords({ place: 'sharedBank', count: 1, of: 2 }), '1 in shared bank: take 1 out of the shared bank')
  assert.equal(questInHand(must(g.byKey, HAND)), '2 of 3 in hand · 1 in shared bank')
  assert.equal(questFocus(must(g.byKey, HAND), ctxOf(g)).status.text, 'Get from shared bank first: Rebreather')
})

test('an item only in the collection book: "Take out of collection first"', () => {
  const g = build(where({ 'block of permafrost': [['carried', 1]], 'keg of vox tail ale': [['collection', 1]], rebreather: [['carried', 2]] }))
  const keg = must(g.byKey, 'i:keg of vox tail ale')
  assert.equal(keg.away?.place, 'collection')
  assert.equal(questInHand(must(g.byKey, HAND)), '2 of 3 in hand · 1 in collection')
  const f = questFocus(must(g.byKey, HAND), ctxOf(g))
  assert.equal(f.status.tone, 'fetch')
  assert.equal(f.status.text, 'Take out of collection first: Keg of Vox Tail Ale')
  // a collected piece has no export time to quote
  assert.ok(keg.away !== undefined)
  assert.equal(questAwayWords(keg.away, () => 'x'), 'in collection: take it out of the collection window')
})

test('a missing input still reads Can\'t yet: the stored one never hides it', () => {
  const g = buildQuestGraph(input([q], { details: { [Q]: detailWith(steps) }, evidence: { ...evidence(PERMA_IN_BANK), held: { 'block of permafrost': 1, rebreather: 2 } } }))
  const n = must(g.byKey, HAND)
  assert.equal(n.state, 'todo')
  assert.equal(n.fetch, undefined)
  const f = questFocus(n, ctxOf(g))
  assert.equal(f.status.tone, 'blocked')
  assert.equal(questInHand(n), '1 of 3 in hand · 1 in bank')
})

test('no export says where (log only): held counts as on you, as before', () => {
  const g = buildQuestGraph(input([q], { details: { [Q]: detailWith(steps) }, evidence: { ...EMPTY_QUEST_EVIDENCE, held: HELD } }))
  assert.equal(must(g.byKey, HAND).fetch, undefined)
  assert.equal(questInHand(must(g.byKey, HAND)), '3 of 3 in hand')
})

test('a copy looted after the export is on you: held 2, one in the bank, need 1', () => {
  assert.equal(questAwayOf('block of permafrost', 2, 1, PERMA_IN_BANK), undefined)
})

test('a graph is rebuilt when only the storages moved (bank to bags, same held count)', () => {
  const g = build(PERMA_IN_BANK)
  const read = graphEvidenceRead(g, evidence(PERMA_IN_BANK), (s) => s.toLowerCase())
  const same = evidence(PERMA_IN_BANK)
  assert.equal(sameGraphEvidence(read, { ...same, handIns: read.handIns, standings: read.standings, inventory: { ...same.inventory, counted: true, counts: HELD, where: read.where } }), true)
  assert.equal(sameGraphEvidence(read, { ...same, handIns: read.handIns, standings: read.standings, inventory: { counted: true, counts: HELD, where: ALL_ON_YOU } }), false)
})

test('an item only on the Equipment key ring is not in hand: yellow "On key ring: take it out" and not Ready, like the bank (owner, 2026-12-08)', async () => {
  const { parseInventoryDump } = await import('../src/main/outputs/inventoryParse.ts')
  const { countsByStorage, mergeStorageSnapshots } = await import('../src/shared/outputs/storageSnapshots.ts')
  const { heldWhereIndex } = await import('../src/shared/outputs/heldWhere.ts')
  // The export: bags hold the keg and rebreathers, the Equipment key ring holds the Block of Permafrost.
  const dump = parseInventoryDump(['Location\tName\tID\tCount\tSlots', 'General 1\tKeg of Vox Tail Ale\t1\t1\t0', 'General 2\tRebreather\t1\t2\t0', '', 'KeyRing\tName\tID', 'Equipment\tBlock of Permafrost\t2'].join('\n'))
  const { counts } = countsByStorage(dump)
  assert.deepEqual(counts.keyring, { 'block of permafrost': 1 }, 'the key ring is its own storage')
  assert.equal(counts.carried?.['block of permafrost'], undefined, 'not in Bags and worn')
  const w = heldWhereIndex(mergeStorageSnapshots(undefined, dump, AT), (n) => n)
  const g = build(w)
  const n = must(g.byKey, HAND)
  assert.equal(n.fetch, 'keyring', 'not Ready')
  assert.equal(questInHand(n), '2 of 3 in hand · 1 on key ring')
  const own = questFocus(must(g.byKey, 'i:block of permafrost'), ctxOf(g))
  assert.equal(own.status.tone, 'fetch')
  assert.equal(own.status.text, 'On key ring: take it out of the Equipment key ring')
  assert.equal(questFocus(n, ctxOf(g)).status.text, 'Take off key ring first: Block of Permafrost')
})
