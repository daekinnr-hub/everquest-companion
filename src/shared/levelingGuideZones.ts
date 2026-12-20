// shared/levelingGuideZones.ts — the Leveling guide's zone filters (owner, 2026-11-28, Part B2;
// requirements/leveling-zones.md): hidden zones, the wishlist filter, merged difficulty versions,
// and (2026-11-29) the raid bosses' instances left out.
// Pure. Filters work on the rows, so the heatmap, the route and the ranked list all follow them.
//
// NAMES: the guide shows the game's printed names. A typed name finds a zone by its own name, or by
// any spelling `zones.ts` knows for it (aliases, the mob catalog's names); the fold is the mockup's
// (lowercase, a leading "the " dropped, everything but letters and digits removed).

import { EVERY_RELEASE, zoneHiddenHere, type EraView } from './eraView'
import type { FarmVisitRow, GoldRow, GuideData, LevelRow, LevelVisitRow, MoteRow } from './levelingGuide'
import { baseZoneName, zoneKind } from './levelingGuide'
import { mobKey } from './planner/itemSupply'
import type { RaidTarget } from './types'
import { zoneBaseName, zoneEntryFor, zoneEntryFromCatalog, zoneKey } from './zones'

export function foldZoneText(s: string): string {
  return s
    .toLowerCase()
    .trim()
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, '')
}

/** Hidden when the zone itself or its base zone (all difficulty versions) is on the list. */
export function isHiddenZone(zone: string, hidden: readonly string[]): boolean {
  return hidden.includes(zone) || hidden.includes(baseZoneName(zone))
}

/** Every printed name in the rows, and every base name, sorted. */
export function guideZoneNames(data: GuideData): string[] {
  const out = new Set<string>()
  for (const rows of [data.levels, data.gold, data.motes]) {
    for (const r of rows) {
      out.add(r[0])
      out.add(baseZoneName(r[0]))
    }
  }
  return [...out].sort((a, b) => a.localeCompare(b))
}

export interface ZoneMatch {
  zone: string
  /** the typed text, when it was another spelling rather than the zone's own name */
  via: string | null
}

const sameZone = (a: string, b: string): boolean => {
  const ea = zoneEntryFor(a)
  return ea !== null && ea.short === zoneEntryFor(b)?.short
}

/** The zone a typed name means among `names` (the guide's printed names); a base name wins. */
export function resolveZoneText(text: string, names: readonly string[]): ZoneMatch | null {
  const f = foldZoneText(text)
  if (f === '') return null
  const own = names.find((z) => foldZoneText(z) === f)
  if (own !== undefined) return { zone: own, via: null }
  const entry = zoneEntryFor(text) ?? zoneEntryFromCatalog(text)
  if (entry === null) return null
  const hits = names.filter((z) => sameZone(z, entry.name))
  const zone = hits.find((z) => zoneBaseName(z) === z) ?? hits[0]
  return zone === undefined ? null : { zone, via: text.trim() }
}

/** What the search box offers: each name, and each other spelling that leads to one of them. */
export function zoneSuggestions(names: readonly string[]): { text: string; zone: string }[] {
  const out = names.map((z) => ({ text: z, zone: z }))
  const seen = new Set(names.map(foldZoneText))
  for (const z of names) {
    if (zoneBaseName(z) !== z) continue
    const entry = zoneEntryFor(z)
    for (const alias of [entry?.name ?? '', ...(entry?.aliases ?? [])]) {
      if (alias === '' || seen.has(foldZoneText(alias))) continue
      seen.add(foldZoneText(alias))
      out.push({ text: alias, zone: z })
    }
  }
  return out
}

// ---- wishlist ---------------------------------------------------------------------------------

export interface WishDrop {
  item: string
  mob: string
}

/** A wished item and where the data says it drops (mob and the wiki's zone spellings). */
export interface WishSource {
  item: string
  sources: readonly { mob: string; zones: readonly string[] }[]
}

export type WishIndex = ReadonlyMap<string, WishDrop[]>

/** One key per zone, from any spelling: the map stem when zones.ts knows it, else the fold. */
function zoneJoinKey(name: string, catalog: boolean): string {
  const entry = catalog ? zoneEntryFromCatalog(name) : zoneEntryFor(name)
  return entry ? entry.short : `?${zoneKey(name)}`
}

/** Wishes by drop zone; one line per item per zone, its first mob. */
export function wishZoneIndex(wishes: readonly WishSource[]): WishIndex {
  const out = new Map<string, WishDrop[]>()
  const add = (zone: string, drop: WishDrop): void => {
    const k = zoneJoinKey(zone, true)
    const list = out.get(k) ?? []
    if (!list.some((d) => d.item === drop.item)) list.push(drop)
    out.set(k, list)
  }
  for (const w of wishes) {
    for (const s of w.sources) for (const z of s.zones) add(z, { item: w.item, mob: s.mob })
  }
  return out
}

export function wishesFor(zone: string, index: WishIndex): WishDrop[] {
  return index.get(zoneJoinKey(zone, false)) ?? []
}

// ---- the filter -------------------------------------------------------------------------------

export interface GuideZoneFilter {
  hidden: readonly string[]
  /** only zones where a wished item drops */
  wishOnly: boolean
  wishes: WishIndex
  /** difficulty versions folded into the base zone */
  merge: boolean
  /** leave the raid bosses' instances out (`isGuideRaidZone`) */
  excludeRaid?: boolean
  /** the raid bosses' home zones as `zones.ts` keys, `guideRaidZones(targets)` */
  raidZones?: ReadonlySet<string>
  /** the tab's Era chip: zones of a release it leaves out go, every version of them */
  era?: EraView
}

/**
 * The raid encounters "Exclude raid" leaves out (owner, 2026-11-29: "yes dungeon crawls and
 * INSTANCES that are not raids. Basically just the final bosses have the unique loot i believe.
 * (Vox, nagafin, CT, innoruk) Technically sky is not a raid"). Roster names (`bosses.json`).
 */
export const GUIDE_RAID_BOSSES: readonly string[] = ['Lady Vox', 'Lord Nagafen', 'Cazic Thule', 'Innoruuk', 'Master Yael', 'Phinigel Autropos']

/** The raid bosses' home zones as `zones.ts` keys (permafrost, soldungb, fearplane, hateplane, plus Old Paineel's and Kedge Keep's: owner, 2026-11-29, "yes yael and phinigel are raid boss fights"), from the roster. */
export function guideRaidZones(targets: readonly Pick<RaidTarget, 'name' | 'zone'>[]): Set<string> {
  const bosses = new Set(GUIDE_RAID_BOSSES.map(mobKey))
  const out = new Set<string>()
  for (const t of targets) {
    const entry = bosses.has(mobKey(t.name)) ? zoneEntryFor(t.zone) : null
    if (entry !== null) out.add(entry.short)
  }
  return out
}

/**
 * A raid boss's instance, for "Exclude raid": the `<Zone> - Group[ N (Word)]` or `- Solo` version
 * of one of the raid bosses' zones (`guideRaidZones`). The other versions of those zones (open,
 * private instance, every difficulty), the Plane of Sky and every other zone stay.
 *
 * WHY THE " - Group" NAME. The raid fight has no zone key of its own: `zones.ts` files
 * `The Permafrost Caverns - Group` under `permafrost` with Permafrost Keep, `Nagafen's Lair - Group`
 * under `soldungb` with Nagafen's Lair, and so on. What tells the fight apart is the printed name.
 * Measured on the owner's logs (Aug 12 to Nov 29, 2026, every zone stay): in these four zones the
 * boss dies only in the `- Group` / `- Solo` versions (Vox in `The Permafrost Caverns - Group*` 21
 * stays of 21, Nagafen in `Nagafen's Lair - Group*` 17 of 20, Cazic-Thule in `The Plane of Fear -
 * Group*` / `- Solo 4` 25 of 27, Innoruuk in `The Plane of Hate - Group*` 29 of 31), never in a
 * plain or `N (Word)` version, and none of those 99 stays printed `You have completed the Dungeon
 * Crawl` (the Planes' crawls came in the plain versions: Fear 6, Hate 6). So here the `- Group` name
 * is the voidling's raid instance, not a crawl, though `zoneKind` calls it `DC`. A drop-by-drop
 * rule (only the boss's own loot) is not open to the guide: its rows are per zone, not per mob.
 */
export function isGuideRaidZone(zone: string, raidZones: ReadonlySet<string>): boolean {
  if (zoneKind(zone) !== 'DC') return false
  const entry = zoneEntryFor(zone)
  return entry !== null && raidZones.has(entry.short)
}

/** Does the filter keep this printed zone: not hidden, its release ticked, (asked) a wished drop, (asked) no raid instance. */
export function guideZoneKeep(f: GuideZoneFilter): (zone: string) => boolean {
  const era = f.era ?? EVERY_RELEASE
  const raid = f.excludeRaid === true ? (f.raidZones ?? new Set<string>()) : null
  return (zone: string): boolean =>
    !isHiddenZone(zone, f.hidden) &&
    !zoneHiddenHere(baseZoneName(zone), era) &&
    (!f.wishOnly || wishesFor(zone, f.wishes).length > 0) &&
    (raid === null || !isGuideRaidZone(zone, raid))
}

/** The rows without hidden (or, asked, wishless or raid-boss) zones, versions merged when asked. */
export function filterGuideData(data: GuideData, f: GuideZoneFilter): GuideData {
  const keep = guideZoneKeep(f)
  const name = (zone: string): string => (f.merge ? baseZoneName(zone) : zone)
  return {
    levels: data.levels.filter((r) => keep(r[0])).map((r): LevelRow => [name(r[0]), r[1], r[2], r[3], r[4]]),
    gold: data.gold.filter((r) => keep(r[0])).map((r): GoldRow => [name(r[0]), r[1], r[2], r[3], r[4], r[5]]),
    motes: data.motes.filter((r) => keep(r[0])).map(([zone, ...rest]): MoteRow => [name(zone), ...rest]),
    dc: data.dc,
    // the same rows visit by visit (My log); merged versions keep their visits apart by start
    ...(data.visits === undefined
      ? {}
      : {
          visits: {
            levels: data.visits.levels.filter((r) => keep(r[0])).map(([zone, ...rest]): LevelVisitRow => [name(zone), ...rest]),
            farm: data.visits.farm.filter((r) => keep(r[0])).map(([zone, ...rest]): FarmVisitRow => [name(zone), ...rest])
          }
        })
  }
}
