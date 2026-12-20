// The wiki's GitHub data pack folded into our data (scripts/sources/eozImport.ts; owner, 2026-11-28:
// "make sure we don't REVERT changes ... if we can parse the data better our rules win").

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  gate,
  importLootSets,
  importMobs,
  lootSetChanges,
  nearSpelling,
  packClass,
  packFieldChanges,
  packRevVerdict,
  withoutPackFields,
  type HeldRev,
  type ImportPack
} from '../scripts/sources/eozImport'
import { sameZone } from '../scripts/sources/eozCompare'
import { listedPages } from '../scripts/sources/deltaSkip'
import type { MobEntry } from '../src/shared/types'

const held = (m: Record<string, HeldRev>) => (t: string): HeldRev | undefined => m[t]
const opts = { packFirst: false, sameZone }

const pack = (npcs: ImportPack['npcs'], lootSets?: ImportPack['lootSets']): ImportPack => ({
  meta: { generatedAt: '2026-11-28T14:32:45+00:00', version: 'wiki-x' },
  npcs,
  ...(lootSets ? { lootSets } : {})
})

test('a pack revision against ours: newer, same, older, or unrecorded', () => {
  assert.equal(packRevVerdict(10, 9), 'newer')
  assert.equal(packRevVerdict(10, 10), 'same')
  assert.equal(packRevVerdict(9, 10), 'older')
  assert.equal(packRevVerdict(9, undefined), 'unrecorded')
})

test('the gate: never older than ours; a delta-added page with no recorded revision only when the pack is the later', () => {
  const h = held({ A: { rev: 5 }, B: {}, C: { unindexed: true } })
  assert.equal(gate('A', 4, h, false), 'older')
  assert.equal(gate('A', 5, h, false), 'taken')
  assert.equal(gate('B', 1, h, false), 'taken', 'a listed page with no recorded revision was not edited since the baseline')
  assert.equal(gate('Nowhere', 1, h, false), 'taken')
  assert.equal(gate('C', 1, h, false), 'unindexed')
  assert.equal(gate('C', 1, h, true), 'taken')
  assert.equal(gate('a_x', 1, held({ 'A x': { rev: 2 } }), false), 'older', 'titles fold as MediaWiki spells them')
})

test("the pack's class: markup off, no-claim values dropped, the wiki's word kept", () => {
  assert.equal(packClass("''Merchant''"), 'Merchant')
  assert.equal(packClass('[[Merchant]]'), 'Merchant')
  assert.equal(packClass('[[Shadow Knight|SK]]'), 'SK')
  assert.equal(packClass('GM Warrior'), 'GM Warrior')
  assert.equal(packClass('Shadowknight'), 'Shadowknight')
  for (const none of ['', '?', '??', 'Unknown', "''Need Info''", 'Various', undefined, 3]) assert.equal(packClass(none), undefined, String(none))
})

const bear: MobEntry = { page: 'A Brown Bear', name: 'a Brown Bear', level: '3-8', zones: ['Various'] }
const prince: MobEntry = { page: "Prince Selrach Di'zok", name: 'Prince Selrach Di`zok', zones: ['Chardok'] }

test('importMobs adds class, raid zones and the category zones ours lack, last in the record', () => {
  const p = pack([
    { wikiTitle: 'A Brown Bear', revisionId: 7, class: 'Warrior', zone: "Ak'Anon", categoryZones: ['Rathe Mountains', "Ak'Anon"] },
    { wikiTitle: "Prince Selrach Di'zok", revisionId: 8, class: 'Warrior', zone: 'Chardok', raidInstance: true, categoryZones: ['Chardok'], instanceSources: [{ wikiTitle: "Prince Selrach Di'zok", revisionId: 8, reason: 'Raid Encounters category' }] }
  ])
  const r = importMobs([bear, prince], p, held({}), opts)
  assert.deepEqual(r.mobs[0], { ...bear, class: 'Warrior', categoryZones: ['Rathe Mountains', "Ak'Anon"] })
  assert.deepEqual(r.mobs[1], { ...prince, class: 'Warrior', raidZones: ['Chardok'] }, 'categories that only repeat our zone add nothing')
  assert.deepEqual(Object.keys(r.mobs[1]).slice(-2), ['class', 'raidZones'])
  assert.deepEqual(r.skipped, [])
})

test('importMobs never reverts: a page we hold at a newer revision keeps none of the pack values, stale ones are taken off', () => {
  const stale = { ...bear, class: 'Old' }
  const p = pack([{ wikiTitle: 'A Brown Bear', revisionId: 7, class: 'Warrior', categoryZones: ['Rathe Mountains'] }])
  const r = importMobs([stale], p, held({ 'A Brown Bear': { rev: 9 } }), opts)
  assert.deepEqual(r.mobs[0], bear)
  assert.deepEqual(r.skipped, [{ title: 'A Brown Bear', why: 'older', pack: 7, ours: 9 }])
})

test('a page we hold at a newer revision keeps the pack fields its newer text still states, and only those', () => {
  // 2026-12-14: a delta re-read Gorenaire for a faction edit; the page still said Cleric, Raid Encounters
  // and Dreadlands, and the import used to drop all three until the next pack.
  const dragon: MobEntry = { page: 'Gorenaire', name: 'Gorenaire', zones: ['Skyfire Mountains'] }
  const p = pack([
    { wikiTitle: 'Gorenaire', revisionId: 7, class: 'Cleric', zone: 'Skyfire Mountains', raidInstance: true, categoryZones: ['Dreadlands'], instanceSources: [{ wikiTitle: 'Gorenaire', revisionId: 7, reason: 'Raid Encounters category' }] }
  ])
  const newer = held({ Gorenaire: { rev: 9 } })
  const page = '{{Namedmobpage\n| name              = Gorenaire\n| class             = [[Cleric]]\n| zone              = [[Skyfire Mountains]]\n}}\n[[Category: Raid Encounters]]\n[[Category:Dreadlands]]\n'
  const r = importMobs([dragon], p, newer, { ...opts, heldText: (t) => (t === 'Gorenaire' ? page : undefined) })
  assert.deepEqual(r.mobs[0], { ...dragon, class: 'Cleric', raidZones: ['Skyfire Mountains'], categoryZones: ['Dreadlands'] })
  assert.deepEqual(r.skipped, [{ title: 'Gorenaire', why: 'older', pack: 7, ours: 9 }], 'still reported as newer than the pack')
  assert.deepEqual(r.restated, ['Gorenaire'])
  // the newer revision changed the class and left the raid and Dreadlands categories: its own class, nothing it no longer states
  const edited = '{{Namedmobpage\n| class = [[Shaman]]\n| zone = [[Skyfire Mountains]]\n}}\n[[Category:Skyfire Mountains]]\n'
  assert.deepEqual(importMobs([dragon], p, newer, { ...opts, heldText: () => edited }).mobs[0], { ...dragon, class: 'Shaman' })
  // a raid row whose zone the record no longer names is not kept, even in the raid category
  const moved: MobEntry = { ...dragon, zones: ['Dreadlands'] }
  assert.equal(importMobs([moved], p, newer, { ...opts, heldText: () => page }).mobs[0].raidZones, undefined)
  // no cached text: as before, nothing
  assert.deepEqual(importMobs([dragon], p, newer, opts).mobs[0], dragon)
})

test('importMobs is idempotent: a second run over its own output changes nothing', () => {
  const p = pack([{ wikiTitle: 'A Brown Bear', revisionId: 7, class: 'Warrior', categoryZones: ['Rathe Mountains'] }])
  const once = importMobs([bear], p, held({}), opts).mobs
  const twice = importMobs(once, p, held({}), opts).mobs
  assert.deepEqual(twice, once)
  assert.deepEqual(withoutPackFields(once[0]), bear)
})

test("a zone page's Raid Instance row is checked against that zone page's revision", () => {
  const giant: MobEntry = { page: 'Fire Giant Warrior', name: 'a fire giant warrior', zones: ["Nagafen's Lair"] }
  const rows = [
    { wikiTitle: 'Fire Giant Warrior', revisionId: 3, zone: "Nagafen's Lair (Sol B)", raidInstance: true, instanceSources: [{ wikiTitle: "Nagafen's Lair", revisionId: 100, section: 'Raid Instance' }] },
    { wikiTitle: 'Fire Giant Warrior', revisionId: 3, zone: "Nagafen's Lair (Sol B)", raidInstance: false }
  ]
  assert.deepEqual(importMobs([giant], pack(rows), held({}), opts).mobs[0].raidZones, ["Nagafen's Lair (Sol B)"])
  const r = importMobs([giant], pack(rows), held({ "Nagafen's Lair": { rev: 101 } }), opts)
  assert.equal(r.mobs[0].raidZones, undefined)
  assert.equal(r.raidRowsSkipped, 1)
})

test('category zones: a half of `Greater Faydark / Kelethin` or a one-letter spelling is ours already', () => {
  const m: MobEntry = { page: 'A bandit (Greater Faydark)', name: 'a bandit', zones: ['Greater Faydark'] }
  const merc: MobEntry = { page: 'A barbarian mercenary', name: 'a barbarian mercenary', zones: ['Kael Drakkel'] }
  const p = pack([
    { wikiTitle: 'A bandit (Greater Faydark)', revisionId: 1, categoryZones: ['Greater Faydark / Kelethin'] },
    { wikiTitle: 'A barbarian mercenary', revisionId: 1, categoryZones: ['Kael Drakkal'] }
  ])
  const r = importMobs([m, merc], p, held({}), opts)
  assert.equal(r.mobs[0].categoryZones, undefined)
  assert.equal(r.mobs[1].categoryZones, undefined)
  assert.ok(nearSpelling('Kael Drakkel', 'Kael Drakkal'))
  assert.ok(!nearSpelling('Halas', 'Hales'), 'short names never fold')
  assert.ok(!nearSpelling('West Karana', 'East Karana'))
})

test('loot sets: lean entries, a newer set page in our cache leaves the set out', () => {
  const sets = {
    'Armor of Stability': { items: ['Boots of Stability', 'Bracer of Stability'], complete: true, source: { wikiTitle: 'Armor of Stability', revisionId: 5 } },
    'Rusty Weapons': { items: [], complete: false, possibleItems: ['Rusty Axe'], source: { wikiTitle: 'Rusty Weapons', revisionId: 6 } },
    'Classic Raid Tier Treasures': { items: ['Ruby'], complete: true, possibleItems: ['Ruby'], source: { wikiTitle: 'Classic Raid Tier Treasures', revisionId: 7 } }
  }
  const r = importLootSets(pack([], sets), held({ 'Classic Raid Tier Treasures': { rev: 8 } }), false, 'src')
  assert.deepEqual(r.file.sets, {
    'Armor of Stability': { items: ['Boots of Stability', 'Bracer of Stability'], rev: 5 },
    'Rusty Weapons': { items: [], incomplete: true, possibleItems: ['Rusty Axe'], rev: 6 }
  })
  assert.deepEqual(r.skipped, [{ title: 'Classic Raid Tier Treasures', why: 'older', pack: 7, ours: 8 }])
  assert.equal(r.file.packBuiltAt, '2026-11-28T14:32:45+00:00')
  const c = lootSetChanges({ ...r.file, sets: { 'Armor of Stability': { items: ['Boots of Stability'], rev: 4 }, Gone: { items: [], rev: 1 } } }, r.file)
  assert.deepEqual([c.added, c.changed, c.removed], [1, 1, 1])
})

test('the report counts pack fields gained, changed and lost', () => {
  const before: MobEntry[] = [{ ...bear, class: 'Warrior' }, { ...prince, class: 'Rogue' }, { page: 'Gone', name: 'g', raidZones: ['X'] }]
  const after: MobEntry[] = [bear, { ...prince, class: 'Warrior', raidZones: ['Chardok'] }]
  const c = packFieldChanges(before, after)
  assert.deepEqual([c.class.added, c.class.changed, c.class.removed], [0, 1, 1])
  assert.deepEqual([c.raidZones.added, c.raidZones.changed, c.raidZones.removed], [1, 0, 1])
})

test('listedPages: the item cache names the pages a delta added to batch-delta.json, so their revisions are recorded', () => {
  const dir = mkdtempSync(join(tmpdir(), 'eoz-import-'))
  try {
    writeFileSync(join(dir, 'item-pages.json'), JSON.stringify([{ pageid: 1, title: 'Old Item' }]))
    assert.deepEqual(listedPages(dir, 'item-pages.json'), [{ pageid: 1, title: 'Old Item' }])
    writeFileSync(join(dir, 'batch-delta.json'), JSON.stringify([{ pageid: 1, title: 'Old Item' }, { pageid: 9, title: 'New Item', revisions: [] }, { title: 'No id' }]))
    assert.deepEqual(listedPages(dir, 'item-pages.json'), [{ pageid: 1, title: 'Old Item' }, { pageid: 9, title: 'New Item' }])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
