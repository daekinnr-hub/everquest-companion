// shared/itemPage.ts — THE LOOT ITEM PAGE'S LISTS (owner, 2026-12-16; requirements/item-page.md), pure: who drops the
// item as ONE list (what the player saw joined with what the wiki lists), the zones the wiki adds to the player's own,
// its quests with the ones not in the game yet last, and where the copies in the last inventory export are. The page
// (renderer features/loot/itemPage/) only draws them. Relative imports; tests/itemPage.test.mts.

import type { CarryRow } from './carryAll'
import { lootedPlaces } from './droppedBy'
import { sourceMobId, type WitnessedSource } from './itemSources'
import { itemTierFromName } from './itemStats'
import { isAcquisition } from './lootDisposition'
import { PLACE_ORDER, type DropPlace } from './lootPlace'
import { UNKNOWN_ZONE } from './lootRates'
import { mobKey } from './mobKey'
import type { DropChance } from './moteDropTiers'
import { parseItemName } from './outputs/inventory'
import { HELD_STORAGES, HELD_STORAGE_LABEL, type HeldStorage, type StorageSnapshots } from './outputs/storageSnapshots'
import { currentEra, eraBadgeOverrides, eraFromTag, eraVerdict, questStartsLater, zoneEra } from './planner/era'
import { laterWord } from './planner/sourceText'
import { isRewardChest } from './rewardChest'
import type { ItemQuestUse, LootEvent } from './types'
import { zoneBaseName, zoneIsPlace, zoneKey, zoneShortNameFromCatalog } from './zones'

/** One place by whichever spelling: the log's `The Plane of Hate 4 (Refined)` and the wiki's `Plane of Hate` are one. */
export function placeKey(zone: string): string {
  return zoneShortNameFromCatalog(zone) ?? zoneShortNameFromCatalog(zoneBaseName(zone)) ?? zoneKey(zone)
}

/** "1 quest", "3 quests". */
export const countOf = (n: number, word: string): string => `${String(n)} ${word}${n === 1 ? '' : 's'}`

// ---- who drops it ------------------------------------------------------------------------

/** One dropper: a mob the player saw drop it, one only the wiki names, the Reward Chest, or loot whose line named nothing. */
export interface DropperRow {
  key: string
  name: string
  kind: 'mob' | 'chest' | 'unnamed'
  /** loot lines of it from this mob; 0 for a mob only the wiki names */
  seen: number
  lastTs?: number
  /** where the player looted it off this mob, else where the wiki says the mob lives */
  zones: string[]
  /** how many of the player's copies dropped in each place, for the rows that say (shared/lootPlace.ts) */
  places: { place: DropPlace; count: number }[]
  /** a raid's tiers, for its chip's hover */
  tiers: string[]
  /** the wiki or the mob database names this mob too */
  wiki: boolean
  level?: string
  /** the mob's catalog page, which pins its link */
  page?: string
  /** the expansion a mob not in the game yet waits for (`Velious`) */
  later?: string
  /** a seen mob's drops over its kills */
  chance?: DropChance
  /** a mob only the wiki names: its kills; 0 never killed; undefined when the record cannot say */
  kills?: number
  /** the player looted it from this mob, but outside the time or zone the rows are cut to */
  outside?: true
}

export interface DropperFacts {
  /** the player's acquisitions of the item */
  looted: readonly LootEvent[]
  /** the item's whole record, when `looted` is cut to a time or a zone */
  record?: readonly LootEvent[] | undefined
  crawls: ReadonlySet<number>
  /** does the mob catalog have several pages of this name? (four mobs are called `a bandit`) */
  shared?: (mob: string) => boolean
  /** the wiki's droppers, surest first, those of a later expansion last (`rankedDrops`) */
  known: readonly { s: WitnessedSource; later: string | undefined }[]
  chanceOf: (mob: string) => DropChance | undefined
  /** the kills of a mob that could have dropped it; in one zone only, when `inZone` is given */
  killsOf: (mob: string, inZone?: (zone: string | undefined) => boolean) => number | undefined
}

type Known = DropperFacts['known'][number]

interface SeenMob {
  name: string
  rows: LootEvent[]
}

/** The player's loot lines by the mob, the chest or nobody. */
function seenBySource(looted: readonly LootEvent[]): { mobs: SeenMob[]; chest: LootEvent[]; unnamed: LootEvent[] } {
  const mobs = new Map<string, SeenMob>()
  const chest: LootEvent[] = []
  const unnamed: LootEvent[] = []
  for (const e of looted) {
    const name = e.source?.trim() ?? ''
    if (isRewardChest(name)) chest.push(e)
    else if (name === '') unnamed.push(e)
    else {
      const had = mobs.get(mobKey(name))
      if (had === undefined) mobs.set(mobKey(name), { name, rows: [e] })
      else had.rows.push(e)
    }
  }
  return { mobs: [...mobs.values()], chest, unnamed }
}

/** The zones of these lines without their tiers, each once. Each printed zone is worked out once: a common item has thousands of lines. */
const zonesOf = (rows: readonly LootEvent[]): string[] => {
  const out = new Map<string, string>()
  for (const printed of new Set(rows.map((e) => e.zone ?? ''))) {
    const zone = zoneBaseName(printed)
    if (zone !== '' && !out.has(placeKey(zone))) out.set(placeKey(zone), zone)
  }
  return [...out.values()]
}

/** What the player's own lines say, for a mob, the chest or a line with no name. */
function seenPart(rows: readonly LootEvent[], crawls: ReadonlySet<number>): Pick<DropperRow, 'seen' | 'lastTs' | 'zones' | 'places' | 'tiers'> {
  const counts = new Map<DropPlace, number>()
  const tiers = new Set<string>()
  for (const p of lootedPlaces(rows, crawls)) {
    if (p.place !== undefined) counts.set(p.place, (counts.get(p.place) ?? 0) + p.count)
    for (const t of p.tiers ?? []) tiers.add(t)
  }
  return {
    seen: rows.length,
    lastTs: rows.reduce((t, e) => Math.max(t, e.ts), 0),
    zones: zonesOf(rows),
    places: PLACE_ORDER.filter((p) => counts.has(p)).map((place) => ({ place, count: counts.get(place) ?? 0 })),
    tiers: [...tiers]
  }
}

/** The wiki's droppers by the names they go by: the mob's and its page's. Built once per list, not asked per mob seen. */
function knownByName(known: readonly Known[]): ReadonlyMap<string, readonly Known[]> {
  const out = new Map<string, Known[]>()
  for (const k of known) {
    for (const id of new Set([k.s.mob, k.s.mobPage ?? ''].map(sourceMobId))) {
      if (id === '') continue
      const had = out.get(id)
      if (had === undefined) out.set(id, [k])
      else had.push(k)
    }
  }
  return out
}

/** Do a page's zones say where its mob is? `Various`, `Commonlands` and a page with none do not. */
const placed = (zones: readonly string[]): boolean => zones.length > 0 && zones.every(zoneIsPlace)

/** The wiki's pages a seen mob is: every page of its name; where several mobs have that name (four are called `a bandit`,
 *  each with its own page and zone), those of a zone it was looted in, else those that cannot say where they are. A page
 *  of another zone is another mob and keeps its own row. */
function pagesOf(mob: SeenMob, byName: ReadonlyMap<string, readonly Known[]>, f: DropperFacts): readonly Known[] {
  const named = byName.get(sourceMobId(mob.name)) ?? []
  if (named.length === 0 || (named.length === 1 && f.shared?.(mob.name) !== true)) return named
  const seenIn = new Set(zonesOf(mob.rows).map(placeKey))
  if (seenIn.size === 0) return named
  const here = named.filter((k) => k.s.zones.some((z) => seenIn.has(placeKey(z))))
  return here.length > 0 ? here : named.filter((k) => !placed(k.s.zones))
}

function seenRow(mob: SeenMob, pages: readonly Known[], f: DropperFacts): DropperRow {
  // Two pages it could be: neither's level nor link is given as its own.
  const only = pages.length === 1 ? pages[0].s : undefined
  const chance = f.chanceOf(mob.name)
  return {
    key: `seen:${mobKey(mob.name)}`,
    name: mob.name,
    kind: 'mob',
    ...seenPart(mob.rows, f.crawls),
    wiki: pages.length > 0,
    ...(only?.levelText === undefined ? {} : { level: only.levelText }),
    ...(only?.mobPage === undefined ? {} : { page: only.mobPage }),
    ...(chance === undefined ? {} : { chance })
  }
}

/** The kills of a mob only the wiki names. `shared`: other mobs have its name, so only those in its own zones are its. */
function wikiKills(k: Known, shared: boolean, f: DropperFacts): number | undefined {
  if (k.later !== undefined) return undefined
  if (!shared) return f.killsOf(k.s.mob)
  if (!placed(k.s.zones)) return undefined
  const here = new Set(k.s.zones.map(placeKey))
  return f.killsOf(k.s.mob, (z) => z !== undefined && here.has(placeKey(z)))
}

/** A mob only the wiki names, or one the player looted it from outside the pick. */
function wikiRow(k: Known, is: { shared: boolean; outside: boolean }, f: DropperFacts): DropperRow {
  const kills = is.outside ? undefined : wikiKills(k, is.shared, f)
  return {
    key: `wiki:${k.s.mobPage ?? ''}:${k.s.mob}:${k.s.zones.join('|')}`,
    name: k.s.mob,
    kind: 'mob',
    seen: 0,
    zones: k.s.zones,
    places: [],
    tiers: [],
    wiki: true,
    ...(k.s.levelText === undefined ? {} : { level: k.s.levelText }),
    ...(k.s.mobPage === undefined ? {} : { page: k.s.mobPage }),
    ...(k.later === undefined ? {} : { later: k.later }),
    ...(kills === undefined ? {} : { kills }),
    ...(is.outside ? { outside: true as const } : {})
  }
}

/**
 * WHO DROPS IT, ONE LIST: every mob the player saw drop it (each marked when the wiki names it too), the Reward Chest
 * and the lines that named nobody, then the mobs only the wiki names, in its own order (surest first, later expansions
 * last). Sort with `sortDroppers`.
 */
export function itemDroppers(f: DropperFacts): DropperRow[] {
  const { mobs, chest, unnamed } = seenBySource(f.looted)
  const joined = new Set<Known>()
  const byName = knownByName(f.known)
  const seen = mobs.map((mob) => {
    const pages = pagesOf(mob, byName, f)
    for (const p of pages) joined.add(p)
    return seenRow(mob, pages, f)
  })
  const outside = new Set(f.record === undefined ? [] : seenBySource(f.record.filter(isAcquisition)).mobs.flatMap((mob) => pagesOf(mob, byName, f)))
  const names = new Map<string, number>()
  for (const id of [...mobs.map((m) => sourceMobId(m.name)), ...f.known.filter((k) => !joined.has(k)).map((k) => sourceMobId(k.s.mob))]) names.set(id, (names.get(id) ?? 0) + 1)
  const rest = new Map<string, DropperRow>()
  for (const k of f.known) {
    if (joined.has(k)) continue
    const shared = f.shared?.(k.s.mob) === true || (names.get(sourceMobId(k.s.mob)) ?? 0) > 1
    const row = wikiRow(k, { shared, outside: outside.has(k) }, f)
    if (!rest.has(row.key)) rest.set(row.key, row)
  }
  const apart = (kind: 'chest' | 'unnamed', name: string, rows: readonly LootEvent[]): DropperRow[] =>
    rows.length === 0 ? [] : [{ key: kind, name, kind, wiki: false, ...seenPart(rows, f.crawls) }]
  return [...seen, ...apart('chest', 'Reward Chest', chest), ...apart('unnamed', 'No name in the log', unnamed), ...rest.values()]
}

export type DropperSort = 'drops' | 'chance'

/** The player's rows first, by most drops (then the latest) or by the best chance (then most drops; a mob with too few kills to
 *  judge last), then those looted outside the pick; the mobs only the wiki names keep their order after them. */
export function sortDroppers(rows: readonly DropperRow[], by: DropperSort): DropperRow[] {
  const chance = (r: DropperRow): number => (by === 'chance' ? (r.chance?.p ?? -1) : 0)
  const mine = rows.filter((r) => r.seen > 0)
  mine.sort((a, b) => chance(b) - chance(a) || b.seen - a.seen || (b.lastTs ?? 0) - (a.lastTs ?? 0))
  const rest = rows.filter((r) => r.seen === 0)
  return [...mine, ...rest.filter((r) => r.outside === true), ...rest.filter((r) => r.outside !== true)]
}

export type DropperView = 'all' | 'seen' | 'wiki'

/** The rows a view lists: all, the player's own, or the mobs only the wiki names (one looted from outside the pick is in
 *  `all` alone). */
export function viewDroppers(rows: readonly DropperRow[], view: DropperView): DropperRow[] {
  if (view === 'all') return [...rows]
  return rows.filter((r) => (view === 'seen' ? r.seen > 0 : r.seen === 0 && r.outside !== true))
}

/** How many MOBS a view lists: the chest and a nameless line are rows, never mobs. */
export const mobCount = (rows: readonly DropperRow[]): number => rows.filter((r) => r.kind === 'mob').length

/** How many ZONES the rows name: loot from before the log's first zone line is a row, never a zone. */
export const zoneCount = (rows: readonly { zone: string }[]): number => rows.filter((r) => r.zone !== UNKNOWN_ZONE).length

/** The most any one of them dropped, which the bars are drawn against. */
export const mostSeen = (rows: readonly DropperRow[]): number => rows.reduce((n, r) => Math.max(n, r.seen), 1)

// ---- the zones the wiki adds ---------------------------------------------------------------

export interface WikiZone {
  zone: string
  mobs: number
  later?: string
}

/** The expansion a zone of the list waits for: its own, or its droppers' when every one of them there is still to come. */
function zoneLater(zone: string, there: readonly Known[]): string | undefined {
  if (eraVerdict([zone]) === 'out-of-era') return laterWord([zoneEra(zone)])
  return there.every((k) => k.later !== undefined) ? there[0]?.later : undefined
}

/** The zones the wiki's droppers live in that the player never looted it in, most mobs first, later expansions last. */
export function otherZones(known: DropperFacts['known'], looted: readonly LootEvent[]): WikiZone[] {
  const mine = new Set([...new Set(looted.map((e) => e.zone ?? ''))].filter((z) => z !== '').map(placeKey))
  const places = new Map<string, { zone: string; there: Known[] }>()
  for (const k of known) {
    for (const [key, zone] of new Map(k.s.zones.map((z) => [placeKey(z), z]))) {
      if (mine.has(key)) continue
      const had = places.get(key)
      if (had === undefined) places.set(key, { zone, there: [k] })
      else had.there.push(k)
    }
  }
  const out = [...places.values()].map(({ zone, there }): WikiZone => {
    const later = zoneLater(zone, there)
    return { zone, mobs: there.length, ...(later === undefined ? {} : { later }) }
  })
  return out.sort((a, b) => Number(a.later !== undefined) - Number(b.later !== undefined) || b.mobs - a.mobs || a.zone.localeCompare(b.zone))
}

// ---- its quests ------------------------------------------------------------------------------

/** The expansion a quest waits for, by its page's banner or its start zone; undefined for one in the game today. */
export function laterQuest(use: Pick<ItemQuestUse, 'eraTag' | 'zone'>): string | undefined {
  const start = use.zone === undefined ? {} : { startZone: use.zone }
  if (!eraBadgeOverrides(use.eraTag, currentEra()) && !questStartsLater(start, currentEra())) return undefined
  return laterWord([use.eraTag === undefined ? null : eraFromTag(use.eraTag), use.zone === undefined ? null : zoneEra(use.zone)])
}

/** The item's quests, the ones not in the game yet last; otherwise the order the lookup gave. */
export function itemQuests(uses: readonly ItemQuestUse[]): { use: ItemQuestUse; later?: string }[] {
  const rows = uses.map((use) => {
    const later = laterQuest(use)
    return { use, ...(later === undefined ? {} : { later }) }
  })
  return rows.sort((a, b) => Number(a.later !== undefined) - Number(b.later !== undefined))
}

// ---- how many the player looted, and holds ------------------------------------------------------

/** What the looted count does not say by itself, "91 counting stacks, 2 at +1": stacks that make more items than loot
 *  lines (the Loot table's column counts those), and the copies that dropped upgraded. Undefined with neither. */
export function lootedNote(looted: readonly LootEvent[]): string | undefined {
  const items = looted.reduce((n, e) => n + (e.count ?? 1), 0)
  const parts = [items > looted.length ? `${items.toLocaleString()} counting stacks` : undefined, lootedTiers(looted)].filter((s) => s !== undefined)
  return parts.length === 0 ? undefined : parts.join(', ')
}

/** The loots between the first and the last in `bins` equal stretches. */
export interface LootBins {
  counts: number[]
  from: number
  to: number
  max: number
}

/** Null with no dated loot. One loot, or several in one second, is a single bar: the caller draws none (`from === to`). */
export function lootBins(looted: readonly LootEvent[], bins: number): LootBins | null {
  const ts = looted.map((e) => e.ts).filter((t) => t > 0)
  if (ts.length === 0) return null
  const from = ts.reduce((a, b) => Math.min(a, b))
  const to = ts.reduce((a, b) => Math.max(a, b))
  const counts = new Array<number>(bins).fill(0)
  for (const t of ts) counts[Math.min(bins - 1, Math.floor(((t - from) / Math.max(1, to - from)) * (bins - 1)))]++
  return { counts, from, to, max: Math.max(...counts) }
}

/** "2 at +1, 1 at +5": the looted copies that were not the plain item; undefined when all were. */
function lootedTiers(looted: readonly LootEvent[]): string | undefined {
  const tiers = new Map<number, number>()
  for (const e of looted) {
    const tier = itemTierFromName(e.item) ?? 0
    if (tier > 0) tiers.set(tier, (tiers.get(tier) ?? 0) + 1)
  }
  return tierWords(tiers)
}

/** "2 at +1, 1 at +5", lowest first; undefined with none. */
function tierWords(tiers: ReadonlyMap<number, number>): string | undefined {
  if (tiers.size === 0) return undefined
  return [...tiers].sort((a, b) => a[0] - b[0]).map(([tier, n]) => `${String(n)} at +${String(tier)}`).join(', ')
}

const HELD_WORDS: Readonly<Record<HeldStorage | 'moved' | 'collection', string>> = {
  carried: 'in your bags or worn',
  keyring: 'on your equipment key ring',
  bank: 'in the bank',
  sharedBank: 'in the shared bank',
  personalDepot: 'in your tradeskill depot',
  hoard: "in your Dragon's Hoard",
  moved: "probably moved to your Dragon's Hoard or depot",
  collection: 'in your collection book'
}

/** The copies in one storage. */
export interface HeldLine {
  storage: HeldStorage | 'moved' | 'collection'
  words: string
  count: number
  /** "1 at +5", when a copy is upgraded */
  tiers?: string
  /** when the export that listed this storage was written; a storage no newer export listed keeps its old one */
  at: number
}

/** Where the exports say the copies of one item are, most first. `keyOf` is the caller's counting key. */
export function heldLines(storages: StorageSnapshots | undefined, key: string, keyOf: (name: string) => string): HeldLine[] {
  if (storages === undefined) return []
  const parts = [
    ...HELD_STORAGES.map((s) => [s, storages[s]] as const),
    ['moved', storages.movedUnseen] as const,
    ['collection', storages.inCollection] as const
  ]
  const out: HeldLine[] = []
  for (const [storage, snap] of parts) {
    const copies = Object.entries(snap?.counts ?? {}).filter(([name, n]) => n > 0 && keyOf(name) === key)
    if (snap === undefined || copies.length === 0) continue
    const tiers = new Map<number, number>()
    for (const [name, n] of copies) {
      const tier = parseItemName(name).tier ?? 0
      if (tier > 0) tiers.set(tier, (tiers.get(tier) ?? 0) + n)
    }
    const words = tierWords(tiers)
    out.push({ storage, words: HELD_WORDS[storage], count: copies.reduce((n, [, c]) => n + c, 0), at: snap.at, ...(words === undefined ? {} : { tiers: words }) })
  }
  return out.sort((a, b) => b.count - a.count)
}

export const heldTotal = (lines: readonly HeldLine[]): number => lines.reduce((n, l) => n + l.count, 0)

/** The storages no export has ever listed ("Bank, Dragon's Hoard"): an export writes a storage only when the game has it
 *  loaded, so "you have none" says nothing of these. */
export const unseenStorages = (storages: StorageSnapshots | undefined): string =>
  HELD_STORAGES.filter((s) => s !== 'keyring' && storages?.[s] === undefined).map((s) => HELD_STORAGE_LABEL[s]).join(', ')

/** The lanes whose slot says something: a depot's number is no place to look. */
const SLOT_LANES: ReadonlySet<string> = new Set(['worn', 'bags', 'bank'])

/** The newest export's own slots for the copies worn, in a bag or in a bank (`Bank3-Slot2`); what sits in a socket is no copy. */
export function heldSlots(rows: readonly CarryRow[], key: string, keyOf: (name: string) => string): string[] {
  return rows.filter((r) => SLOT_LANES.has(r.lane) && r.socketOf === undefined && keyOf(r.name) === key).map((r) => r.location)
}
