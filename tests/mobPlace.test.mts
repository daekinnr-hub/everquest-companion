// shared/mobPlace.ts: where a DROPPER drops its loot, by the wiki, the raid roster and the player's own loot (owner,
// 2026-12-15: "perhaps by the mob that they drop from"). Nothing states a place: nothing is drawn.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { itemPlace, mobPlaces, NO_PLACES, seenPlacesByMob, type MobPlaces } from '../src/shared/mobPlace'
import { lootedPlaces } from '../src/shared/droppedBy'
import { mobKey } from '../src/shared/planner/itemSupply'
import type { LootEvent } from '../src/shared/types'

const roster = { mobs: new Set(['knight of sathir'].map(mobKey)) }
const caller = { name: 'caller of Sathir', zones: ["Karnor's Castle"] }

// Owner, 2026-12-15: "a mob seen only in Dungeon Crawls Dungeon Crawl". Looted only in his Dec 13 crawl (instance 2062), the
// caller is crawl loot, not open world as well by the wiki's zone alone; looted outside too, it is both.
test('caller of Sathir: looted only in a Dungeon Crawl, so a Dungeon Crawl, and the wiki zone alone does not add open world', () => {
  const rows: LootEvent[] = [{ ts: 2, item: 'Cobalt Boots', source: 'caller of Sathir', zone: "Karnor's Castle", place: 'instance', stay: 1 }]
  const seen = seenPlacesByMob(rows, new Set([1]))
  const at = mobPlaces('caller of Sathir', { mob: caller, roster, seen: seen.get(mobKey('caller of Sathir')) })
  assert.deepEqual(at.places, ['crawl'])
  assert.equal(at.titles.crawl, 'Dungeon Crawl: you looted it in a Dungeon Crawl')
  assert.deepEqual(itemPlace(['caller of Sathir'], () => at), { place: 'crawl', title: 'Dungeon Crawl loot: dropped by caller of Sathir' }, 'the card gets its Dungeon Crawl chip')
  const both = seenPlacesByMob([...rows, { ts: 3, item: 'Bone Chips', source: 'caller of Sathir', zone: "Karnor's Castle", place: 'open', stay: 5 }], new Set([1]))
  assert.deepEqual(mobPlaces('caller of Sathir', { mob: caller, roster, seen: both.get(mobKey('caller of Sathir')) }).places, ['open', 'crawl'])
  const never = mobPlaces('caller of Sathir', { mob: caller, roster, seen: undefined })
  assert.deepEqual(never.places, ['open'], 'never looted: the open world by the wiki alone')
  assert.equal(never.openGuess, true, 'and that is a guess')
})

// Owner, 2026-12-16, on the wiki mobs with no raid mark and no loot of his: "say [open world ?] perhaps?".
test('a mob only the wiki places is a guess, said so in its hover; loot in the open world or a raid mark makes it plain', () => {
  const guess = mobPlaces('caller of Sathir', { mob: caller, roster, seen: undefined })
  assert.equal(guess.titles.open, "Open world ?: a guess. The wiki lists it in Karnor's Castle, nothing marks it as a raid mob, and you have not looted it in the open world yet")
  const rows: LootEvent[] = [{ ts: 3, item: 'Bone Chips', source: 'caller of Sathir', zone: "Karnor's Castle", place: 'open', stay: 5 }]
  const seen = seenPlacesByMob(rows, new Set()).get(mobKey('caller of Sathir'))
  const proven = mobPlaces('caller of Sathir', { mob: caller, roster, seen })
  assert.equal(proven.openGuess, undefined)
  assert.equal(proven.titles.open, "Open world: you looted it in the open world; the wiki lists it in Karnor's Castle and marks no raid target")
  assert.equal(mobPlaces('Knight of Sathir', { mob: { name: 'Knight of Sathir', zones: ["Karnor's Castle"] }, roster, seen: undefined }).openGuess, undefined, 'a raid mark')
})

test('the guess hover never says "nothing marks it as a raid mob" of a mob the wiki does mark', () => {
  const guardian = { name: 'a drolvarg guardian', zones: ["Karnor's Castle"], raidZones: ["Karnor's Castle"] }
  const at = mobPlaces('drolvarg guardian', { mob: guardian, roster, seen: undefined })
  assert.equal(at.openGuess, true)
  assert.equal(at.titles.open, "Open world ?: a guess. The wiki lists it in Karnor's Castle and you have not looted it in the open world yet")
})

test('a guess beside a raid dropper still keeps the item from being called Raid loot', () => {
  const of = (m: string): MobPlaces => mobPlaces(m, { mob: m === 'caller of Sathir' ? caller : undefined, roster, seen: undefined })
  assert.equal(itemPlace(['Knight of Sathir', 'caller of Sathir'], of), null)
})

test('a raid target is Raid only: the roster, or the wiki Raid Encounters category', () => {
  assert.deepEqual(mobPlaces('Knight of Sathir', { mob: { name: 'Knight of Sathir', zones: ["Karnor's Castle"] }, roster, seen: undefined }).places, ['raid'])
  const inno = mobPlaces('Innoruuk', { mob: { name: 'Innoruuk', zones: ['Plane of Hate'], raidTarget: true }, roster, seen: undefined })
  assert.deepEqual(inno.places, ['raid'])
  assert.equal(inno.titles.raid, 'Raid: the wiki files it under Raid Encounters')
})

test("the owner's exception: Hand of the Maestro is in the Raid Encounters category but spawns outside the raid", () => {
  const at = mobPlaces('Hand of the Maestro', { mob: { name: 'Hand of the Maestro', zones: ['The Plane of Hate'], raidTarget: true }, roster: { mobs: new Set() }, seen: undefined })
  assert.deepEqual(at.places, ['open'])
})

test("a raid instance's listed trash is Raid and the open world; looted in a raid and outside, its tier is in the hover", () => {
  const guardian = { name: 'a drolvarg guardian', zones: ["Karnor's Castle"], raidZones: ["Karnor's Castle"] }
  assert.deepEqual(mobPlaces('drolvarg guardian', { mob: guardian, roster, seen: undefined }).places, ['open', 'raid'])
  const rows: LootEvent[] = [
    { ts: 2, item: 'Fine Steel Dagger', source: 'a drolvarg guardian', zone: "Karnor's Castle - Group 2 (Adaptive)", place: 'raid', stay: 1 },
    { ts: 4, item: 'Bone Chips', source: 'a drolvarg guardian', zone: "Karnor's Castle", place: 'open', stay: 3 }
  ]
  const at = mobPlaces('drolvarg guardian', { mob: guardian, roster, seen: seenPlacesByMob(rows, new Set()).get(mobKey('drolvarg guardian')) })
  assert.deepEqual(at.places, ['open', 'raid'])
  assert.equal(at.titles.raid, "Raid: the wiki lists it in the raid instance of Karnor's Castle; you looted it in a raid instance (Group 2 (Adaptive))")
  assert.equal(at.titles.open, "Open world: you looted it in the open world; the wiki lists it in Karnor's Castle and marks no raid target")
})

test('a mob the player only ever looted in raids is not called open world by the wiki alone', () => {
  const rows: LootEvent[] = [{ ts: 2, item: 'Bone Chips', source: 'royal library guard', zone: 'Chardok - Group', place: 'raid', stay: 1 }]
  const seen = seenPlacesByMob(rows, new Set())
  assert.deepEqual(mobPlaces('royal library guard', { mob: { name: 'royal library guard', zones: ['Chardok'] }, roster, seen: seen.get(mobKey('royal library guard')) }).places, ['raid'])
})

test('nothing states a place: no catalog row and no loot of it, or a catalog row with no zone', () => {
  assert.deepEqual(mobPlaces('a stranger', { mob: undefined, roster, seen: undefined }).places, [])
  assert.deepEqual(mobPlaces('a drifter', { mob: { name: 'a drifter', zones: [] }, roster, seen: undefined }).places, [])
})

test('the corpse map: a chest, a destroy, an unstamped row and a non-crawl instance place nothing', () => {
  const rows: LootEvent[] = [
    { ts: 1, item: 'x', source: 'Reward Chest', zone: 'Kedge Keep', place: 'instance', stay: 9 },
    { ts: 2, item: 'y', source: 'a seahorse', zone: 'Kedge Keep', disposition: 'destroyed', place: 'open', stay: 1 },
    { ts: 3, item: 'z', source: 'a seahorse', zone: 'Kedge Keep' },
    { ts: 4, item: 'w', source: 'a seahorse', zone: 'Kedge Keep', place: 'instance', stay: 4 }
  ]
  const seen = seenPlacesByMob(rows, new Set([9]))
  assert.deepEqual([...(seen.get(mobKey('Reward Chest'))?.places ?? [])], ['crawl'])
  assert.equal(seen.get(mobKey('a seahorse')), undefined)
})

// THE CARD FACE'S CHIP (owner, 2026-12-15, Crown of Rile: "put this raid icon to the main panel"): an item is Raid loot
// when every placed dropper is Raid only, Dungeon Crawl loot when every one is a crawl's; else nothing.
const placed: Record<string, MobPlaces> = {
  'phara dar': { places: ['raid'], titles: {} },
  'lord vyemm': { places: ['raid'], titles: {} },
  'caller of sathir': { places: ['open', 'crawl'], titles: {} },
  'a crawl boss': { places: ['crawl'], titles: {} },
  'a sarnak': { places: ['open'], titles: {} }
}
const placesOf = (mob: string): MobPlaces => placed[mob.toLowerCase()] ?? NO_PLACES

test('an item every placed dropper drops only in a raid is Raid loot; its hover names them, and any not placed', () => {
  assert.deepEqual(itemPlace(['Phara Dar'], placesOf), { place: 'raid', title: 'Raid loot: dropped by Phara Dar' })
  assert.deepEqual(itemPlace(['Phara Dar', '', 'Lord Vyemm', 'phara dar', 'a ghost'], placesOf), { place: 'raid', title: 'Raid loot: dropped by Phara Dar, Lord Vyemm; not placed: a ghost' })
})

test('an item only crawls drop is Dungeon Crawl loot', () => {
  assert.deepEqual(itemPlace(['a crawl boss'], placesOf), { place: 'crawl', title: 'Dungeon Crawl loot: dropped by a crawl boss' })
})

test('open world, mixed places, and no placed dropper: no chip', () => {
  assert.equal(itemPlace(['a sarnak'], placesOf), null)
  assert.equal(itemPlace(['Phara Dar', 'a sarnak'], placesOf), null)
  assert.equal(itemPlace(['Phara Dar', 'a crawl boss'], placesOf), null)
  assert.equal(itemPlace(['caller of Sathir'], placesOf), null)
  assert.equal(itemPlace(['a ghost', ''], placesOf), null)
  assert.equal(itemPlace([], placesOf), null)
  assert.equal(itemPlace(undefined, placesOf), null)
})

test('the hover lists four droppers, then how many more', () => {
  const many = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6']
  const raid = (): MobPlaces => ({ places: ['raid'], titles: {} })
  assert.equal(itemPlace(many, raid)?.title, 'Raid loot: dropped by m1, m2, m3, m4 and 2 more')
})

test('a real raid target placed by mobPlaces: Raid loot from the roster', () => {
  const at = itemPlace(['Knight of Sathir'], (m) => mobPlaces(m, { mob: undefined, roster, seen: undefined }))
  assert.equal(at?.place, 'raid')
})

// 2026-12-16 review: War-Hardened Legplates, looted from a "Chest" in a Karnor's Castle raid, had no chip on its card face
// while its hover said "You looted it: Karnor's Castle · Chest (Dec 15) Raid". A dropper named "Chest" drops in every place,
// so its droppers placed nothing; the face now reads the item's own loot lines first, the hover's own.
test("a Chest-dropped raid item the player looted: the face chip is the item's own loot, not the Chest's mixed places", () => {
  const chest = (): MobPlaces => ({ places: ['open', 'crawl', 'raid'], titles: {} })
  const rows: LootEvent[] = [{ ts: 5, item: 'War-Hardened Legplates', source: 'Chest', zone: "Karnor's Castle - Group 2 (Adaptive)", place: 'raid', stay: 4 }]
  assert.equal(itemPlace(['Chest'], chest), null, 'by the dropper alone: mixed, no chip (the bug)')
  assert.deepEqual(itemPlace(['Chest'], chest, lootedPlaces(rows)), { place: 'raid', title: "Raid loot: you looted it in a raid instance (Group 2 (Adaptive)): Karnor's Castle · Chest" })
  const crawl: LootEvent[] = [{ ts: 7, item: 'Cobalt Boots', source: 'Chest', zone: "Karnor's Castle", place: 'instance', stay: 6 }]
  assert.equal(itemPlace(['Chest'], chest, lootedPlaces(crawl, new Set([6])))?.place, 'crawl', 'looted only in a completed crawl: Dungeon Crawl')
  const open: LootEvent[] = [...rows, { ts: 9, item: 'War-Hardened Legplates', source: 'Chest', zone: "Karnor's Castle", place: 'open', stay: 8 }]
  assert.equal(itemPlace(['Knight of Sathir'], () => ({ places: ['raid'], titles: {} }), lootedPlaces(open)), null, 'looted in a raid and the open world: no chip, whatever the droppers say')
})

test("own loot with no place stamped says nothing: the droppers decide, as before", () => {
  const unstamped: LootEvent[] = [{ ts: 1, item: 'Crown of Rile', source: 'Phara Dar', zone: 'The Skyfire Mountains' }]
  assert.deepEqual(itemPlace(['Phara Dar'], placesOf, lootedPlaces(unstamped)), { place: 'raid', title: 'Raid loot: dropped by Phara Dar' })
  assert.deepEqual(itemPlace(['Phara Dar'], placesOf, []), { place: 'raid', title: 'Raid loot: dropped by Phara Dar' })
})
