// maps/world/useWorldLayers.ts — the World map's two optional layers, worked out only while each is on
// (shared/worldMap/layers.ts): the Wish list (wished items each zone's mobs drop; the Where to level tab's
// own join over the mob catalog, under the Maps tab's era switch) and Where to level (the Leveling tab's
// zone bands against the character's level, which follows a ding).

import { useMemo } from 'react'
import type { ProgressionSnap } from '@shared/types'
import { metVersion } from '@shared/metInLog'
import { worldLevels, worldWishes, type LevelHere, type WishHere } from '@shared/worldMap/layers'
import { useModule } from '../../../lib/useModule'
import { EMPTY_PROGRESSION } from '../../leveling/progressionDelta'
import { useStatedLevel } from '../../leveling/useStatedLevel'
import { MOB_CATALOG } from '../../mobs/mobSearch'
import { useWishlist } from '../../wishlist/useWishlist'
import { useMapsEra } from '../useMapData'
import { zoneBands } from '../zoneBands'

export interface WorldLayers {
  wish?: ReadonlyMap<string, readonly WishHere[]>
  level?: ReadonlyMap<string, LevelHere>
  /** the character's level the ring reads, null when the log has not said */
  levelOf: number | null
}

export function useWorldLayers(on: { wish: boolean; level: boolean }): WorldLayers {
  const eraOnly = useMapsEra()
  const entries = useWishlist().list.entries
  const stated = useStatedLevel(useModule<ProgressionSnap>('progression') ?? EMPTY_PROGRESSION).level
  const met = metVersion()
  const wish = useMemo(
    () => (on.wish ? worldWishes(new Map(entries.map((e) => [e.itemKey, e.name])), MOB_CATALOG, eraOnly) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `met` keys the era verdicts the walk reads through mobOutOfEra
    [on.wish, entries, eraOnly, met]
  )
  const level = useMemo(
    () => (on.level && stated !== null ? worldLevels(zoneBands(eraOnly), stated, eraOnly) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `met` keys zoneBands' cache of era verdicts
    [on.level, stated, eraOnly, met]
  )
  return { ...(wish === undefined ? {} : { wish }), ...(level === undefined ? {} : { level }), levelOf: stated }
}
