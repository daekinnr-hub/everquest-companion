// shared/mobPlace.ts — WHERE A MOB DROPS ITS LOOT: open world, Dungeon Crawl, raid (owner, 2026-12-15: "find a way to
// make it obvious if it's open world or raid specific loot", then "perhaps by the mob that they drop from";
// requirements/loot-place.md). One chip per place on every source line that names the mob.
//
// THE EVIDENCE, each place with the reason its hover gives:
//   RAID        the wiki files the mob under Raid Encounters (`mobIsRaidOnly`, the owner's exceptions out), the Raid
//               Targets list names it (`raidFactsOf`), the wiki lists it in a zone's raid instance (`raidZones`), or
//               the player looted its corpse in a raid instance (`- Group` / `- Solo` zone line).
//   OPEN WORLD  the player looted its corpse in the open world, or the wiki lists it in a zone and marks it no raid
//               target (a raid-instance list's trash lives outside the instance too: questRaidMark.ts). Not inferred
//               for a raid target, nor for a mob the player has looted but never in the open world (only in raids, only
//               in Dungeon Crawls, or both: owner, 2026-12-15, "a mob seen only in Dungeon Crawls Dungeon Crawl").
//               The wiki alone is a GUESS (`openGuess`; owner, 2026-12-16: "say [open world ?] perhaps?"): the chip is
//               `Open world ?` until the player, or the shipped list, looted the mob there. The guess still lists the mob under the Maps tab's
//               Normal view and still keeps an item from being called raid-only; it is never sent anywhere (the drop
//               upload reads the log's own zone line, `dropObs/events.ts instanceOf`).
//   CRAWL       the player looted its corpse in a completed Dungeon Crawl (shared/lootPlace.ts). An instance that
//               printed no completion is not a place here: it is an instance of an open-world zone.
//   A mob the player never looted has the shipped sightings of other players in place of their own (sightingsSeed.ts).
// A mob the catalog does not know and the log never looted says nothing: no chip, never a guess.
//
// Pure, relative imports; tests/mobPlace.test.mts.

import type { LootedPlace } from './droppedBy'
import { isAcquisition } from './lootDisposition'
import { lootRowPlace, raidTier, PLACE_LABEL, PLACE_ORDER, type DropPlace } from './lootPlace'
import { mobKey, type RaidFacts } from './planner/itemSupply'
import { mobIsRaidOnly } from './raidOnly'
import type { MobEntry } from './mobTypes'
import type { LootEvent } from './types'

/** What the player's own loot rows say of one mob: the places its corpse was looted in, and a raid's tiers. */
export interface SeenPlaces {
  places: Set<DropPlace>
  tiers: string[]
  /** other players' loot, not this one's (the shipped seed, sightingsSeed.ts): the hover says so */
  others?: true
}

/** The player's loot history by corpse (`mobKey`): where each mob was looted. A chest and a row with no place say nothing. */
export function seenPlacesByMob(history: readonly LootEvent[], crawls: ReadonlySet<number>): ReadonlyMap<string, SeenPlaces> {
  const out = new Map<string, SeenPlaces>()
  for (const e of history) {
    const source = e.source?.trim()
    if (source === undefined || source === '' || !isAcquisition(e)) continue
    const place = lootRowPlace(e, crawls)
    if (place === undefined || place === 'instance') continue
    const key = mobKey(source)
    let seen = out.get(key)
    if (seen === undefined) {
      seen = { places: new Set(), tiers: [] }
      out.set(key, seen)
    }
    seen.places.add(place)
    const tier = place === 'raid' ? raidTier(e.zone) : undefined
    if (tier !== undefined && !seen.tiers.includes(tier)) seen.tiers.push(tier)
  }
  return out
}

/** One mob's places, each with its hover. Empty when nothing states one. */
export interface MobPlaces {
  places: DropPlace[]
  titles: Partial<Record<DropPlace, string>>
  /** `open` is among the places by the wiki's zone alone, with no loot of the player's: drawn `Open world ?` */
  openGuess?: true
}

export const NO_PLACES: MobPlaces = { places: [], titles: {} }

export interface MobPlaceFacts {
  /** the catalog row for the mob, when the catalog has it */
  mob: Pick<MobEntry, 'name' | 'zones' | 'raidTarget' | 'raidZones'> | undefined
  roster: Pick<RaidFacts, 'mobs'>
  /** the player's own loot rows for this mob (`seenPlacesByMob`), else the shipped seed's (`seenOrSeed`) */
  seen: SeenPlaces | undefined
}

type Reasons = Partial<Record<DropPlace, string[]>>

/** Is the mob a raid target: the wiki's Raid Encounters category (the owner's exceptions out) or the roster. */
const isRaidTarget = (name: string, f: MobPlaceFacts): boolean => (f.mob !== undefined && mobIsRaidOnly(f.mob)) || f.roster.mobs.has(mobKey(name))

/** The wiki's and the roster's raid reasons. */
function raidReasons(name: string, f: MobPlaceFacts): string[] {
  const raidZones = f.mob?.raidZones ?? []
  return [
    ...(f.mob !== undefined && mobIsRaidOnly(f.mob) ? ['the wiki files it under Raid Encounters'] : []),
    ...(f.roster.mobs.has(mobKey(name)) ? ['on the Raid Targets list'] : []),
    ...(raidZones.length > 0 ? [`the wiki lists it in the raid instance of ${raidZones.join(', ')}`] : [])
  ]
}

/** What the player's own loot says, place by place. */
function seenReasons(seen: SeenPlaces | undefined, why: Reasons): void {
  const at = seen?.places ?? new Set<DropPlace>()
  const tiers = seen?.tiers.length ? ` (${seen.tiers.join(', ')})` : ''
  const line = (where: string): string => (seen?.others ? `other players looted it ${where} (from their logs, not yours)` : `you looted it ${where}`)
  if (at.has('raid')) (why.raid ??= []).push(line(`in a raid instance${tiers}`))
  if (at.has('open')) (why.open ??= []).push(line('in the open world'))
  if (at.has('crawl')) (why.crawl ??= []).push(line('in a Dungeon Crawl'))
}

/**
 * The wiki's open world, a guess until looted there: a catalog mob in a named zone, no raid target, and not one the player's loot places only away
 * from the open world (raids, Dungeon Crawls). Without that, every crawl mob the wiki lists in its zone was Open world as
 * well, so no item was ever Dungeon Crawl loot on the card (2026-12-16 review: 534 Raid chips, 0 crawl).
 */
function wikiOpenZones(name: string, f: MobPlaceFacts): string | undefined {
  const seen = [...(f.seen?.places ?? [])]
  const neverOpenSeen = seen.length > 0 && !seen.includes('open')
  const zones = (f.mob?.zones ?? []).filter((z) => z.trim() !== '')
  if (f.mob === undefined || zones.length === 0 || isRaidTarget(name, f) || neverOpenSeen) return undefined
  return zones.join(', ')
}

/** The guess chip's hover: why it is only a guess. The wiki may list the mob in the raid instance too, or mark it a raid mob the owner took out. */
function guessTitle(zones: string, mob: MobPlaceFacts['mob']): string {
  const unmarked = mob?.raidTarget !== true && (mob?.raidZones ?? []).length === 0
  const why = unmarked ? ', nothing marks it as a raid mob,' : ''
  return `Open world ?: a guess. The wiki lists it in ${zones}${why} and you have not looted it in the open world yet`
}

/** Where `name` drops its loot, by the wiki, the raid roster and the player's own loot (header). */
export function mobPlaces(name: string, f: MobPlaceFacts): MobPlaces {
  const why: Reasons = {}
  const raid = raidReasons(name, f)
  if (raid.length > 0) why.raid = raid
  seenReasons(f.seen, why)
  const zones = wikiOpenZones(name, f)
  const openGuess = zones !== undefined && why.open === undefined
  if (zones !== undefined) (why.open ??= []).push(`the wiki lists it in ${zones} and marks no raid target`)
  const places = PLACE_ORDER.filter((p) => (why[p]?.length ?? 0) > 0)
  if (places.length === 0) return NO_PLACES
  const titles: Partial<Record<DropPlace, string>> = {}
  for (const p of places) titles[p] = `${PLACE_LABEL[p]}: ${(why[p] ?? []).join('; ')}`
  if (!openGuess) return { places, titles }
  titles.open = guessTitle(zones, f.mob)
  return { places, titles, openGuess }
}

/**
 * AN ITEM'S PLACE ON THE CARD FACE (owner, 2026-12-15, on Crown of Rile's Best in slot card: "can we also put this raid
 * icon to the main panel so it can be seen at a quick glance next to owned and lore and $"): `raid` when every dropper
 * that is placed (`mobPlaces`) drops it only in a raid, `crawl` when every one drops it only in a Dungeon Crawl.
 * Nothing for the open world, for droppers of mixed places, or when no dropper is placed (never a guess).
 *
 * THE PLAYER'S OWN LOOT OF THE ITEM COMES FIRST (2026-12-16 review: War-Hardened Legplates, looted from a "Chest" in a
 * Karnor's Castle raid, had no chip on its face while its hover said "You looted it: ... Raid"; a dropper named "Chest"
 * drops in every place, so the droppers alone placed nothing). When the item's own loot lines (`lootedPlaces`, the
 * hover's "You looted it") carry a place, the face chip is theirs: Raid when every placed line is a raid's, Dungeon Crawl
 * when every one is a crawl's, else nothing. Only an item with no placed loot of its own falls back to its droppers.
 */
export interface ItemPlace {
  place: 'raid' | 'crawl'
  /** the chip's hover: the droppers it stands on, and any not placed */
  title: string
}

/** How many dropper names the hover lists before "and N more". */
const NAMES_SHOWN = 4

const nameList = (names: readonly string[]): string =>
  names.length <= NAMES_SHOWN ? names.join(', ') : `${names.slice(0, NAMES_SHOWN).join(', ')} and ${String(names.length - NAMES_SHOWN)} more`

const ITEM_PLACE_WORD: Readonly<Record<ItemPlace['place'], string>> = { raid: 'Raid loot', crawl: 'Dungeon Crawl loot' }

const OWN_WORDS: Readonly<Record<ItemPlace['place'], string>> = { raid: 'in a raid instance', crawl: 'in a Dungeon Crawl' }

/** The item's place by the player's own loot of it; undefined when no loot line of it carries a place (the droppers decide). */
function ownItemPlace(own: readonly LootedPlace[]): ItemPlace | null | undefined {
  const placed = own.filter((p) => p.place !== undefined)
  if (placed.length === 0) return undefined
  const all = new Set(placed.map((p) => p.place))
  const only = all.size === 1 ? [...all][0] : undefined
  if (only !== 'raid' && only !== 'crawl') return null
  const tiers = [...new Set(placed.flatMap((p) => p.tiers ?? []))]
  const where = [...new Set(placed.map((p) => [p.zone, p.source ?? ''].filter((w) => w !== '').join(' · ')).filter((w) => w !== ''))]
  const tierText = tiers.length === 0 ? '' : ` (${tiers.join(', ')})`
  return { place: only, title: `${ITEM_PLACE_WORD[only]}: you looted it ${OWN_WORDS[only]}${tierText}${where.length === 0 ? '' : `: ${nameList(where)}`}` }
}

/**
 * The item's place: by the player's own loot of it (`own`, `lootedPlaces` of its rows) when that names a place, else by its
 * droppers (`dropMobs`, `''` where none is stated), each placed by `placesOf`; null when none qualifies.
 */
export function itemPlace(dropMobs: readonly string[] | undefined, placesOf: (mob: string) => MobPlaces, own: readonly LootedPlace[] = []): ItemPlace | null {
  const mine = ownItemPlace(own)
  return mine === undefined ? droppersPlace(dropMobs, placesOf) : mine
}

/** The item's place by its droppers alone. */
function droppersPlace(dropMobs: readonly string[] | undefined, placesOf: (mob: string) => MobPlaces): ItemPlace | null {
  const mobs = new Map<string, string>()
  for (const m of dropMobs ?? []) if (m.trim() !== '' && !mobs.has(mobKey(m))) mobs.set(mobKey(m), m.trim())
  const placed: string[] = []
  const unplaced: string[] = []
  const all = new Set<DropPlace>()
  for (const name of mobs.values()) {
    const at = placesOf(name).places
    if (at.length === 0) unplaced.push(name)
    else placed.push(name)
    for (const p of at) all.add(p)
  }
  const only = all.size === 1 ? [...all][0] : undefined
  if (only !== 'raid' && only !== 'crawl') return null
  const rest = unplaced.length === 0 ? '' : `; not placed: ${nameList(unplaced)}`
  return { place: only, title: `${ITEM_PLACE_WORD[only]}: dropped by ${nameList(placed)}${rest}` }
}
