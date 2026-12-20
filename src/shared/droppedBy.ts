// shared/droppedBy.ts — where the player looted an item, as the hover cards say it ("You looted it") and the Loot item page
// counts it (shared/itemPage.ts, which lists the droppers).
import { isAcquisition } from './lootDisposition'
import { lootRowPlace, raidTier, type DropPlace } from './lootPlace'
import { dropText } from './planner/sourceText'
import type { LootEvent } from './types'
import { zoneBaseName } from './zones'

/** A loot index with each item's array from the last index while its rows are the same: an item nothing was added to keeps
 *  its array, so what is worked out from it stands. */
export function keepSameRows(next: Map<string, LootEvent[]>, last: ReadonlyMap<string, LootEvent[]>): ReadonlyMap<string, LootEvent[]> {
  for (const [key, rows] of next) {
    const was = last.get(key)
    if (was?.length === rows.length && was.every((e, i) => e === rows[i])) next.set(key, was)
  }
  return next
}

/** One place YOU looted an item: the corpse or chest, the zone whatever its tier, how often and when last. */
export interface LootedPlace {
  source: string | undefined
  zone: string
  count: number
  lastTs: number
  /** open world, Dungeon Crawl, instance or raid (shared/lootPlace.ts); absent when the rows do not say */
  place?: DropPlace
  /** a raid's tiers as the zone lines printed them (`Group 2 (Adaptive)`) */
  tiers?: string[]
}

/**
 * Where you looted an item, most often first (owner, 2026-12-12: *"if an item is looted by a player, but not on wiki, can
 * we tell them where it was looted without a re-read of the log at all?"*; *"any item we loot that shows up on any screen
 * needs to tell us where we got it"*). `events` are that item's own loot rows; a destroy is no loot and a row naming
 * neither a corpse nor a zone says nothing.
 */
export function lootedPlaces(events: readonly LootEvent[], crawls: ReadonlySet<number> = new Set()): LootedPlace[] {
  const places = new Map<string, LootedPlace>()
  for (const e of events) {
    const zone = e.zone === undefined ? '' : zoneBaseName(e.zone)
    const source = e.source?.trim()
    if (!isAcquisition(e) || (zone === '' && (source === undefined || source === ''))) continue
    addLooted(places, e, { zone, source, place: lootRowPlace(e, crawls) })
  }
  return [...places.values()].sort((a, b) => b.count - a.count || b.lastTs - a.lastTs)
}

/** Where the character looted it most, `Karnor's Castle · Enraged Pawbuster`, for the hover's "Where to get it" when no data source says; undefined when never looted. */
export function lootedWhereText(places: readonly LootedPlace[]): string | undefined {
  const top = places[0]
  return top === undefined ? undefined : [top.zone, top.source ?? ''].filter((p) => p !== '').join(' · ')
}

/** One loot into its place's line: a corpse in a zone at one place (open world, crawl, instance, raid). */
function addLooted(places: Map<string, LootedPlace>, e: LootEvent, at: { zone: string; source: string | undefined; place: DropPlace | undefined }): void {
  const key = `${at.zone.toLowerCase()}|${(at.source ?? '').toLowerCase()}|${at.place ?? ''}`
  let prev = places.get(key)
  if (prev === undefined) {
    prev = { source: at.source, zone: at.zone, count: 0, lastTs: e.ts, ...(at.place === undefined ? {} : { place: at.place }) }
    places.set(key, prev)
  }
  prev.count++
  prev.lastTs = Math.max(prev.lastTs, e.ts)
  const tier = at.place === 'raid' ? raidTier(e.zone) : undefined
  if (tier !== undefined && !(prev.tiers ??= []).includes(tier)) prev.tiers.push(tier)
}

/** `Karnor's Castle · Chest (6 times, last Dec 11)`: a place worded as the wiki's sources are (`dropText`). */
export function lootedPlaceText(p: LootedPlace, dayText: (ts: number) => string): string {
  const day = dayText(p.lastTs)
  return `${dropText(p.zone, p.source, undefined)} (${p.count === 1 ? day : `${String(p.count)} times, last ${day}`})`
}
