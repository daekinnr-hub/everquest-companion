// shared/zonePlace.ts — THE MAPS TAB'S RAID / NORMAL VIEW (owner, 2026-12-15: "the page really needs a button to show RAID
// vs NORMAL (mobs and loot) so I can see a list of all loot in the zone for raid or normal"; requirements/loot-place.md).
//
// THREE CHOICES, `all` the default, because a two-way switch would hide data: a mob nothing places (no wiki zone, no raid
// list, never looted) is neither. All = every mob and every looted copy, as before. Normal = the open world, Dungeon Crawls
// and other private instances: a mob placed anywhere but only a raid, plus every mob nothing places (marked "place not
// known", never dropped). Raid = a mob placed in a raid instance.
//
// THE PLACES ARE TODAY'S: a mob's are `shared/mobPlace.ts mobPlaces` (the wiki, the Raid Targets list, the player's own
// loot off its corpse); a looted copy's is the loot row's own (`shared/lootPlace.ts lootRowPlace`). A mob placed both
// in the open world and in a raid (raid-instance trash) is in both views; its looted copies split by their own place. A
// copy with no place (a row folded before any zone line) counts in Normal: nothing says raid.
//
// A guessed open world (`MobPlaces.openGuess`, the `Open world ?` chip) lists its mob under Normal like a proven one.
//
// Pure, relative imports; tests/zonePlace.test.mts.

import { isAcquisition } from './lootDisposition'
import { lootRowPlace, type DropPlace } from './lootPlace'
import { foldSeenTiers, tierFoldKey } from './mobDrops'
import type { MobSeenDrop } from './mobTypes'
import { isNamed, mobKey } from './planner/itemSupply'
import type { LootEvent } from './types'
import type { ZoneLootMob, ZoneLootSection } from './zoneLoot'

export type PlaceMode = 'all' | 'normal' | 'raid'

export const PLACE_MODES: readonly PlaceMode[] = ['all', 'normal', 'raid']

export const PLACE_MODE_LABEL: Readonly<Record<PlaceMode, string>> = { all: 'All', normal: 'Normal', raid: 'Raid' }

/** The toggle's hover per choice. */
export const PLACE_MODE_TITLE: Readonly<Record<PlaceMode, string>> = {
  all: 'Every mob and every drop of the zone, raid or not',
  normal: 'The open world, Dungeon Crawls and other private instances. A mob nothing places is listed and marked',
  raid: 'Raid instances: mobs the wiki or the Raid Targets list files as raid targets, or that you looted in a raid'
}

/** A mob in a view: listed, listed but its place is not known (Normal only), or not listed. */
export type ModeVerdict = 'shown' | 'unplaced' | 'hidden'

/** Does a mob with these places belong in the view (file header)? */
export function mobModeVerdict(places: readonly DropPlace[], mode: PlaceMode): ModeVerdict {
  if (mode === 'all') return 'shown'
  if (mode === 'raid') return places.includes('raid') ? 'shown' : 'hidden'
  if (places.some((p) => p !== 'raid')) return 'shown'
  return places.length === 0 ? 'unplaced' : 'hidden'
}

/** Does one looted copy count in the view? Raid takes raid copies; Normal every other, a copy with no place included. */
export function lootPlaceInMode(place: DropPlace | undefined, mode: PlaceMode): boolean {
  if (mode === 'all') return true
  return mode === 'raid' ? place === 'raid' : place !== 'raid'
}

/** A zone's mob rows in a view: the rows listed, the ids listed with no known place, and whether any mob is a raid's. */
export interface PlacedRows<T> {
  rows: T[]
  unplaced: ReadonlySet<string>
  /** some mob of the zone is placed in a raid: without one the Raid view says so instead of an empty list */
  raidData: boolean
  /** how many rows the view leaves out */
  hidden: number
}

/** Filter a zone's mob rows to the view (file header). `placesOf` is `mobPlaces` by name. */
export function placeMobRows<T extends { id: string; name: string }>(rows: readonly T[], mode: PlaceMode, placesOf: (name: string) => readonly DropPlace[]): PlacedRows<T> {
  const out: T[] = []
  const unplaced = new Set<string>()
  let raidData = false
  for (const r of rows) {
    const places = placesOf(r.name)
    if (places.includes('raid')) raidData = true
    const v = mobModeVerdict(places, mode)
    if (v === 'hidden') continue
    if (v === 'unplaced') unplaced.add(r.id)
    out.push(r)
  }
  return { rows: out, unplaced, raidData, hidden: rows.length - out.length }
}

/** One looted copy off a corpse, with its place. */
export interface PlacedLoot {
  item: string
  count: number
  ts: number
  place: DropPlace | undefined
}

/** The player's loot by corpse (`mobKey` of the source), each copy with its place. A chest-less row or a destroyed one says nothing. */
export function lootByCorpse(history: readonly LootEvent[], crawls: ReadonlySet<number>): ReadonlyMap<string, PlacedLoot[]> {
  const out = new Map<string, PlacedLoot[]>()
  for (const e of history) {
    const source = e.source?.trim()
    if (source === undefined || source === '' || !isAcquisition(e)) continue
    const key = mobKey(source)
    const row: PlacedLoot = { item: e.item, count: e.count ?? 1, ts: e.ts, place: lootRowPlace(e, crawls) }
    const rows = out.get(key)
    if (rows === undefined) out.set(key, [row])
    else rows.push(row)
  }
  return out
}

/** A mob's looted copies that count in the view, as the mob card's "seen" rows: by item, most looted first. */
export function seenInMode(rows: readonly PlacedLoot[] | undefined, mode: PlaceMode): MobSeenDrop[] {
  const byItem = new Map<string, MobSeenDrop>()
  for (const r of rows ?? []) {
    if (!lootPlaceInMode(r.place, mode)) continue
    const at = byItem.get(r.item)
    if (at === undefined) byItem.set(r.item, { item: r.item, count: r.count, lastTs: r.ts })
    else {
      at.count += r.count
      at.lastTs = Math.max(at.lastTs, r.ts)
    }
  }
  return [...byItem.values()].sort((a, b) => b.count - a.count || b.lastTs - a.lastTs)
}

// ---- the zone's drops, grouped by mob ------------------------------------------------------------------------------

/** One item a mob drops in the view: the wiki's, yours, or both; tiers folded onto the base item. */
export interface ZoneDropLine {
  key: string
  name: string
  /** the wiki's drop table for the mob lists it */
  wiki: boolean
  /** it is on the page's common loot (a shared table, often ultra rare), not its known loot */
  common?: true
  /** that common loot line's rarity and chance ("Ultra Rare · 1%") */
  rarity?: string
  /** how many you looted off the mob in this view, every tier */
  seen?: number
  tiers?: number[]
}

export interface ZoneDropGroup {
  key: string
  name: string
  level: string
  /** the top of its level range, for the order */
  hi: number | null
  section: ZoneLootSection
  /** listed in Normal with no known place */
  unplaced: boolean
  drops: ZoneDropLine[]
}

export interface ZoneDrops {
  groups: ZoneDropGroup[]
  /** some mob of the zone is placed in a raid */
  raidData: boolean
  /** mobs with drops this view leaves out */
  hidden: number
  /** item lines the Hide junk switch took off */
  junk: number
  /** mobs with drops the mob list's own filters leave out, by filter (the Mobs view's rules, each with its Show) */
  filtered: Record<DropsFilter, number>
}

/** The mob list's filters Drops by mob follows: the Era chip, Hide unnamed, Named only. */
export type DropsFilter = 'era' | 'unnamed' | 'named'

export interface ZoneDropsLookups {
  /** a mob's places (`mobPlaces`), by its name */
  placesOf: (name: string) => readonly DropPlace[]
  /** your looted copies off a mob, by its name (`lootByCorpse`) */
  seenOf: (name: string) => readonly PlacedLoot[] | undefined
  /** the Era chip's verdict on a mob; absent lists every mob. A mob it leaves out is counted under `filtered.era`. */
  shown?: (m: ZoneLootMob) => boolean
  /** the mob list's other filters (Hide unnamed, Named only): which one leaves the mob out, or undefined */
  filter?: (m: ZoneLootMob) => DropsFilter | undefined
  /** an item Hide junk takes off (by name, any tier); absent hides nothing */
  junk?: (item: string) => boolean
}

const SECTION_ORDER: Readonly<Record<ZoneLootSection, number>> = { raid: 0, rare: 1, ph: 2, trash: 3 }

/** A pack mob's own name: the first of a slashed pair (`zoneLootBuild.ts`'s fold). */
export const firstName = (name: string): string => name.split(' / ')[0].trim()

/** A mob's lines split for the list: its known table (and what only you looted), then its common loot as its own block. */
export function commonSplit(lines: readonly ZoneDropLine[]): { known: ZoneDropLine[]; common: ZoneDropLine[] } {
  const known: ZoneDropLine[] = []
  const common: ZoneDropLine[] = []
  for (const l of lines) (l.common === true ? common : known).push(l)
  return { known, common }
}

/** One mob's lines: the wiki's table in its order, then what only you looted; your counts and tiers on each. */
function dropLines(m: ZoneLootMob, seen: readonly MobSeenDrop[]): ZoneDropLine[] {
  const lines = new Map<string, ZoneDropLine>()
  for (const d of m.drops) {
    const key = tierFoldKey(d.name)
    if (lines.has(key)) continue
    const line: ZoneDropLine = { key, name: d.name, wiki: true }
    if (d.common === true) line.common = true
    if (d.rarity !== undefined) line.rarity = d.rarity
    lines.set(key, line)
  }
  for (const s of foldSeenTiers(seen)) {
    const key = tierFoldKey(s.item)
    const line = lines.get(key) ?? { key, name: s.item, wiki: false }
    line.seen = s.count
    if (s.tiers !== undefined) line.tiers = s.tiers
    lines.set(key, line)
  }
  return [...lines.values()]
}

/**
 * EVERY ITEM THAT DROPS IN THE ZONE FOR THE VIEW, BY MOB (owner, 2026-12-15, file header): the zone's pack mobs (the
 * caller passes the ones its Era chip lists), each with the wiki's table and the copies you looted in the view, tiers
 * folded. Raid and named mobs first, then the highest level. A mob with nothing to list is left out. The mob list's
 * own filters (the Era chip, Hide unnamed, Named only) apply here too, each counted (review 2026-12-16: the list
 * followed only the Era chip, silently).
 */
export function zoneDropsByMob(mobs: readonly ZoneLootMob[], mode: PlaceMode, look: ZoneDropsLookups): ZoneDrops {
  const groups: ZoneDropGroup[] = []
  let raidData = false
  let hidden = 0
  let junk = 0
  const filtered: Record<DropsFilter, number> = { era: 0, unnamed: 0, named: 0 }
  for (const m of mobs) {
    const off = look.shown !== undefined && !look.shown(m) ? 'era' : look.filter?.(m)
    if (off !== undefined) {
      if (m.drops.length > 0) filtered[off] += 1
      continue
    }
    const name = firstName(m.name)
    const places = look.placesOf(name)
    if (places.includes('raid')) raidData = true
    const v = mobModeVerdict(places, mode)
    const lines = v === 'hidden' ? [] : dropLines(m, seenInMode(look.seenOf(name), mode))
    if (v === 'hidden' && m.drops.length > 0) hidden += 1
    const isJunk = look.junk
    const drops = isJunk === undefined ? lines : lines.filter((l) => !isJunk(l.name))
    junk += lines.length - drops.length
    if (drops.length === 0) continue
    groups.push({ key: m.key, name: m.name, level: m.level, hi: m.hi, section: m.section, unplaced: v === 'unplaced', drops })
  }
  groups.sort((a, b) => SECTION_ORDER[a.section] - SECTION_ORDER[b.section] || (b.hi ?? -1) - (a.hi ?? -1) || a.name.localeCompare(b.name))
  return { groups, raidData, hidden, junk, filtered }
}

/** The keys (`tierFoldKey`) of the pack's junk drops (shared/junkItem.ts, stamped by main's pack build). */
export function junkKeys(mobs: readonly ZoneLootMob[]): ReadonlySet<string> {
  const out = new Set<string>()
  for (const m of mobs) for (const d of m.drops) if (d.junk === true) out.add(tierFoldKey(d.name))
  return out
}

/** The Drops by mob list narrowed by the sidebar's search: a mob whose name matches keeps every line, else only the lines that match. */
export function filterDropGroups(groups: readonly ZoneDropGroup[], query: string): ZoneDropGroup[] {
  const q = query.trim().toLowerCase()
  if (q === '') return [...groups]
  const out: ZoneDropGroup[] = []
  for (const g of groups) {
    if (g.name.toLowerCase().includes(q)) out.push(g)
    else {
      const drops = g.drops.filter((d) => d.name.toLowerCase().includes(q))
      if (drops.length > 0) out.push({ ...g, drops })
    }
  }
  return out
}

/**
 * NAMED ONLY (owner, 2026-12-15, Chardok's mob list: "I have no 'named mob' filter"): the app's one named rule,
 * `planner/itemSupply.ts isNamed` (a proper name, not the common shape `Di`zok elite guard`), or a raid target by its
 * places. A row whose drops are on the wish list stays. The wiki has no named flag of its own (isNamed's header).
 */
export function namedOnlyRows<T extends { id: string; name: string }>(rows: readonly T[], placesOf: (name: string) => readonly DropPlace[], keep: ReadonlySet<string>): { rows: T[]; hidden: number } {
  const out = rows.filter((r) => keep.has(r.id) || isNamed(r.name) || placesOf(r.name).includes('raid'))
  return { rows: out, hidden: rows.length - out.length }
}
