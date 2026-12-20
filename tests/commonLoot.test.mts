// A mob page's COMMON LOOT, end to end (owner, 2026-12-15, Battle Master Ska`tu: the Maps upgrade marker named a Sarnak
// Skullsplitter his card did not list; the wiki files it under `|common_loot`, "Ultra Rare", 1%). The parser keeps the
// line's rarity and chance, the catalog carries them (`commonRarity`), the zone pack marks the drop common, the card and
// the Drops by mob list show it as its own short list, and the upgrade hover says where the item comes from.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { knowledgeFromCatalog } from '../src/main/mobLookupLocal'
import { parseCommonLoot, parseMobLoot, parseMobWikitext } from '../src/main/mobLookupParse'
import { buildLootHere, commonLootText, upgradeTitle, type LootUpgrade } from '../src/shared/lootHere'
import { hideMobDrops, mobDropNames, splitMobDrops } from '../src/shared/mobDrops'
import type { MobEntry } from '../src/shared/mobTypes'
import type { ZoneLootMob } from '../src/shared/zoneLoot'
import { dropsOf, type ZoneLootSources } from '../src/shared/zoneLootBuild'
import { zoneDropsByMob } from '../src/shared/zonePlace'

// Battle Master Ska`tu's page, cut down (scripts/sources/cache/mobs/page-41628.wikitext).
const SKATU = `{{Namedmobpage
| name              = Battle Master Ska\`tu
| known_loot =
<ul>
<li> {{:Jeldorin}}                      <span class='drare'>(Ultra Rare)</span> <span class='ddb'>[1] 1x 90% (3%)</span>
</li>
<li> {{:Nathsar Gauntlets}}             <span class='drare'>(Common)</span> <span class='ddb'>[1] 1x 90% (47%)</span>
</li>
</ul>
| common_loot =
<ul>
<li> {{:Sarnak Battlehammer}}          <span class='drare'>(Ultra Rare)</span> <span class='ddb'>[1] 1x 90% (1%)</span></li>
<li> {{:Sarnak Skullsplitter}}          <span class='drare'>(Ultra Rare)</span> <span class='ddb'>[1] 1x 90% (1%)</span></li>
<li> {{:Jeldorin}}          <span class='drare'>(Ultra Rare)</span></li>
<li> {{:Plain Rock}}</li>
</ul>
}}`

test('the common loot parse keeps the rarity word and the DB span\'s chance; the known loot parse is unchanged', () => {
  const common = parseCommonLoot(/\| common_loot =([\s\S]*?)\n}}/.exec(SKATU)?.[1] ?? '')
  assert.deepEqual(common, [
    { item: 'Sarnak Battlehammer', rarity: 'Ultra Rare · 1%' },
    { item: 'Sarnak Skullsplitter', rarity: 'Ultra Rare · 1%' },
    { item: 'Jeldorin', rarity: 'Ultra Rare' },
    { item: 'Plain Rock' }
  ])
  assert.deepEqual(parseCommonLoot("{{:Rock}} <span class='drare'></span> <span class='ddb'>[1] 1x 90% (0.7%)</span>"), [{ item: 'Rock', rarity: '0.7%' }], 'a chance alone')
  assert.deepEqual(parseMobLoot("{{:Jeldorin}} <span class='drare'>(Ultra Rare)</span> <span class='ddb'>[1] 1x 90% (3%)</span>"), [{ item: 'Jeldorin', rarity: 'Ultra Rare' }])
})

test('a mob page states its common loot apart from its table; an item on both stays in the table', () => {
  const facts = parseMobWikitext(SKATU)
  assert.deepEqual(facts.dropsWiki?.map((d) => d.item), ['Jeldorin', 'Nathsar Gauntlets'])
  assert.deepEqual(facts.dropsCommon?.map((d) => d.item), ['Sarnak Battlehammer', 'Sarnak Skullsplitter', 'Plain Rock'])
})

const SKATU_ENTRY: MobEntry = {
  page: 'Battle Master Ska`tu',
  name: 'Battle Master Ska`tu',
  zones: ['Chardok'],
  drops: ['Jeldorin', 'Nathsar Gauntlets'],
  commonDrops: ['Sarnak Battlehammer', 'Sarnak Skullsplitter', 'Jeldorin', 'Plain Rock'],
  commonRarity: ['Ultra Rare · 1%', 'Ultra Rare · 1%', 'Ultra Rare', '']
}

test('the catalog answer carries the common loot with each line\'s rarity, by position', () => {
  const k = knowledgeFromCatalog('Battle Master Ska`tu', SKATU_ENTRY)
  assert.deepEqual(k.dropsCommon, [
    { item: 'Sarnak Battlehammer', rarity: 'Ultra Rare · 1%' },
    { item: 'Sarnak Skullsplitter', rarity: 'Ultra Rare · 1%' },
    { item: 'Plain Rock' }
  ])
  assert.equal(knowledgeFromCatalog('x', { page: 'x', name: 'x', drops: ['A'] }).dropsCommon, undefined)
})

test('the card\'s split: common loot only when asked, your counts ride on its rows, junk hides it too', () => {
  const k = { dropsWiki: [{ item: 'Jeldorin' }], dropsCommon: [{ item: 'Sarnak Skullsplitter', rarity: 'Ultra Rare · 1%' }, { item: 'Plain Rock' }], dropsSeen: [{ item: 'Sarnak Skullsplitter +1', count: 1, lastTs: 1 }] }
  const plain = splitMobDrops(k)
  assert.deepEqual(plain.common, [], 'a surface that does not draw common loot splits as before')
  assert.deepEqual(plain.extraSeen.map((d) => d.item), ['Sarnak Skullsplitter'])
  const split = splitMobDrops(k, { common: true })
  assert.deepEqual(split.common, [{ item: 'Sarnak Skullsplitter', rarity: 'Ultra Rare · 1%', seenCount: 1, tiers: [1] }, { item: 'Plain Rock' }])
  assert.deepEqual(split.extraSeen, [], 'a common loot item you looted is not "also looted by you"')
  assert.deepEqual(mobDropNames(split), ['Jeldorin', 'Sarnak Skullsplitter', 'Plain Rock'])
  const hid = hideMobDrops(split, (i) => i === 'Plain Rock')
  assert.deepEqual([hid.common.map((d) => d.item), hid.hidden], [['Sarnak Skullsplitter'], 1])
})

const SOURCES: ZoneLootSources = {
  item: () => null,
  respawn: () => null,
  raidMobs: new Set(),
  groups: { 'Chardok - Group 2': ['Sarnak Bracer of Honor', 'Jeldorin'] },
  outOfEra: () => false
}

test('the zone pack marks a common loot drop common with its line\'s rarity; a group\'s members take the group line\'s', () => {
  const entry: MobEntry = { ...SKATU_ENTRY, commonDrops: ['Sarnak Skullsplitter', 'Chardok - Group 2'], commonRarity: ['Ultra Rare · 1%', 'Rare'] }
  const drops = dropsOf(entry, SOURCES, new Map())
  const of = (n: string): unknown => {
    const d = drops.find((x) => x.name === n)
    return d === undefined ? undefined : { common: d.common, rarity: d.rarity }
  }
  assert.deepEqual(of('Jeldorin'), { common: undefined, rarity: undefined }, 'known loot wins: listed once, not common')
  assert.deepEqual(of('Sarnak Skullsplitter'), { common: true, rarity: 'Ultra Rare · 1%' })
  assert.deepEqual(of('Sarnak Bracer of Honor'), { common: true, rarity: 'Rare' })
})

const packMob = (name: string, drops: { name: string; common?: true; rarity?: string }[]): ZoneLootMob =>
  ({ key: name.toLowerCase(), name, aliases: [], level: '54', lo: 54, hi: 54, section: 'rare', outOfEra: false, drops: drops.map((d) => ({ ...d, key: d.name.toLowerCase(), stats: [], magic: true })) }) as ZoneLootMob

test('the upgrade a mob drops says when it is off that mob\'s common loot, and how rare', () => {
  const skatu = packMob('Battle Master Ska`tu', [{ name: 'Jeldorin' }, { name: 'Sarnak Skullsplitter', common: true, rarity: 'Ultra Rare · 1%' }])
  const legionnaire = packMob('a Di`zok legionnaire', [{ name: 'Sarnak Skullsplitter' }])
  const up: LootUpgrade = { gain: 12.5, slot: 'Secondary', worn: "Wu's Fist of Mastery" }
  const lh = buildLootHere([skatu, legionnaire], () => true, { upgrade: (key) => (key === 'sarnak skullsplitter' ? up : undefined), wished: new Set() })
  const best = lh.mobUpgrade.get('battle master ska`tu')
  assert.deepEqual(best?.common, { rarity: 'Ultra Rare · 1%' })
  assert.equal(lh.mobUpgrade.get('a di`zok legionnaire')?.common, undefined, 'its own table: no note')
  assert.equal(upgradeTitle(best?.item ?? '', up, best?.common), "Sarnak Skullsplitter (common loot, Ultra Rare 1%) scores 12.5 more than your Wu's Fist of Mastery (Secondary) on your Best in slot board.")
  assert.equal(commonLootText({}), 'common loot')
})

test('Drops by mob: a common loot line keeps its flag and rarity', () => {
  const skatu = packMob('Battle Master Ska`tu', [{ name: 'Jeldorin' }, { name: 'Sarnak Skullsplitter', common: true, rarity: 'Ultra Rare · 1%' }])
  const drops = zoneDropsByMob([skatu], 'all', { placesOf: () => [], seenOf: () => undefined })
  assert.deepEqual(drops.groups[0].drops, [
    { key: 'jeldorin', name: 'Jeldorin', wiki: true },
    { key: 'sarnak skullsplitter', name: 'Sarnak Skullsplitter', wiki: true, common: true, rarity: 'Ultra Rare · 1%' }
  ])
})
