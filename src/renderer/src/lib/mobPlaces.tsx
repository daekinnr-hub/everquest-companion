// lib/mobPlaces.ts — the place chips' lookup for a dropper: open world, Dungeon Crawl, raid (shared/mobPlace.ts says
// how), by the player's own loot, else the sightings shipped with the app (shared/sightingsSeed.ts). Built for an
// open hover: the player's loot history folded by corpse once per snapshot (and crawl runs), the
// raid roster and the catalog once per window. The card face's item chip (`ItemPlaceChip`) is the player's own loot of the
// item when it names a place (the hover's "You looted it"), else the same lookup over every dropper of the item
// (shared/mobPlace.ts `itemPlace`).

import { useMemo, type JSX } from 'react'
import { lootedPlaces } from '@shared/droppedBy'
import { perObject } from '@shared/gapMemo'
import { PLACE_LABEL } from '@shared/lootPlace'
import { itemPlace, mobPlaces, seenPlacesByMob, type ItemPlace, type MobPlaces } from '@shared/mobPlace'
import { mobKey, raidFactsOf, type RaidFacts } from '@shared/planner/itemSupply'
import { seenOrSeed } from '@shared/sightingsSeed'
import type { LootEvent } from '@shared/types'
import { getBossData } from '../data'
import { useLootHistory } from '../features/loot/useLootHistory'
import { catalogMob } from './itemSources'
import { lootOf, useCrawlStays } from './lootedByYou'
import { PlaceChips } from './PlaceChips'
import { useQuietHandlers } from './quietHover'

let ROSTER: RaidFacts | null = null
const roster = (): RaidFacts => (ROSTER ??= raidFactsOf(getBossData().targets))

/** One fold per (history, crawl runs) pair: the corpse map changes only when either does. */
const seenFor = perObject((history: readonly LootEvent[]) => perObject((crawls: ReadonlySet<number>) => seenPlacesByMob(history, crawls)))

/** `(mob) => its places`, for every source line an open hover draws. */
export function useMobPlaces(): (mob: string) => MobPlaces {
  const history = useLootHistory()
  const crawls = useCrawlStays()
  return useMemo(() => {
    const seen = seenFor(history)(crawls)
    return (mob: string) => mobPlaces(mob, { mob: catalogMob(mob), roster: roster(), seen: seenOrSeed(mob, seen.get(mobKey(mob))) })
  }, [history, crawls])
}

/** A dropper's place chips, after its source line; nothing for a mob nothing places. */
export function MobPlaceChips({ mob, fontSize }: { mob: string; fontSize?: number }): JSX.Element | null {
  const at = useMobPlaces()(mob)
  return <PlaceChips places={at.places} titles={at.titles} openGuess={at.openGuess} fontSize={fontSize} />
}

/** The place chip's word, for the card width (gear/sheetCardWidth.ts); undefined with no chip. */
export const placeLabel = (at: ItemPlace | null): string | undefined => (at === null ? undefined : PLACE_LABEL[at.place])

/** The item a place chip is for: its name (the player's own loot of it) and its droppers. */
export interface PlacedItem {
  name: string
  dropMobs?: readonly string[]
}

/** `(item) => its place` (shared/mobPlace.ts `itemPlace`): Raid or Dungeon Crawl loot, by your own loot of it first, else null. */
export function useItemPlaceOf(): (item: PlacedItem) => ItemPlace | null {
  const history = useLootHistory()
  const crawls = useCrawlStays()
  const placesOf = useMobPlaces()
  return useMemo(() => (item: PlacedItem) => itemPlace(item.dropMobs, placesOf, lootedPlaces(lootOf(history, item.name), crawls)), [placesOf, history, crawls])
}

/**
 * THE ITEM'S PLACE ON A CARD FACE (owner, 2026-12-15: "put this raid icon to the main panel ... you can leave the square
 * [] so it stands out"): the hover's own place chip among a sheet card's tags and after a Next best name. Its hover
 * keeps the card's (or the row's) compare shut while the pointer is on it.
 */
export function ItemPlaceChip({ at, gap }: { at: ItemPlace | null; gap?: number }): JSX.Element | null {
  const quiet = useQuietHandlers()
  if (at === null) return null
  return (
    <span data-testid="bis-item-place" data-place={at.place} style={{ display: 'inline-flex', alignItems: 'center' }} {...quiet}>
      <PlaceChips places={[at.place]} titles={{ [at.place]: at.title }} gap={gap} />
    </span>
  )
}
