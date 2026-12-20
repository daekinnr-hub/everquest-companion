// tableSort.test.mts — the one sortable-header rule and the remembered sort's read-back
// (src/shared/tableSort.ts, dup-ui-a-7, 2026-11-27).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compareSortValues, compareText, namesUpNumbersDown, nextColumnSort, nextSort, sanitizeColumnSort, sanitizeColumnSortOrNone, sortByColumn, TABLE_SORT_KEYS, type ColumnSort } from '../src/shared/tableSort'
import { AA_WIKI_ORDER, type AaSort } from '../src/shared/aaBoard'
import { DEFAULT_HISTORY_SORT, HISTORY_SORT_KEYS } from '../src/shared/zoneHistory'
import { DEFAULT_ZONE_SORT, ZONE_SORT_KEYS } from '../src/renderer/src/features/leveling/rangeStatsRows'

type K = 'name' | 'kills'
const natural = namesUpNumbersDown<K>(['name'])

test('a new column opens on its natural end; the same column again flips', () => {
  assert.deepEqual(nextSort<K>(null, 'name', natural), { key: 'name', dir: 'asc' })
  assert.deepEqual(nextSort<K>({ key: 'name', dir: 'asc' }, 'kills', natural), { key: 'kills', dir: 'desc' })
  let s: ColumnSort<K> = { key: 'kills', dir: 'desc' }
  s = nextSort(s, 'kills', natural)
  assert.deepEqual(s, { key: 'kills', dir: 'asc' })
  s = nextSort(s, 'kills', natural)
  assert.deepEqual(s, { key: 'kills', dir: 'desc' }, 'no source order: a two-state flip, forever')
})

test('a table with a source order cycles natural, reversed, source (AA: back to the wiki order)', () => {
  const up = (): 'asc' => 'asc'
  const click = (s: AaSort, key: 'name' | 'level'): AaSort => nextSort<AaSort['key']>(s, key, up, AA_WIKI_ORDER)
  let s = click(AA_WIKI_ORDER, 'level')
  assert.deepEqual(s, { key: 'level', dir: 'asc' })
  s = click(s, 'level')
  assert.deepEqual(s, { key: 'level', dir: 'desc' })
  s = click(s, 'level')
  assert.deepEqual(s, AA_WIKI_ORDER, 'the third click is the wiki order (requirements/alt-advancement.md 2026-11-26)')
  assert.deepEqual(click({ key: 'level', dir: 'desc' }, 'name'), { key: 'name', dir: 'asc' }, 'another column starts fresh')
})

test('a stored sort reads back, and anything that is not one of the columns is the default', () => {
  const keys: readonly K[] = ['name', 'kills']
  const dflt: ColumnSort<K> = { key: 'kills', dir: 'desc' }
  assert.deepEqual(sanitizeColumnSort(JSON.parse('{"key":"name","dir":"desc"}'), keys, dflt), { key: 'name', dir: 'desc' })
  for (const raw of [null, undefined, 'kills', 7, [], {}, { key: 'gone', dir: 'asc' }, { key: 'NAME', dir: 'asc' }]) {
    assert.deepEqual(sanitizeColumnSort(raw, keys, dflt), dflt, JSON.stringify(raw) ?? 'undefined')
  }
  assert.deepEqual(sanitizeColumnSort({ key: 'name', dir: 'sideways' }, keys, dflt), { key: 'name', dir: 'desc' }, 'a bad direction takes the default one')
})

test('a stored column a later build removed falls back to each table\'s default', () => {
  const gone = { key: 'coinPerMinute', dir: 'asc' }
  assert.deepEqual(sanitizeColumnSort(gone, ZONE_SORT_KEYS, DEFAULT_ZONE_SORT), DEFAULT_ZONE_SORT)
  assert.deepEqual(sanitizeColumnSort(gone, HISTORY_SORT_KEYS, DEFAULT_HISTORY_SORT), DEFAULT_HISTORY_SORT)
  assert.deepEqual(sanitizeColumnSort({ key: 'coinPeak', dir: 'asc' }, ZONE_SORT_KEYS, DEFAULT_ZONE_SORT), { key: 'coinPeak', dir: 'asc' })
  assert.deepEqual(sanitizeColumnSort({ key: 'coinPeak', dir: 'asc' }, HISTORY_SORT_KEYS, DEFAULT_HISTORY_SORT), DEFAULT_HISTORY_SORT, 'a Leveling-only column is not a Maps column')
})

test('each table keeps its sort under its own fixed key (a rename forgets every player\'s sort)', () => {
  assert.deepEqual(TABLE_SORT_KEYS, {
    aa: 'eq.aa.sort',
    bazaarQuotes: 'eq.bazaar.quotes.sort',
    bazaarOffers: 'eq.bazaar.offers.sort',
    factions: 'eq.factions.sort',
    levelingZones: 'eq.leveling.rangeZones.sort',
    mapsZoneHistory: 'eq.maps.zoneHistory.sort',
    quests: 'eq.quests.browse.sort',
    bazaarTiers: 'eq.bazaar.tiers.sort',
    buffConflicts: 'eq.buffs.conflicts.sort',
    buffStats: 'eq.buffs.stats.sort',
    buffMessages: 'eq.buffs.messages.sort',
    carryAll: 'eq.character.carry.sort',
    bisTotals: 'eq.gear.bisTotals.sort',
    voidMotes: 'eq.gear.motes.sort',
    reincarnations: 'eq.leveling.reincarnations.sort',
    reincarnationPenalty: 'eq.leveling.reincarnationPenalty.sort',
    guideClimbs: 'eq.leveling.guideClimbs.sort',
    guideTokens: 'eq.leveling.guideTokens.sort',
    guideHeatmap: 'eq.leveling.guideHeatmap.sort',
    guideJourneyTime: 'eq.leveling.guideJourneyTime.sort',
    bestSpellsCatalogue: 'eq.leveling.bestSpellsCatalogue.sort',
    itemZones: 'eq.loot.itemZones.sort',
    lootFlat: 'eq.loot.flat.sort',
    lootEngine: 'eq.loot.engine.sort',
    lootCurrencies: 'eq.loot.currencies.sort',
    macrosGameNow: 'eq.macros.gameNow.sort',
    skyCleanup: 'eq.sky.cleanup.sort',
    skyQuestItems: 'eq.sky.questItems.sort',
    skills: 'eq.skills.sort',
    spellTiers: 'eq.spells.tiers.sort',
    spellUpgrades: 'eq.spells.upgrades.sort',
    tradeskillHistory: 'eq.tradeskills.history.sort',
    tradeskillRecipes: 'eq.tradeskills.recipes.sort',
    tradeskillGather: 'eq.tradeskills.gather.sort',
    tradeskillShopping: 'eq.tradeskills.shopping.sort',
    factionKills: 'eq.factions.kills.sort',
    factionKillMobs: 'eq.factions.killMobs.sort',
    factionWays: 'eq.factions.ways.sort',
    petsWorn: 'eq.pets.worn.sort',
    petsPlan: 'eq.pets.plan.sort',
    petsStorage: 'eq.pets.storage.sort',
    petsWish: 'eq.pets.wish.sort',
    petsFacts: 'eq.pets.facts.sort',
    chat: 'eq.chat.sort',
    petsExalt: 'eq.pets.exalt.sort',
    petsExaltWorn: 'eq.pets.exaltWorn.sort',
    petsExaltWish: 'eq.pets.exaltWish.sort',
    questEpicKeep: 'eq.quests.epicKeep.sort',
    crawlRuns: 'eq.overview.crawlRuns.sort',
    mapsVoidlings: 'eq.maps.voidlings.sort',
    inventory: 'eq.inventory.sort'
  })
  const all = [...Object.values(TABLE_SORT_KEYS), 'eq.gear.sort', 'eq.achievements.sort']
  assert.equal(new Set(all).size, all.length, 'no two tables share a key, nor Gear or Achievements')
})

// ---- every table sortable (owner, 2026-12-03) ----

test('text sorts case-blind in reading order; numbers by size; unknown last', () => {
  assert.ok(compareText('Tier 2', 'Tier 10') < 0, 'digits read as numbers')
  assert.equal(compareText('apple', 'Apple'), 0, 'case-blind')
  const vals = ['b', null, 10, 'A', undefined, 2, '', Number.NaN]
  assert.deepEqual([...vals].sort(compareSortValues).slice(0, 4), [2, 10, 'A', 'b'], 'numbers, then text; the four unknowns after')
})

test('sortByColumn: both directions, unknown last both ways, ties by the main key, then the incoming order', () => {
  interface R { name: string; level: number | null }
  const rows: R[] = [
    { name: 'b', level: 5 },
    { name: 'unknown', level: null },
    { name: 'a', level: 5 },
    { name: 'c', level: 1 }
  ]
  const by = (r: R, k: 'level' | 'name'): number | string | null => (k === 'level' ? r.level : r.name)
  const names = (s: ColumnSort<'level' | 'name'> | null): string[] => sortByColumn(rows, s, by, (r) => r.name).map((r) => r.name)
  assert.deepEqual(names({ key: 'level', dir: 'asc' }), ['c', 'a', 'b', 'unknown'])
  assert.deepEqual(names({ key: 'level', dir: 'desc' }), ['a', 'b', 'c', 'unknown'], 'reversed; ties still A to Z; "?" still last')
  assert.deepEqual(names(null), ['b', 'unknown', 'a', 'c'], 'no column: the incoming order')
  assert.notEqual(sortByColumn(rows, null, by), rows, 'a new array')
})

test('a table in its own order cycles natural, reversed, own order; a table with a default column only flips', () => {
  type K = 'name' | 'level'
  const nat = namesUpNumbersDown<K>(['name'])
  let s: ColumnSort<K> | null = null
  s = nextColumnSort(s, 'level', nat, null)
  assert.deepEqual(s, { key: 'level', dir: 'desc' })
  s = nextColumnSort(s, 'level', nat, null)
  assert.deepEqual(s, { key: 'level', dir: 'asc' })
  assert.equal(nextColumnSort(s, 'level', nat, null), null, 'third click: the incoming order')
  const dflt: ColumnSort<K> = { key: 'name', dir: 'asc' }
  assert.deepEqual(nextColumnSort({ key: 'level', dir: 'asc' }, 'level', nat, dflt), { key: 'level', dir: 'desc' }, 'no own order: flip')
})

test('a stored sort for a table in its own order reads back, anything else is the initial state', () => {
  const keys = ['name', 'level'] as const
  assert.deepEqual(sanitizeColumnSortOrNone({ key: 'level', dir: 'asc' }, keys, null), { key: 'level', dir: 'asc' })
  for (const raw of [null, 'x', 3, {}, { key: 'gone', dir: 'asc' }]) assert.equal(sanitizeColumnSortOrNone(raw, keys, null), null)
  assert.deepEqual(sanitizeColumnSortOrNone(null, keys, { key: 'name', dir: 'asc' }), { key: 'name', dir: 'asc' })
})
