// Items in the collection still count as owned (plans/2026-12-08-collections-owned-items.md, S2/S4).
// The owner, 2026-12-08: collected items "can be take out and put back in at will", so a piece on a
// completed collection page is owned; recommendations should say "you have this item, we know because of
// the achievement, go ahead and use it on you or your pet". The export never names a piece in the book, so
// `collectedItems` finds them, `withCollection` adds them to the one ownership payload every screen reads,
// and `collectionCarryRows` hands them to Pets as an "In collection" lane.
// Run: `node --import tsx --test tests/ownedCollection.test.mts`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import itemsJson from '../src/main/data/items.json'
import type { ItemDbFile } from '../src/main/itemsDb'
import { buildGearIndex } from '../src/main/planner/gearIndex'
import { parseCollectionCatalogue, type CollectionFiles } from '../src/shared/collections/catalogue'
import { heldByItem } from '../src/shared/collections/held'
import { collectedItems } from '../src/shared/collections/view'
import { NO_OWNERSHIP, ownershipIndexFrom, type OwnershipPayload, type OwnershipRow } from '../src/shared/planner/ownership'
import { collectionCarryRows, IN_COLLECTION, ownedNote, TAKE_OUT_OF_COLLECTION, withCollection } from '../src/shared/owned'
import { collectedNotOnPet, gearByKey, storageCandidates } from '../src/shared/pets/petPlan'
import { gearOwnershipMap, ownedCellText } from '../src/renderer/src/features/gear/gearOwnership'
import { heldIndex } from '../src/shared/gapHeld'

// One page (Swiftwind, done) of two pieces, and one page (Rings, not done).
const FILES: CollectionFiles = {
  books: '#ID^TITLE^ACHIEVEMENT_ID^FEATURE_ID^\n1^Book^^9001^\n',
  chapters: '#ID^BOOK_ID^TITLE^ART_INDEX^ACHIEVEMENT_ID^\n1^1^Chapter^1^^\n',
  pages: '#ID^CHAPTER_ID^TITLE^ART_INDEX^ACHIEVEMENT_ID^\n1^1^Swiftwind^0^20001101^\n2^1^Rings^0^^\n',
  items: [
    '#SLOT_ID^ITEM_ID^SOURCE_GEOMETRY_ID^ITEM_NAME^SLOT_MASK^',
    '0^5001^0^Monsoon, Sword of the Swiftwind^8192^',
    '1^5002^0^Bloodstar Pendant^32^',
    '2^5003^0^Gold Ring^32768^',
    ''
  ].join('\n'),
  itemPages: '#ID^COLLECTION_ITEM_SLOT_ID^COLLECTION_PAGE_ID^LAYOUT_INDEX^ACHIEVEMENT_ID^\n20^0^1^0^^\n21^1^1^1^^\n22^2^2^0^^\n',
  achievements: '#ID^NAME^\n20001101^Collections: Swiftwind^x^\n'
}
const cat = parseCollectionCatalogue(FILES)
const DONE = new Map([[1, true]])

function row(over: Partial<OwnershipRow> & { name: string; itemId: number }): OwnershipRow {
  return { key: over.name.toLowerCase(), rawName: over.name, place: 'inventory', location: 'General 1', count: 1, section: 'Item', exaltation: false, containment: 'top', line: 1, ...over }
}
const payloadOf = (rows: OwnershipRow[]): OwnershipPayload => ({ path: 'x-Inventory.txt', loadedAt: '2026-12-08T10:00:00Z', entries: rows.map((r) => [r.key, [r]] as const), uncounted: [] })

test('a done page\'s pieces the export names nowhere are collected; a piece taken back out is not', () => {
  assert.deepEqual(collectedItems(cat, new Map(), DONE).map((c) => [c.itemId, c.pageTitle]), [[5001, 'Swiftwind'], [5002, 'Swiftwind']])
  const out = heldByItem(cat, [row({ name: 'Bloodstar Pendant', itemId: 5002, place: 'bank' })])
  assert.deepEqual(collectedItems(cat, out, DONE).map((c) => c.itemId), [5001], 'the pendant shows in the bank: taken out')
  assert.deepEqual(collectedItems(cat, new Map(), new Map()), [], 'no done page, nothing collected')
})

test('withCollection adds one "In collection" row per piece to the payload every screen reads', () => {
  const base = payloadOf([row({ name: 'Bloodstar Pendant', itemId: 5002, place: 'bank' })])
  const collected = collectedItems(cat, heldByItem(cat, base.entries.flatMap(([, r]) => r)), DONE)
  const owned = withCollection(base, collected)
  const index = ownershipIndexFrom(owned.entries)
  const monsoon = index.get('monsoon, sword of the swiftwind') ?? []
  assert.equal(monsoon.length, 1)
  assert.deepEqual([monsoon[0].place, monsoon[0].location, monsoon[0].itemId, monsoon[0].tier], ['collection', 'Collection: Swiftwind', 5001, undefined])
  assert.equal(withCollection(base, []), base, 'nothing to add: the same object')
  assert.equal(withCollection(NO_OWNERSHIP, collected).entries.length, 1, 'no export at all: the book still counts')
  // The Gear tab's Owned cell, and the Gaps held index (the screenshot list counts it: owner, 2026-12-08, "sure").
  assert.equal(ownedCellText(gearOwnershipMap(owned.entries, []).get('monsoon, sword of the swiftwind')!), IN_COLLECTION)
  const held = heldIndex(owned, {}).get('monsoon, sword of the swiftwind')
  assert.deepEqual(held?.[0].parts.map((p) => p.label), ['in collection'])
})

test('THE OWNER CASE: Pets "Best gear from your storage" offers a collected piece From "In collection", with the take-out step', () => {
  const byKey = gearByKey(buildGearIndex(itemsJson as unknown as ItemDbFile).rows)
  const owned = withCollection(NO_OWNERSHIP, collectedItems(cat, new Map(), DONE))
  const rows = collectionCarryRows(owned.entries)
  assert.deepEqual(rows.map((r) => [r.lane, r.line]), [['collection', -1], ['collection', -2]])
  const monsoon = storageCandidates(rows, byKey).find((c) => c.label.startsWith('Monsoon'))
  assert.ok(monsoon, 'offered')
  assert.equal(monsoon.where, IN_COLLECTION)
  assert.equal(monsoon.note?.action, TAKE_OUT_OF_COLLECTION)
  assert.match(monsoon.note?.why ?? '', /achievement/)
  assert.equal(storageCandidates([{ name: 'Bloodstar Pendant +8', searchKey: '', location: 'General 12-Slot21', count: 1, lane: 'bags', line: 2 }], byKey)[0].note, undefined, 'an export copy carries no note')
  // A piece the pet wears is not in the export either: the pet's check wins over the book.
  const onPet = collectedNotOnPet(rows, { ts: 1, items: [{ slot: 'Primary', name: 'Monsoon, Sword of the Swiftwind +10' }] })
  assert.deepEqual(onPet.map((r) => r.name), ['Bloodstar Pendant'])
  assert.equal(ownedNote('bank'), null)
})

test('a collected piece keeps the +N of the newest older export that named it, from the snapshots main keeps in userData, and says which; none named it: unknown (plan Q6, ruled 2026-12-08)', async () => {
  const { tiersFromStorages } = await import('../src/shared/collections/tierSeen.ts')
  const { carryCopy, collectionCopyLine, tierSentence } = await import('../src/shared/owned.ts')
  const { mergeStorageSnapshots } = await import('../src/shared/outputs/storageSnapshots.ts')
  const { parseInventoryDump } = await import('../src/main/outputs/inventoryParse.ts')
  const HEAD = 'Location\tName\tID\tCount\tSlots'
  const line = (loc: string, name: string): string => `${loc}\t${name}\t1\t1\t0`
  // 10:00, the full export: the sword in the bank at +8 and +3. 11:00: moved into the book, named nowhere.
  const at10 = Date.parse('2026-12-08T10:00:00Z')
  const full = mergeStorageSnapshots(undefined, parseInventoryDump([HEAD, line('General 1', 'Bat Wing'), line('Bank1', 'Monsoon, Sword of the Swiftwind +8'), line('Bank2', 'Monsoon, Sword of the Swiftwind +3')].join('\n')), at10)
  assert.equal(full.tiersSeen, undefined, 'nothing vanished yet')
  const after = mergeStorageSnapshots(full, parseInventoryDump([HEAD, line('General 1', 'Bat Wing'), line('Bank1', 'Empty')].join('\n')), Date.parse('2026-12-08T11:00:00Z'))
  assert.deepEqual(after.tiersSeen, { 'monsoon, sword of the swiftwind': { tier: 8, at: at10 } }, 'the highest copy, at the export that last named it')
  const again = mergeStorageSnapshots(after, parseInventoryDump([HEAD, line('General 1', 'Bat Wing')].join('\n')), Date.parse('2026-12-08T12:00:00Z'))
  assert.deepEqual(again.tiersSeen, after.tiersSeen, 'kept across later exports')
  const back = mergeStorageSnapshots(again, parseInventoryDump([HEAD, line('General 1', 'Monsoon, Sword of the Swiftwind +8')].join('\n')), Date.parse('2026-12-08T13:00:00Z'))
  assert.equal(back.tiersSeen?.['monsoon, sword of the swiftwind'], undefined, 'named again: no memory needed')
  const seen = tiersFromStorages(again)
  assert.deepEqual(seen['monsoon, sword of the swiftwind'], { tier: 8, at: '2026-12-08T10:00:00.000Z' })
  assert.deepEqual(seen['bat wing'], { tier: 0, at: '2026-12-08T12:00:00.000Z' }, 'a name with no +N is +0')
  // The newer export has it in the book: named nowhere, so the memory stands and the piece reads +8.
  const collected = collectedItems(cat, new Map(), DONE, { tiers: seen })
  assert.deepEqual([collected[0].tier, collected[0].tierSeenAt, collected[1].tier], [8, '2026-12-08T10:00:00.000Z', undefined])
  const owned = withCollection(NO_OWNERSHIP, collected)
  const rows = collectionCarryRows(owned.entries)
  assert.equal(rows[0].name, 'Monsoon, Sword of the Swiftwind +8', 'Pets scales it at +8')
  assert.match(tierSentence(carryCopy(rows[0])), /^Its \+8 is from your inventory export of \d{4}-\d\d-\d\d \d\d:\d\d, the last that listed it\.$/)
  assert.equal(tierSentence(carryCopy(rows[1])), 'Its +N is unknown: no inventory export this app read listed it.')
  const byKey = gearByKey(buildGearIndex(itemsJson as unknown as ItemDbFile).rows)
  assert.match(storageCandidates(rows, byKey).find((c) => c.label.startsWith('Monsoon'))?.note?.why ?? '', /Its \+8 is from your inventory export/)
  assert.equal(ownedCellText(gearOwnershipMap(owned.entries, []).get('monsoon, sword of the swiftwind')!), 'In collection +8')
  assert.match(collectionCopyLine([{ place: 'collection', tier: 8, tierSeenAt: '2026-12-08T10:00:00Z' }]) ?? '', /Its \+8/)
  assert.equal(collectionCopyLine([{ place: 'bank' }]), null)
})

test('every screen says it the same way: Gear hover, BiS keys, Gaps "take it out to screenshot" (owner, 2026-12-08)', async () => {
  const { ownedCellTitle, collectionOnlyKeys } = await import('../src/renderer/src/features/gear/gearOwnership.ts')
  const { heldLine } = await import('../src/shared/gapHeld.ts')
  const base = payloadOf([row({ name: 'Bloodstar Pendant', itemId: 5002, place: 'bank' })])
  const owned = withCollection(base, collectedItems(cat, heldByItem(cat, base.entries.flatMap(([, r]) => r)), DONE))
  const map = gearOwnershipMap(owned.entries, [])
  assert.match(ownedCellTitle(map.get('monsoon, sword of the swiftwind')!), /take it out of the collection window/)
  assert.doesNotMatch(ownedCellTitle(map.get('monsoon, sword of the swiftwind')!), /Your dump names/, 'the dump never named it')
  assert.doesNotMatch(ownedCellTitle(map.get('bloodstar pendant')!), /collection/)
  assert.deepEqual([...collectionOnlyKeys(map)], ['monsoon, sword of the swiftwind'])
  const held = heldIndex(owned, {})
  assert.equal(heldLine(held.get('monsoon, sword of the swiftwind')![0]), 'You hold 1 (in collection): take it out of the collection window to screenshot it for the wiki now.')
  assert.equal(heldLine(held.get('bloodstar pendant')![0]), 'You hold 1 (bank): screenshot it for the wiki now.')
})

test('path B: the held counts carry the book: Sky reward inference, the "where" hover, the summed counts (plan S3)', async () => {
  const { withCollectionHeld } = await import('../src/shared/owned.ts')
  const { heldWhereIndex, heldWhereLine } = await import('../src/shared/outputs/heldWhere.ts')
  const { flattenStorageSnapshots } = await import('../src/shared/outputs/storageSnapshots.ts')
  const { rewardInferredQuests } = await import('../src/renderer/src/features/posky/rewardInference.ts')
  const at = Date.parse('2026-12-08T10:00:00Z')
  const progress = { inventory: { 'bat wing': 2 }, inventorySource: { path: 'x', loadedAt: '', generatedAt: at }, inventoryStorages: { carried: { at, counts: { 'bat wing': 2 } } } } as never
  const collected = [{ itemId: 5001, name: 'Necklace of Resolution', pageId: 1, pageTitle: 'Cleric Epic', tier: 2, tierSeenAt: '2026-12-07T10:00:00.000Z' }]
  const owned = withCollectionHeld(progress, collected)
  assert.equal(withCollectionHeld(progress, []), progress, 'no piece: the same object')
  assert.deepEqual(owned.inventory, { 'bat wing': 2, 'necklace of resolution +2': 1 })
  assert.deepEqual(owned.inventoryStorages?.inCollection, { at, counts: { 'necklace of resolution +2': 1 } })
  assert.deepEqual(flattenStorageSnapshots(owned.inventoryStorages!), owned.inventory, 'the storages sum to the counts')
  // A Sky reward put into the book keeps its quest done (audit row 12): the export alone would undo it.
  const quests = [{ className: 'Cleric', name: 'Cleric Test of Resolution', reward: 'Necklace of Resolution', rewardStats: 'MAGIC ITEM LORE ITEM NO DROP\nSlot: NECK' }]
  assert.equal(rewardInferredQuests(quests, (progress as { inventory: Record<string, number> }).inventory).size, 0)
  assert.equal(rewardInferredQuests(quests, owned.inventory).size, 1)
  const index = heldWhereIndex(owned.inventoryStorages, (n) => n.replace(/ \+\d+$/, ''))
  assert.equal(heldWhereLine(index, 'necklace of resolution', { time: () => 'then' }).includes('In collection 1 (take it out of the collection window to use it)'), true)
})
