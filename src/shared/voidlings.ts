// shared/voidlings.ts — WHERE THE VOIDLINGS ARE (owner, 2026-12-08, Kunark launch: voidlings are the most-asked
// "where is it" of the day; "lets do it, do we have the locations or do we need to somehow gather and add to wiki?").
//
// Three sources, never chat (the owner's rule: app data comes from his own log, the wiki and the game's files):
//   1. THE LOG: the engine's `voidlings` module (`voidlings.rs`): one row per visit, the zone the log last stated,
//      the `/loc` nearest in time (within two minutes), the raid task and instance the game opened after `danger`.
//      Captured and merged across archives (`logArchive/mergeVoidlings.ts`), so the whole history counts.
//   2. THE WIKI: the boss pages that name their voidling's spot in free text, kept as text notes with the page cited
//      (VOIDLING_WIKI_NOTES). Never a coordinate the wiki did not write.
//   3. THE SEED (owner 2026-12-11, "build my locations into the app until the wiki has it"): the spots the app
//      maintainer's own log found, shipped as data (voidlingSeed.json, written by scripts/community/voidling-seed.mts)
//      so a player sees them before finding the voidlings themselves.
//   PRECEDENCE, per zone and per raid: your own log (freshest) > a wiki coordinate > the seed. The wiki's words are
//   always shown beside; the seed only fills what the other two do not say, and a seed row never counts as your visit.
//
// The Maps tab reads `voidlingSpots` (a World map mark per zone, a badge or a pin on the zone map, the list), and
// `voidlingWikiTable` is the "for the wiki" export. Pure, relative imports.

import { zoneBaseName, zoneEntryFor, type ZoneEra } from './zones'
import type { ZoneShort } from './maps'
import type { VoidlingSeedEntry } from './voidlingSeed'
import seedJson from './voidlingSeed.json'

export const VOIDLINGS_MODULE = 'voidlings'

/** `voidlings.rs VOIDLINGS_CAP`: how many visits are kept. The oldest falls off. */
export const VOIDLINGS_CAP = 500

/** One visit: the voidling lines in one zone with no gap over ten minutes. */
export interface VoidlingVisit {
  /** the zone the log last stated, as the log spells it */
  zone: string
  /** the first and the last voidling line */
  ts: number
  last: number
  /** how many voidling lines */
  n: number
  /** the nearest `/loc` within two minutes, `/loc`'s own order: y, x, z */
  loc?: [number, number, number]
  locTs?: number
  /** the boss of the `Potential of the Void - <Boss> - Weekly` task the game assigned after it */
  raid?: string
  /** `<Instance> is now available to you.` after it */
  instance?: string
  /** the voidling inside a raid instance (`Ah, time to [leave]?`): the way out, not the way in */
  inside?: boolean
}

/** The `voidlings` module's published state, oldest visit first. */
export type VoidlingsSnap = VoidlingVisit[]

/** A wiki page's own words about where a voidling stands. */
export interface VoidlingWikiNote {
  /** the zone, as the log spells it (the key the log rows use) */
  zone: string
  /** the page the words are on, and its id */
  page: string
  pageId: number
  /** the page's words, quoted */
  note: string
  /** the raid it opens, when the page is that boss's own */
  raid?: string
  /** a coordinate the page itself writes, `/loc` order (y, x, z); none of the cached pages gives one in a form we can trust */
  loc?: [number, number, number]
}

/** Where a fact about a voidling came from. */
export type VoidlingSource = 'log' | 'wiki' | 'seed'

/** Plain player words for each source (no names). */
export const VOIDLING_SOURCE_LABEL: Record<VoidlingSource, string> = { log: 'your log', wiki: 'wiki', seed: "seen by the app's maintainer" }

/** The seed the app ships (`voidlingSeed.json`). */
export const VOIDLING_SEED: readonly VoidlingSeedEntry[] = (seedJson as { entries: VoidlingSeedEntry[] }).entries

/** A `/loc` for one raid, with where it came from. */
export interface VoidlingRaidLoc {
  raid: string
  loc: [number, number, number]
  source: VoidlingSource
}

/**
 * The wiki's free text about voidling spots, from the cached pages (read 2026-12-08). The Voidling page itself
 * (59491) names no zone. Potential of the Void (59495) lists the start zones The Hole, Kedge Keep, Permafrost,
 * Nagafen's Lair, Oasis of Marr and Feerrott; its The Hole is Master Yael's, whose page puts the voidling outside
 * The Hole, in Paineel.
 */
export const VOIDLING_WIKI_NOTES: readonly VoidlingWikiNote[] = [
  { zone: "Nagafen's Lair", page: 'Lord Nagafen', pageId: 38875, raid: 'Lord Nagafen', note: 'The voidling to begin the raid is right past the little gate where you fight the first fire giants, easily accessible via swimming up the lava river.' },
  { zone: 'Kedge Keep', page: 'Phinigel Autropos', pageId: 39037, raid: 'Phinigel Autropos', note: 'To spawn the instance that has Phinigel in it you must first hail the voidling located at the entrance of the star room. XYZ - (/way -35, 15, -73)' },
  { zone: 'Paineel', page: 'Master Yael', pageId: 39064, raid: 'Master Yael', note: 'voidling is *outside* The Hole in Paineel itself, at the top of the hole that drops to The Hole' },
  { zone: 'Permafrost Keep', page: 'Potential of the Void', pageId: 59495, note: 'Start Zone: Permafrost (the voidling gives the quest).' },
  { zone: 'The Oasis of Marr', page: 'Potential of the Void', pageId: 59495, note: 'Start Zone: Oasis of Marr (the voidling gives the quest).' },
  { zone: 'The Feerrott', page: 'Potential of the Void', pageId: 59495, note: 'Start Zone: Feerrott (the voidling gives the quest).' }
]

/**
 * VOIDLINGS THE GAME TOOK AWAY: a zone's voidling seen only before `gone` is not shown, from any source (your
 * log, the wiki, the seed), so the Maps tab and the World map stop sending players to it. A visit on or after that
 * day shows again: the voidling came back. Each row on the game's own word.
 */
export interface VoidlingRemoved {
  zone: string
  /** the patch day: a sighting before it is ended */
  gone: string
  source: string
}

export const VOIDLINGS_REMOVED: readonly VoidlingRemoved[] = [
  { zone: 'The Field of Bone', gone: '2026-12-15', source: 'official patch notes 2026-12-15: "The voidling in The Field of Bone has been removed. No content was associated with it."' }
]

const goneDays = (removed: readonly VoidlingRemoved[]): ReadonlyMap<string, string> => new Map(removed.map((r) => [zoneBaseName(r.zone), r.gone]))

/** True when this zone's voidling was removed after the day `day` (`2026-12-08`): a sighting the removal ended. */
export function voidlingGoneAfter(zone: string, day: string, gone: ReadonlyMap<string, string> = goneDays(VOIDLINGS_REMOVED)): boolean {
  const at = gone.get(zoneBaseName(zone))
  return at !== undefined && day < at
}

/** Everything known about the voidling of one zone. */
export interface VoidlingSpot {
  /** the zone as the log spells it */
  zone: string
  /** its map stem and era, when the zone table knows it */
  short?: ZoneShort
  era?: ZoneEra
  /** from the log: the newest and the first visit, how many visits */
  lastTs?: number
  firstTs?: number
  visits: number
  /** the best `/loc` known (your log's newest, else a wiki coordinate, else the seed's), y, x, z */
  loc?: [number, number, number]
  locTs?: number
  /** where `loc` came from */
  locSource?: VoidlingSource
  /** the `/loc` known per raid boss (the same precedence) */
  raidLocs: VoidlingRaidLoc[]
  /** the seed's rows for this zone (the way-out rows inside an instance are not kept: they are not a place to look for) */
  seed: VoidlingSeedEntry[]
  /** the newest day the seed saw it (`2026-12-01`), '' when the seed has no row */
  seedLast: string
  /** the raids and the instances it opened, first seen first */
  raids: string[]
  instances: string[]
  /** the wiki's words */
  wiki: VoidlingWikiNote[]
}

const addOnce = (list: string[], v: string | undefined): void => {
  if (v !== undefined && v !== '' && !list.includes(v)) list.push(v)
}

/** A new spot for `zone`, with its map stem and era when the zone table knows it. */
function newSpot(zone: string): VoidlingSpot {
  const entry = zoneEntryFor(zone)
  return { zone, visits: 0, raids: [], instances: [], wiki: [], raidLocs: [], seed: [], seedLast: '', ...(entry === null ? {} : { short: entry.short, ...(entry.era === undefined ? {} : { era: entry.era }) }) }
}

/** The newest log `/loc` seen for one raid of a zone. */
function addLogRaidLoc(s: VoidlingSpot, v: VoidlingVisit & { raid: string; loc: [number, number, number] }, raidLocTs: Map<string, number>): void {
  const { raid, loc } = v
  const locTs = v.locTs ?? v.ts
  const key = `${s.zone}|${raid}`
  const at = s.raidLocs.find((r) => r.raid === raid)
  if (at === undefined) s.raidLocs.push({ raid, loc, source: 'log' })
  else if (locTs > (raidLocTs.get(key) ?? -1)) at.loc = loc
  raidLocTs.set(key, Math.max(locTs, raidLocTs.get(key) ?? -1))
}

/** A `/loc` from the wiki or the seed: it fills the zone's loc and the raid's only where nothing better is set. */
function addFallbackLoc(s: VoidlingSpot, raid: string | undefined, loc: [number, number, number], source: 'wiki' | 'seed'): void {
  if (s.loc === undefined) {
    s.loc = loc
    s.locSource = source
  }
  if (raid !== undefined && !s.raidLocs.some((r) => r.raid === raid)) s.raidLocs.push({ raid, loc, source })
}

/** One visit added to its zone's spot. */
function addVisit(s: VoidlingSpot, v: VoidlingVisit, raidLocTs: Map<string, number>): void {
  s.visits += 1
  s.firstTs = Math.min(s.firstTs ?? v.ts, v.ts)
  s.lastTs = Math.max(s.lastTs ?? v.last, v.last)
  const locTs = v.locTs ?? v.ts
  if (v.loc !== undefined && (s.locTs === undefined || locTs > s.locTs)) {
    s.loc = v.loc
    s.locTs = locTs
    s.locSource = 'log'
  }
  if (v.loc !== undefined && v.raid !== undefined) addLogRaidLoc(s, { ...v, raid: v.raid, loc: v.loc }, raidLocTs)
  addOnce(s.raids, v.raid)
  addOnce(s.instances, v.instance === undefined ? undefined : zoneBaseName(v.instance))
}

/** One seed row into its zone's spot; the way-out rows (inside an instance) are not a place to look for, so they add nothing. */
function addSeedRow(e: VoidlingSeedEntry, spot: (zone: string) => VoidlingSpot): void {
  if (e.inside === true) return
  const s = spot(e.zone)
  s.seed.push(e)
  addOnce(s.raids, e.raid)
  addOnce(s.instances, e.instance)
  if (e.last > s.seedLast) s.seedLast = e.last
  if (e.loc !== undefined) addFallbackLoc(s, e.raid, e.loc, 'seed')
}

/** One wiki note into its zone's spot. */
function addWikiNote(w: VoidlingWikiNote, spot: (zone: string) => VoidlingSpot): void {
  const s = spot(w.zone)
  s.wiki.push(w)
  addOnce(s.raids, w.raid)
  if (w.loc !== undefined) addFallbackLoc(s, w.raid, w.loc, 'wiki')
}

/**
 * One spot per zone (the log's spelling without an instance or tier mark): the log's visits (the inside-the-raid
 * ones left out: that voidling is the way out), the wiki's notes, and the seed. Per `/loc`, the log beats a wiki
 * coordinate, which beats the seed; the seed's inside rows (the way out) are left out like the log's.
 * Zones the log saw come first, newest first; the others after, A to Z.
 */
export function voidlingSpots(
  visits: readonly VoidlingVisit[] | null | undefined,
  wiki: readonly VoidlingWikiNote[] = VOIDLING_WIKI_NOTES,
  seed: readonly VoidlingSeedEntry[] = VOIDLING_SEED,
  removed: readonly VoidlingRemoved[] = VOIDLINGS_REMOVED
): VoidlingSpot[] {
  const gone = goneDays(removed)
  const by = new Map<string, VoidlingSpot>()
  const spot = (zone: string): VoidlingSpot => {
    const name = zoneBaseName(zone)
    const s = by.get(name) ?? newSpot(name)
    by.set(name, s)
    return s
  }
  const raidLocTs = new Map<string, number>()
  for (const v of visits ?? []) if (v.inside !== true && v.zone !== '' && !voidlingGoneAfter(v.zone, voidlingDay(v.last), gone)) addVisit(spot(v.zone), v, raidLocTs)
  for (const w of wiki) if (!gone.has(zoneBaseName(w.zone))) addWikiNote(w, spot)
  // newest seed row first, so the first row with a loc is the one kept
  for (const e of [...seed].sort((x, y) => y.last.localeCompare(x.last))) if (!voidlingGoneAfter(e.zone, e.last, gone)) addSeedRow(e, spot)
  return [...by.values()].sort((x, y) => (y.lastTs ?? -1) - (x.lastTs ?? -1) || x.zone.localeCompare(y.zone))
}

/**
 * The voidling that opens one raid boss, for the raid board: its zone, `/loc` and source, found by the boss's own
 * name or its raid group's (the log's task names `Guardians of the Peak`, not each boss). Same precedence as the spots.
 */
export function raidVoidling(spots: readonly VoidlingSpot[], boss: string, group?: string): { zone: string; loc?: [number, number, number]; source: VoidlingSource } | undefined {
  for (const s of spots) {
    const r = s.raidLocs.find((x) => x.raid === boss) ?? (group === undefined ? undefined : s.raidLocs.find((x) => x.raid === group))
    if (r !== undefined) return { zone: s.zone, loc: r.loc, source: r.source }
  }
  // no `/loc` anywhere, but a zone that names the raid: the zone alone
  for (const s of spots) {
    const named = (r: string): boolean => r === boss || r === group
    if (s.raids.some(named)) return { zone: s.zone, source: s.lastTs !== undefined ? 'log' : s.seed.some((e) => e.raid !== undefined && named(e.raid)) ? 'seed' : 'wiki' }
  }
  return undefined
}

/** The spots keyed by map stem, for the World map and the zone map. */
export function voidlingsByStem(spots: readonly VoidlingSpot[]): Map<ZoneShort, VoidlingSpot> {
  const out = new Map<ZoneShort, VoidlingSpot>()
  for (const s of spots) if (s.short !== undefined && !out.has(s.short)) out.set(s.short, s)
  return out
}

/** `2026-12-08` in local time. */
export function voidlingDay(ts: number): string {
  const d = new Date(ts)
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${String(d.getFullYear())}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** `/loc` as the wiki writes a location: `(y, x)`, rounded. */
export function voidlingLocText(loc: readonly [number, number, number]): string {
  return `(${String(Math.round(loc[0]))}, ${String(Math.round(loc[1]))})`
}

/** One line for a hover or a badge: where it was seen, the loc, what it opens, the wiki's words. */
export function voidlingSummary(s: VoidlingSpot): string {
  const parts: string[] = []
  if (s.lastTs !== undefined) parts.push(`Voidling seen here ${voidlingDay(s.lastTs)} (your log, ${String(s.visits)} visit${s.visits === 1 ? '' : 's'})`)
  else if (s.seedLast !== '') parts.push(`Voidling here (${VOIDLING_SOURCE_LABEL.seed}, last ${s.seedLast})`)
  else parts.push('Voidling here (the wiki)')
  if (s.loc !== undefined) parts.push(`/loc ${voidlingLocText(s.loc)}${s.locSource === undefined || s.locSource === 'log' ? '' : ` (${VOIDLING_SOURCE_LABEL[s.locSource]})`}`)
  if (s.raids.length > 0) parts.push(`opens ${s.raids.join(', ')}`)
  else if (s.instances.length > 0) parts.push(`opens ${s.instances.join(', ')}`)
  for (const w of s.wiki) parts.push(`wiki, ${w.page}: "${w.note}"`)
  return parts.join(' · ')
}

/** The wiki page the export is meant for, and its edit link. */
export const VOIDLING_WIKI_PAGE = 'Voidling'
export const VOIDLING_WIKI_EDIT = `https://eqlwiki.com/index.php?title=${VOIDLING_WIKI_PAGE}&action=edit`

/**
 * The "Voidling locations" table for the wiki: zone, location, the raid it opens, the source. `zoneName` turns
 * the log's spelling into the wiki's (`gapWikiZone.ts wikiZoneNamer`); `zoneLink` makes the link
 * (`wikiZoneLink`). A spot with no `/loc` leaves the location to the wiki's words or blank: never a guess.
 */
export function voidlingWikiTable(spots: readonly VoidlingSpot[], zoneName: (raw: string) => string = (z) => z, zoneLink: (zone: string) => string = (z) => `[[${z}]]`): string {
  const rows = [...spots].sort((a, b) => zoneName(a.zone).localeCompare(zoneName(b.zone)))
  const out = ['== Voidling locations ==', '{| class="wikitable sortable"', '! Zone !! Location !! Opens !! Source']
  for (const s of rows) {
    const where = s.loc !== undefined ? voidlingLocText(s.loc) : (s.wiki.find((w) => w.raid !== undefined)?.note ?? '')
    const opens = s.raids.length > 0 ? s.raids.map((r) => `[[${r}]]`).join(', ') : s.instances.join(', ')
    const src: string[] = []
    if (s.lastTs !== undefined) src.push(`Seen in a player's log, last ${voidlingDay(s.lastTs)}`)
    for (const w of s.wiki) if (!src.includes(`[[${w.page}]]`)) src.push(`[[${w.page}]]`)
    if (src.length === 0 && s.seed.length > 0) src.push("Seen in a player's log")
    out.push('|-', `| ${zoneLink(zoneName(s.zone))} || ${where} || ${opens} || ${src.join(', ')}`)
  }
  out.push('|}')
  return out.join('\n')
}
