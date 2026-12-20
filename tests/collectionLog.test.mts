// AUTO-COLLECT: a piece the log says went straight into the Collections book (game 2026-12-08, the Loot
// window's Auto-collect box; `You looted an Elder Spiritist's Bracer +1 from Reward Chest and stored it in
// your collections`) reads In collection at once, through the one owned seam (shared/owned.ts), and is a
// real drop that never reached the bags: loot counts skip it, drop surfaces keep it.
// The engine side is engine/crates/fold/src/modules/collection_log.rs (and its tests).
// Run: `node --import tsx --test tests/collectionLog.test.mts`.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCollectionCatalogue, type CollectionFiles } from '../src/shared/collections/catalogue'
import { heldByItem } from '../src/shared/collections/held'
import { collectedItems, withCollected } from '../src/shared/collections/view'
import { loggedCollected, loggedTiers, type CollectionLogSnap } from '../src/shared/collectionLog'
import { mergeCollectionLog } from '../src/shared/logArchive/mergeCollectionLog'
import { hasMergeRule, mergeModule } from '../src/shared/logArchive/mergeRules'
import { CAPTURED_MODULES } from '../src/shared/logArchive/modules'
import { ownershipIndexFrom, NO_OWNERSHIP, type OwnershipRow } from '../src/shared/planner/ownership'
import { IN_COLLECTION, ownedNote, tierSentence, withCollection } from '../src/shared/owned'
import { isAcquisition, isKept, skippedBags } from '../src/shared/lootDisposition'
import { computeHeldCounts, computeLastLootedAt } from '../src/renderer/src/features/posky/heldCounts'
import { heldSince } from '../src/shared/gapHeld'
import { lootedSinceExport } from '../src/shared/outputs/heldExport'
import { lootCounts } from '../src/shared/zoneLootStats'
import type { LootEvent } from '../src/shared/types'

// The owner's four pieces (CollectionItems.txt names and ids, 2026-11-30 client), on two pages; neither
// page's achievement is done.
const FILES: CollectionFiles = {
  books: '#ID^TITLE^ACHIEVEMENT_ID^FEATURE_ID^\n1^Book^^9001^\n',
  chapters: '#ID^BOOK_ID^TITLE^ART_INDEX^ACHIEVEMENT_ID^\n1^1^Chapter^1^^\n',
  pages: '#ID^CHAPTER_ID^TITLE^ART_INDEX^ACHIEVEMENT_ID^\n1^1^Bracers^0^20001101^\n2^1^Helms^0^20001102^\n',
  items: [
    '#SLOT_ID^ITEM_ID^SOURCE_GEOMETRY_ID^ITEM_NAME^SLOT_MASK^',
    '261^4546^^Deepwater Bracer^512^',
    "282^4574^^Elder Spiritist's Bracer^512^",
    '288^4559^^Singing Steel Vambraces^128^',
    '314^55498^^Coif of Wrath^4^',
    ''
  ].join('\n'),
  itemPages: '#ID^COLLECTION_ITEM_SLOT_ID^COLLECTION_PAGE_ID^LAYOUT_INDEX^ACHIEVEMENT_ID^\n20^261^1^0^^\n21^282^1^1^^\n22^288^1^2^^\n23^314^2^0^^\n',
  achievements: '#ID^NAME^\n20001101^Collections: Bracers^x^\n20001102^Collections: Helms^x^\n'
}
const cat = parseCollectionCatalogue(FILES)
const NOT_DONE = new Map<number, boolean>()

// The `collectionLog` module's state for the owner's lines of 2026-12-08 (the fold strips the +1).
const LOGGED: CollectionLogSnap = [
  { ts: 1_000, item: 'Coif of Wrath' },
  { ts: 2_000, item: "Elder Spiritist's Bracer", tier: 1 }
]

function row(over: Partial<OwnershipRow> & { name: string; itemId: number }): OwnershipRow {
  return { key: over.name.toLowerCase(), rawName: over.name, place: 'inventory', location: 'General 1', count: 1, section: 'Item', exaltation: false, containment: 'top', line: 1, ...over }
}

test('a logged Auto-collect piece is collected at once, joined to the catalogue by base name, without its page done', () => {
  const logged = loggedCollected(LOGGED)
  assert.deepEqual([...logged], ['coif of wrath', "elder spiritist's bracer"])
  assert.deepEqual(
    collectedItems(cat, new Map(), NOT_DONE, { logged }).map((c) => [c.itemId, c.name, c.pageTitle]),
    [
      [4574, "Elder Spiritist's Bracer", 'Bracers'],
      [55498, 'Coif of Wrath', 'Helms']
    ]
  )
  assert.deepEqual(collectedItems(cat, new Map(), NOT_DONE), [], 'no log, no done page: nothing')
  assert.deepEqual(loggedCollected(null).size, 0)
  // A +N spelling in the ledger joins the same piece.
  assert.deepEqual(collectedItems(cat, new Map(), NOT_DONE, { logged: loggedCollected([{ ts: 1, item: 'Deepwater Bracer +3' }]) }).map((c) => c.itemId), [4546])
})

test('a copy in the inventory export means it was taken back out: no collection copy', () => {
  const out = heldByItem(cat, [row({ name: 'Coif of Wrath', itemId: 55498, place: 'equipped', location: 'Head' })])
  assert.deepEqual(collectedItems(cat, out, NOT_DONE, { logged: loggedCollected(LOGGED) }).map((c) => c.itemId), [4574])
  const held = withCollected(cat, out, NOT_DONE, loggedCollected(LOGGED))
  assert.deepEqual(held.get(4574), [{ place: 'collection', count: 1 }], 'the Collections tab reads it In collection')
  assert.equal(held.get(55498)?.[0].place, 'worn', 'the worn copy stays where the export put it')
})

test('through the owned seam: one "In collection" row per logged piece, with the hover naming the Auto-collect line', () => {
  const owned = withCollection(NO_OWNERSHIP, collectedItems(cat, new Map(), NOT_DONE, { logged: loggedCollected(LOGGED) }))
  const index = ownershipIndexFrom(owned.entries)
  const coif = index.get('coif of wrath') ?? []
  assert.deepEqual([coif[0]?.place, coif[0]?.location, coif[0]?.itemId], ['collection', 'Collection: Helms', 55498])
  const note = ownedNote(coif[0].place)
  assert.equal(note?.source, IN_COLLECTION)
  assert.match(note?.why ?? '', /Auto-collect/)
})

test('the ledger joins across a log archive: a piece filed again keeps its latest filing', () => {
  const older: CollectionLogSnap = [
    { ts: 1, item: 'Deepwater Bracer' },
    { ts: 2, item: 'Coif of Wrath' }
  ]
  const newer: CollectionLogSnap = [{ ts: 9, item: 'deepwater bracer', tier: 2 }]
  assert.deepEqual(mergeCollectionLog(older, newer), [
    { ts: 2, item: 'Coif of Wrath' },
    { ts: 9, item: 'deepwater bracer', tier: 2 }
  ])
  assert.equal(mergeCollectionLog({}, newer), null)
  assert.equal(mergeCollectionLog(older, [{ ts: 'x', item: 'y' }]), null)
  assert.ok(hasMergeRule('collectionLog'))
  assert.ok(CAPTURED_MODULES.includes('collectionLog'))
  assert.deepEqual(mergeModule('collectionLog', [older], newer).state, mergeCollectionLog(older, newer))
})

// The loot module's rows for the same lines: every one a drop, two of them bag loot.
const LOOT: LootEvent[] = [
  { ts: 1_000, item: 'Deepwater Bracer', source: 'frenzied pox scarab', disposition: 'collection' },
  { ts: 2_000, item: 'Bone Chips', source: 'a decaying skeleton' },
  { ts: 3_000, item: 'Rat Eye', source: 'a pack rat', disposition: 'sold' },
  { ts: 4_000, item: "Elder Spiritist's Bracer +1", source: 'Reward Chest', disposition: 'collection' }
]

test('an auto-collected loot is a drop, never bag loot', () => {
  const collected = LOOT[0]
  assert.equal(isAcquisition(collected), true, 'drop rates and kill-loot evidence count it')
  assert.equal(skippedBags(collected), true)
  assert.equal(isKept(collected), false, 'the Gear tab does not call it Looted: the seam says In collection')
  assert.equal(skippedBags(LOOT[1]), false)
  assert.equal(isKept(LOOT[1]), true)
  assert.deepEqual(computeHeldCounts(LOOT), { 'bone chips': 1 }, 'held counts skip it as they skip a sale')
  assert.deepEqual(Object.keys(computeLastLootedAt(LOOT)), ['bone chips'])
  assert.deepEqual(heldSince(LOOT, 0).loot, { 'bone chips': 1 })
  assert.deepEqual(lootedSinceExport(LOOT, 0), ['Bone Chips'], 'not "looted since the export": it is not in the bags')
  assert.equal(lootCounts(LOOT).size, 4, "the zone's loot counts keep every drop")
})

// A merge into the book's copy (`... and merged it in your collections to create a Deepwater Bracer +1`, the owner's
// log 2026-12-08 22:19:01): the fold files the created tier; the app says that +N, from the log, unless an export
// that named the piece is newer (the export stays the authority then).
test('a merge into the book files the piece at the created tier, the log winning over an older export only', () => {
  const merged: CollectionLogSnap = [{ ts: Date.parse('2026-12-08T22:19:01Z'), item: 'Deepwater Bracer', tier: 1 }]
  const logged = loggedCollected(merged)
  const tiers = loggedTiers(merged)
  assert.deepEqual([...tiers], [['deepwater bracer', { tier: 1, ts: merged[0].ts }]])
  const older = { 'deepwater bracer': { tier: 0, at: '2026-12-08T10:00:00.000Z' } }
  const [fromLog] = collectedItems(cat, new Map(), NOT_DONE, { logged, loggedTiers: tiers, tiers: older })
  assert.equal(fromLog.tier, 1)
  assert.equal(fromLog.tierFromLog, true)
  assert.match(tierSentence(fromLog), /^Its \+1 is from your log of 2026-12-08 \d\d:\d\d, when it went into the collection\.$/)
  const newer = { 'deepwater bracer': { tier: 3, at: '2026-12-09T10:00:00.000Z' } }
  const [fromExport] = collectedItems(cat, new Map(), NOT_DONE, { logged, loggedTiers: tiers, tiers: newer })
  assert.equal(fromExport.tier, 3)
  assert.equal(fromExport.tierFromLog, undefined)
  assert.equal(withCollection(NO_OWNERSHIP, [fromLog]).entries[0][1][0].tierFromLog, true)
})
