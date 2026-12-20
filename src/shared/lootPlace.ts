// shared/lootPlace.ts — OPEN WORLD, DUNGEON CRAWL OR RAID: where a loot dropped, and where a mob is known to drop it
// (owner, 2026-12-15, on the Cobalt Boots hover: "how do we know if it's from the raid instance or the non-raid?", then
// "find a way to make it obvious if it's open world or raid specific loot", then "perhaps by the mob that they drop
// from"; requirements/loot-place.md).
//
// ONE LOOTED COPY. The engine stamps each loot row with the place it stood in (`loot_place.rs`): `raid` (a `- Group` /
// `- Solo` zone line, the raid instance), `instance` (a private or invited instance) or `open`, and `stay`, the time of
// the zone line that place began at. Whether an instance was a Dungeon Crawl is printed only at its end, so the row
// cannot carry it: an instance whose `stay` is the `startTs` of a COMPLETED crawl run (`crawlKills`) is a crawl's, as is
// an open stay that a completion turned into a run. An instance with no completion stays `instance`: the wiki's Dungeon
// Crawl page sets a crawl against a Normal instance, and the log does not tell them apart until the completion.
//
// Pure, relative imports; tests/lootPlace.test.mts.

import type { CrawlKillsSnap } from './crawlKills'

/** Where a drop happened, or where a mob drops it. */
export type DropPlace = 'open' | 'crawl' | 'instance' | 'raid'

/** What the engine stamps on a loot row (`loot.rs`); the crawl is the app's join. */
export type LootRowPlace = 'open' | 'instance' | 'raid'

/** The chip's word. */
export const PLACE_LABEL: Readonly<Record<DropPlace, string>> = {
  open: 'Open world',
  crawl: 'Dungeon Crawl',
  instance: 'Instance',
  raid: 'Raid'
}

/** The open world chip's word for a mob only the wiki places there (shared/mobPlace.ts `openGuess`; owner, 2026-12-16). */
export const OPEN_GUESS_LABEL = 'Open world ?'

/** The order chips stand in: the open world first, the raid last. */
export const PLACE_ORDER: readonly DropPlace[] = ['open', 'crawl', 'instance', 'raid']

/** The starts of every COMPLETED crawl run the log shows, the live one included: the join for a row's `stay`. */
export function crawlStays(snap: Pick<CrawlKillsSnap, 'live' | 'runs'> | null | undefined): ReadonlySet<number> {
  const out = new Set<number>()
  for (const r of [...(snap?.runs ?? []), ...(snap?.live ? [snap.live] : [])]) if (typeof r.doneTs === 'number') out.add(r.startTs)
  return out
}

/** One looted copy's place, or undefined for a row folded before any zone line (or by an engine that did not stamp it). */
export function lootRowPlace(row: { place?: string; stay?: number }, crawls: ReadonlySet<number>): DropPlace | undefined {
  if (row.place === 'raid') return 'raid'
  if (row.place !== 'instance' && row.place !== 'open') return undefined
  if (typeof row.stay === 'number' && crawls.has(row.stay)) return 'crawl'
  return row.place
}

/** A `- Group` / `- Solo` tail: the raid instance's zone line (`Karnor's Castle - Group 2 (Adaptive)`). */
const RAID_TAIL = /\s-\s*((?:Group|Solo)\b.*)$/i

/**
 * THE ONE RAID RULE on the app's side (the engine's is `loot_place.rs is_raid_line`): a `- Group` / `- Solo` zone line is
 * the RAID instance, in every zone. MEASURED.md "Places of a zone" (2026-12-15, every log of the owner's, Aug 12 to Dec
 * 15): 189 such stays in 12 zones, the six classic raid zones and Karnor's Castle, Veeshan's Peak, Chardok, The Ruins of
 * Sebilis, The Skyfire Mountains and Lake of Ill Omen; none printed `You have completed the Dungeon Crawl`, and all 121
 * completions came in a plain zone line. Read by the loot chips (`raidTier`) and the drop upload (`dropObs/events.ts
 * instanceOf`), so the two never disagree.
 */
export function isRaidZoneLine(zoneLine: string | undefined): boolean {
  return RAID_TAIL.test(zoneLine?.trim() ?? '')
}

/**
 * The raid instance's tier as the zone line printed it: `Karnor's Castle - Group 2 (Adaptive)` -> `Group 2 (Adaptive)`,
 * `The Plane of Fear - Solo 4 (Refined)` -> `Solo 4 (Refined)`. Undefined for a line with no `- Group` / `- Solo`.
 */
export function raidTier(zoneLine: string | undefined): string | undefined {
  const m = RAID_TAIL.exec(zoneLine?.trim() ?? '')
  return m?.[1]?.trim()
}

/** A place's hover: what the chip means, and the raid's tier lines when the log printed them. */
export function placeTitle(place: DropPlace, tiers: readonly string[] = []): string {
  switch (place) {
    case 'raid':
      return tiers.length === 0 ? 'Raid instance' : `Raid instance: ${tiers.join(', ')}`
    case 'crawl':
      return 'Dungeon Crawl: an instance that printed the crawl completion'
    case 'instance':
      return 'A private instance with no Dungeon Crawl completion: a Normal instance or an unfinished crawl'
    case 'open':
      return 'Open world: no instance'
  }
}
