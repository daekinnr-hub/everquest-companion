// The Loot item page's lists (shared/itemPage.ts; owner, 2026-12-16): one list of droppers out of the player's loot and
// the wiki's, the zones the wiki adds, quests with later expansions last, and where the held copies are.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { heldLines, itemDroppers, heldSlots, heldTotal, unseenStorages, zoneCount, itemQuests, laterQuest, lootBins, lootedNote, mobCount, mostSeen, otherZones, sortDroppers, viewDroppers, type DropperFacts } from '../src/shared/itemPage'
import type { ItemSource } from '../src/shared/itemSources'
import { dropChance, killsThatCount } from '../src/shared/moteDropTiers'
import { rankedDrops, rankedSellers, sellerName } from '../src/shared/planner/sourceText'
import type { LootEvent } from '../src/shared/types'

const T = Date.UTC(2026, 11, 1, 12)
const loot = (source: string | undefined, zone: string, n = 1, more: Partial<LootEvent> = {}): LootEvent[] =>
  Array.from({ length: n }, (_, i) => ({ ts: T + i * 60_000, item: 'Test Gem', zone, ...(source === undefined ? {} : { source }), ...more }))
const page = (mob: string, zones: string[], more: Partial<ItemSource> = {}): ItemSource => ({ mob, mobPage: mob, zones, ...more })

const facts = (looted: LootEvent[], catalog: ItemSource[], kills: Record<string, number> = {}, over: Partial<DropperFacts> = {}): DropperFacts => ({
  looted,
  crawls: new Set(),
  known: rankedDrops(catalog, undefined),
  chanceOf: (mob) => dropChance('Test Gem', looted.filter((e) => e.source === mob), kills[mob] === undefined ? undefined : { count: kills[mob] }),
  killsOf: (mob) => kills[mob] ?? 0,
  ...over
})

test('a mob the player saw and the wiki names is one row, whatever its case, quotes and article', () => {
  const rows = itemDroppers(facts(loot('Innoruuk`s Test', 'The Plane of Hate 4 (Refined)', 2), [page("Innoruuk's Test", ['Plane of Hate'], { levelText: '60' }), page('A test lich', ['Plane of Hate'])]))
  assert.deepEqual(rows.map((r) => [r.name, r.seen, r.wiki, r.level, r.zones]), [
    ['Innoruuk`s Test', 2, true, '60', ['The Plane of Hate']],
    ['A test lich', 0, true, undefined, ['Plane of Hate']]
  ])
})

test('four mobs of one name: the page of the zone it was looted in is the one seen, the others stay', () => {
  const pages = [page('a test bandit', ['Lake Rathe'], { mobPage: 'A bandit (LR)' }), page('a test bandit', ['Western Karana'], { mobPage: 'A bandit (WK)', levelText: '7' })]
  const asked: string[] = []
  const rows = itemDroppers(facts(loot('a test bandit', 'Western Karana'), pages, {}, {
    killsOf: (_mob, inZone) => {
      asked.push(`${String(inZone?.('Lake Rathe'))} ${String(inZone?.('Western Karana'))}`)
      return 3
    }
  }))
  assert.deepEqual(rows.map((r) => [r.seen, r.page, r.zones, r.kills]), [[1, 'A bandit (WK)', ['Western Karana'], undefined], [0, 'A bandit (LR)', ['Lake Rathe'], 3]])
  assert.deepEqual(asked, ['true false'], 'its kills are asked for its own zone only')
})

test('a name the catalog shares: a page of another zone is another mob, with its own row and its own kills', () => {
  const asked: string[] = []
  const shared = { shared: () => true, killsOf: (_mob: string, inZone?: (zone: string | undefined) => boolean) => { asked.push(inZone === undefined ? 'all' : `${String(inZone('Trakanon\'s Teeth'))} ${String(inZone('The Ruins of Old Guk'))}`); return 0 } }
  const knight = page('a test knight', ["Trakanon's Teeth"], { levelText: '37-41' })
  const rows = itemDroppers(facts(loot('a test knight', 'The Ruins of Old Guk'), [knight], {}, shared))
  assert.deepEqual(rows.map((r) => [r.seen, r.wiki, r.level, r.page, r.kills]), [[1, false, undefined, undefined, undefined], [0, true, '37-41', 'a test knight', 0]])
  assert.deepEqual(asked, ['true false'])
  // A page that cannot say where its mob is may be this one, and its kills are nobody's to count.
  const various = page('a test knight', ['Various'], { levelText: '5' })
  assert.deepEqual(itemDroppers(facts(loot('a test knight', 'The Ruins of Old Guk'), [various], {}, shared)).map((r) => [r.seen, r.wiki, r.level]), [[1, true, '5']])
  assert.deepEqual(itemDroppers(facts([], [various], {}, shared)).map((r) => r.kills), [undefined])
  // Two pages it could be: neither's level is said.
  const twin = page('a test knight', ["Trakanon's Teeth"], { mobPage: 'A test knight (2)', levelText: '50' })
  assert.deepEqual(itemDroppers(facts(loot('a test knight', "Trakanon's Teeth"), [knight, twin], {}, shared)).map((r) => [r.seen, r.wiki, r.level, r.page]), [[1, true, undefined, undefined]])
})

test('cut to a time or a zone, a mob that dropped it outside the cut never reads "none in N kills" or only on the wiki', () => {
  const inside = loot('a test rat', 'Befallen')
  const record = [...inside, ...loot('a test ghoul', 'Befallen', 8), ...loot('a test orc', 'Crushbone', 1, { disposition: 'destroyed' })]
  const pages = [page('a test bat', ['Befallen']), page('a test ghoul', ['Befallen']), page('a test orc', ['Crushbone'])]
  const rows = sortDroppers(itemDroppers(facts(inside, pages, { 'a test ghoul': 308, 'a test bat': 4, 'a test orc': 2 }, { record })), 'drops')
  assert.deepEqual(rows.map((r) => [r.name, r.seen, r.outside, r.kills]), [['a test rat', 1, undefined, undefined], ['a test ghoul', 0, true, undefined], ['a test bat', 0, undefined, 4], ['a test orc', 0, undefined, 2]])
  assert.deepEqual(viewDroppers(rows, 'wiki').map((r) => r.name), ['a test bat', 'a test orc'])
})

test('the Reward Chest and a line with no name are rows, never mobs', () => {
  const rows = itemDroppers(facts([...loot('Reward Chest', 'The Plane of Hate', 3), ...loot(undefined, 'The Plane of Hate'), ...loot('a test rat', 'The Plane of Hate')], []))
  assert.deepEqual(rows.map((r) => [r.kind, r.seen]), [['mob', 1], ['chest', 3], ['unnamed', 1]])
  assert.equal(mobCount(rows), 1)
  assert.equal(zoneCount([{ zone: 'unknown' }, { zone: 'Befallen' }]), 1, 'loot with no zone is no zone')
})

test('where the copies dropped is counted, a raid with its tiers', () => {
  const raid = loot('a test ghast', 'The Plane of Hate - Group 2 (Adaptive)', 2, { place: 'raid' } as Partial<LootEvent>)
  const open = loot('a test ghast', 'The Plane of Hate', 1, { place: 'open' } as Partial<LootEvent>)
  const [row] = itemDroppers(facts([...raid, ...open], []))
  assert.deepEqual(row.places, [{ place: 'open', count: 1 }, { place: 'raid', count: 2 }])
  assert.deepEqual(row.tiers, ['Group 2 (Adaptive)'])
})

test('most drops, or best chance with the mobs too rarely killed to judge after; the wiki mobs always follow', () => {
  const looted = [...loot('many', 'Befallen', 5), ...loot('rare', 'Befallen', 2), ...loot('once', 'Befallen', 1)]
  const rows = itemDroppers(facts(looted, [page('a test ghost', ['Befallen'])], { many: 500, rare: 10, once: 2 }))
  assert.deepEqual(sortDroppers(rows, 'drops').map((r) => r.name), ['many', 'rare', 'once', 'a test ghost'])
  assert.deepEqual(sortDroppers(rows, 'chance').map((r) => r.name), ['rare', 'many', 'once', 'a test ghost'])
  assert.deepEqual(viewDroppers(rows, 'wiki').map((r) => r.name), ['a test ghost'])
  assert.equal(viewDroppers(rows, 'seen').length + viewDroppers(rows, 'wiki').length, viewDroppers(rows, 'all').length)
})

test('a mob of a later expansion goes last with its name and says nothing of kills', () => {
  const rows = itemDroppers(facts([], [page('a test giant', ['Kael Drakkel'], { outOfEra: true, eraTag: 'Velious' }), page('a test orc', ['Crushbone'])], { 'a test orc': 12 }))
  assert.deepEqual(rows.map((r) => [r.name, r.later, r.kills]), [['a test orc', undefined, 12], ['a test giant', 'Velious', undefined]])
})

test('the wiki adds only the zones the player never looted it in', () => {
  const known = rankedDrops([page('a', ['Plane of Hate', 'Crushbone']), page('b', ['Crushbone']), page('c', ['Kael Drakkel'])], undefined)
  assert.deepEqual(otherZones(known, loot('x', 'The Plane of Hate - Group 4 (Refined)')), [{ zone: 'Crushbone', mobs: 2 }, { zone: 'Kael Drakkel', mobs: 1, later: 'Velious' }])
})

test('a zone open today waits with its droppers when every one of them there is still to come', () => {
  const bat = page('a test bat', ['Misty Thicket'], { outOfEra: true, eraTag: 'Luclin' })
  assert.deepEqual(otherZones(rankedDrops([bat], undefined), []), [{ zone: 'Misty Thicket', mobs: 1, later: 'Luclin' }])
  assert.deepEqual(otherZones(rankedDrops([bat, page('a test rat', ['Misty Thicket'])], undefined), []), [{ zone: 'Misty Thicket', mobs: 2 }])
})

test('a quest of a later expansion goes last and is named, by its banner or by where it starts', () => {
  const uses = [
    { quest: 'Later', source: 'quests' as const, eraTag: 'Velious' },
    { quest: 'Far', source: 'quests' as const, zone: 'Cobalt Scar' },
    { quest: 'Now', source: 'quests' as const, eraTag: 'Classic', zone: 'East Freeport' }
  ]
  assert.deepEqual(itemQuests(uses).map((q) => [q.use.quest, q.later]), [['Now', undefined], ['Later', 'Velious'], ['Far', 'Velious']])
  assert.equal(laterQuest({}), undefined, 'a page that says nothing is in the game')
})

test('upgraded copies are said, plain ones are not', () => {
  assert.equal(lootedNote(loot('a', 'b', 3)), undefined)
  assert.equal(lootedNote([...loot('a', 'b', 2, { item: 'Test Gem +5' }), ...loot('a', 'b'), ...loot('a', 'b', 1, { item: 'Test Gem +1' })]), '1 at +1, 2 at +5')
  assert.equal(lootedNote(loot('a', 'b', 1, { count: 3 })), '3 counting stacks')
})

test('the held copies by storage, every +N of the item, most first', () => {
  const key = (n: string): string => n.replace(/\*$/, '').replace(/ \+\d+$/, '').toLowerCase()
  const lines = heldLines({ bank: { at: 2, counts: { 'test gem +5*': 1, 'other gem': 4 } }, personalDepot: { at: 1, counts: { 'test gem': 79 } }, carried: { at: 2, counts: {} } }, 'test gem', key)
  assert.deepEqual(lines, [
    { storage: 'personalDepot', words: 'in your tradeskill depot', count: 79, at: 1 },
    { storage: 'bank', words: 'in the bank', count: 1, at: 2, tiers: '1 at +5' }
  ])
  assert.deepEqual(heldLines(undefined, 'test gem', key), [])
  assert.equal(unseenStorages({ carried: { at: 1, counts: {} }, bank: { at: 1, counts: {} } }), "Shared Bank, Tradeskill Depot, Dragon's Hoard", 'an export never wrote these: "none" says nothing of them')
  assert.equal(heldTotal(lines), 80)
  const row = (name: string, location: string, lane: string, socketOf?: string) => ({ name, searchKey: name.toLowerCase(), location, count: 1, lane, line: 1, ...(socketOf === undefined ? {} : { socketOf }) })
  const rows = [row('Test Gem +5*', 'Bank3-Slot2', 'bank'), row('Test Gem', 'Personal-Depot1', 'depot'), row('Test Gem', 'Ear-Slot7', 'worn', 'Other Gem'), row('Other Gem', 'Ear', 'worn')]
  assert.deepEqual(heldSlots(rows, 'test gem', key), ['Bank3-Slot2'])
})

test('the bars hold every dated loot, the first and the last at the ends', () => {
  const bins = lootBins(loot('a', 'b', 5), 4)
  assert.deepEqual(bins?.counts.reduce((a, b) => a + b, 0), 5)
  assert.ok((bins?.counts[0] ?? 0) > 0 && (bins?.counts[3] ?? 0) > 0)
  assert.deepEqual(lootBins(loot('a', 'b', 1), 4)?.counts, [1, 0, 0, 0], 'one loot is one bar')
  assert.equal(lootBins([], 4), null)
  assert.equal(mostSeen([]), 1, 'never a bar over nothing')
})

test('the kills that count: every one, a mote tier at its own difficulty, one zone of two mobs with one name', () => {
  const kill = { count: 10, zones: { 'Befallen 4 (Refined)': 6, Befallen: 3, Crushbone: 1 } }
  assert.equal(killsThatCount('Test Gem', kill), 10)
  assert.equal(killsThatCount('Mote of Major Potential', kill), 6)
  assert.equal(killsThatCount('Test Gem', kill, (z) => z === 'Crushbone'), 1)
  assert.equal(killsThatCount('Test Gem', { count: 10 }, (z) => z === 'Crushbone'), undefined, 'a record that places no kill cannot say')
})

test('the page lists every merchant, one of each zone first, and names them without the page title tail', () => {
  const rows = [{ vendor: 'Test A', zone: 'Erudin Palace' }, { vendor: 'Test B', zone: 'Erudin Palace' }, { vendor: 'Test C (South Felwithe)', zone: 'South Felwithe' }, { vendor: 'Test D', zone: 'Icewell Keep', velious: true as const }]
  const s = rankedSellers(rows, (r) => r.velious === true)
  assert.deepEqual(s.map((x) => [sellerName(x.row), x.later]), [['Test A', undefined], ['Test C', undefined], ['Test B', undefined], ['Test D', 'Velious']])
})
