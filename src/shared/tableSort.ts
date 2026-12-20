// shared/tableSort.ts — the ONE sortable-header rule the app's tables follow (dup-ui-a-7, 2026-11-27).
//
// A click on a new column opens it on its NATURAL end (names A→Z, numbers biggest-first, unless the
// table says otherwise); a click on the column already sorted FLIPS it. A table may also name a
// SOURCE order (AA: the wiki's order, requirements/alt-advancement.md 2026-11-26): then the click
// on a column already at its reversed end goes back to that source order instead of flipping again,
// so the cycle reads "natural, reversed, source". Without a source there is no third state.
//
// The remembered store is `lib/useTableSort.ts`; the keys it stores under are listed below, once.

export type SortDir = 'asc' | 'desc'

export interface ColumnSort<K extends string> {
  key: K
  dir: SortDir
}

/**
 * The localStorage key each table's sort is remembered under. A key is a promise to every install
 * that already wrote it: renaming one silently forgets the player's sort, so never rename, only add.
 * The Gear table keeps its own `eq.gear.sort` through the gear area's `useRemembered` (JOS-329).
 */
export const TABLE_SORT_KEYS = {
  aa: 'eq.aa.sort',
  bazaarQuotes: 'eq.bazaar.quotes.sort',
  bazaarOffers: 'eq.bazaar.offers.sort',
  factions: 'eq.factions.sort',
  levelingZones: 'eq.leveling.rangeZones.sort',
  mapsZoneHistory: 'eq.maps.zoneHistory.sort',
  // every table sortable (owner, 2026-12-03)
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
  // the Leveling guide's run time per zone, "Current trio & journey" (PR #25, 2026-12-06)
  guideJourneyTime: 'eq.leveling.guideJourneyTime.sort',
  bestSpellsCatalogue: 'eq.leveling.bestSpellsCatalogue.sort',
  itemZones: 'eq.loot.itemZones.sort',
  lootFlat: 'eq.loot.flat.sort',
  lootEngine: 'eq.loot.engine.sort',
  // the Loot tab's Currencies section (2026-12-06)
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
  // the Factions tab's Kills way to raise: the families, and the mobs inside one (2026-12-04)
  factionKills: 'eq.factions.kills.sort',
  factionKillMobs: 'eq.factions.killMobs.sort',
  factionWays: 'eq.factions.ways.sort',
  petsWorn: 'eq.pets.worn.sort',
  petsPlan: 'eq.pets.plan.sort',
  petsStorage: 'eq.pets.storage.sort',
  petsWish: 'eq.pets.wish.sort',
  petsFacts: 'eq.pets.facts.sort',
  // the Pets tab's Exaltations sockets (2026-12-04)
  petsExalt: 'eq.pets.exalt.sort',
  petsExaltWorn: 'eq.pets.exaltWorn.sort',
  petsExaltWish: 'eq.pets.exaltWish.sort',
  // the Quests Plan page's epic keep list (2026-12-04)
  questEpicKeep: 'eq.quests.epicKeep.sort',
  // the Dungeon Crawl past runs (2026-12-04)
  crawlRuns: 'eq.overview.crawlRuns.sort',
  // the Chat tab's messages (2026-12-06)
  chat: 'eq.chat.sort',
  // the Maps tab's Voidlings list (2026-12-08)
  mapsVoidlings: 'eq.maps.voidlings.sort',
  // the Inventory tab (2026-12-16)
  inventory: 'eq.inventory.sort'
} as const

/** The natural first direction: the named (text) columns ascending, everything else descending. */
export function namesUpNumbersDown<K extends string>(nameKeys: readonly K[]): (key: K) => SortDir {
  return (key) => (nameKeys.includes(key) ? 'asc' : 'desc')
}

const flip = (dir: SortDir): SortDir => (dir === 'asc' ? 'desc' : 'asc')

/**
 * THE RULE: a new column opens on its natural end; the same column again flips. With a `source`
 * order, the same column again when it is already reversed returns `source` (the third click).
 */
export function nextSort<K extends string>(
  cur: ColumnSort<K> | null,
  key: K,
  natural: (key: K) => SortDir,
  source?: ColumnSort<K>
): ColumnSort<K> {
  if (cur?.key !== key) return { key, dir: natural(key) }
  if (source !== undefined && cur.dir !== natural(key)) return source
  return { key, dir: flip(cur.dir) }
}

/**
 * A stored sort read back, or `fallback` for anything that is not one of this table's columns: a
 * value that did not parse, a column a later build removed or renamed, a missing direction (which
 * takes the fallback's).
 */
export function sanitizeColumnSort<K extends string>(raw: unknown, keys: readonly K[], fallback: ColumnSort<K>): ColumnSort<K> {
  if (raw === null || typeof raw !== 'object') return fallback
  const o = raw as { key?: unknown; dir?: unknown }
  const key = keys.find((k) => k === o.key)
  if (key === undefined) return fallback
  return { key, dir: o.dir === 'asc' || o.dir === 'desc' ? o.dir : fallback.dir }
}

// ---- every table sortable (owner, 2026-12-03: "all tabular grids need columns to be sortable always") ----
//
// A table with no sort of its own states, per column, the value the column SHOWS (`SortValue`), and
// `sortByColumn` orders the rows: numbers by size (a date as its time), text case-blind in natural
// order ("Tier 2" before "Tier 10"), an unknown value ('?', '-', blank, null) last in BOTH directions.
// Equal values fall back to the row's main key (usually its name) A to Z in either direction, then
// to the order the rows came in. A table whose rows arrive in an order of their own
// (a search's ranking, the log's order) starts with no column sorted (`null`), and the click on a
// column already at its reversed end goes back to that order, as AA does.

/** What a column sorts by: a number (a date as its time), text, or unknown (null, undefined, NaN, ''). */
export type SortValue = number | string | null | undefined

const TEXT = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

/** Text in reading order: case-blind, digits as numbers ("Tier 2" before "Tier 10"). */
export function compareText(a: string, b: string): number {
  return TEXT.compare(a, b)
}

function isUnknown(v: SortValue): v is null | undefined {
  return v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v))
}

/** Two values in ascending order: unknown last, numbers by size, text by `compareText`, a number before text. */
export function compareSortValues(a: SortValue, b: SortValue): number {
  const ua = isUnknown(a)
  const ub = isUnknown(b)
  if (ua || ub) return ua === ub ? 0 : ua ? 1 : -1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  if (typeof a === 'number') return -1
  if (typeof b === 'number') return 1
  return compareText(a, b)
}

/**
 * The rows in the order `sort` names (a new array; `null` keeps the order they came in). `value` is
 * what the column shows; `tie` (the row's main key, usually its name) settles equal values.
 */
export function sortByColumn<T, K extends string>(
  rows: readonly T[],
  sort: ColumnSort<K> | null,
  value: (row: T, key: K) => SortValue,
  tie?: (row: T) => SortValue
): T[] {
  if (sort === null) return [...rows]
  const sign = sort.dir === 'asc' ? 1 : -1
  const keyed = rows.map((row, i) => ({ row, i, v: value(row, sort.key), t: tie === undefined ? undefined : tie(row) }))
  keyed.sort((a, b) => {
    const ua = isUnknown(a.v)
    if (ua !== isUnknown(b.v)) return ua ? 1 : -1
    return sign * compareSortValues(a.v, b.v) || compareSortValues(a.t, b.t) || a.i - b.i
  })
  return keyed.map((k) => k.row)
}

/**
 * The header click for a table that may start in its own order (`initial` null): as `nextSort`,
 * and with no `initial` column the click on a column already at its reversed end returns `null`,
 * the rows' own order (natural, reversed, own order).
 */
export function nextColumnSort<K extends string>(
  cur: ColumnSort<K> | null,
  key: K,
  natural: (key: K) => SortDir,
  initial: ColumnSort<K> | null
): ColumnSort<K> | null {
  if (initial === null && cur?.key === key && cur.dir !== natural(key)) return null
  return nextSort(cur, key, natural)
}

/** A stored sort read back for a table that may start in its own order: as `sanitizeColumnSort`, `initial` for anything else. */
export function sanitizeColumnSortOrNone<K extends string>(raw: unknown, keys: readonly K[], initial: ColumnSort<K> | null): ColumnSort<K> | null {
  if (raw === null || typeof raw !== 'object' || !keys.some((k) => k === (raw as { key?: unknown }).key)) return initial
  return sanitizeColumnSort(raw, keys, initial ?? { key: (raw as { key: K }).key, dir: 'asc' })
}
