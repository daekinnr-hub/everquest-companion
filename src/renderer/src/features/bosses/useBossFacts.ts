// bosses/useBossFacts.ts — the live inputs of the board's readings (bossReadings.ts), READ ONCE AT THE BOARD,
// NOT IN EVERY ROW (2026-12-12). Each row, and each boss of the summary's two lists, used to subscribe to the
// classes, the wish list, the voidlings and the drops itself: 120 readers, all of them re-rendered by any
// cast of yours. The board (BossBoard.tsx) reads them once and hands the readings down by context.

import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { hasWish } from '@shared/planner/wishlist'
import type { ClassAbbr } from '@shared/classCombo'
import { getBossData } from '../../data'
import { sourceItemKey } from '../../lib/itemSources'
import { useEraView } from '../../lib/useEraFilter'
import { useMetVersion } from '../../lib/useMetInLog'
import { useVoidlingSpots } from '../maps/useVoidlings'
import { useCurrentClasses } from '../profiles/ClassComboData'
import { useWishlist } from '../wishlist/useWishlist'
import { askDrops, useDropsLanded } from './bossDrops'
import { readBosses, type BossReadings, type ReadingSlots } from './bossReadings'
import { useRaidIntel } from './useRaidIntel'

const ROSTER = getBossData().targets

/** The current loadout's resolved classes: "your classes" for the gold i and the blue loot names. */
export function useMyClasses(): readonly ClassAbbr[] {
  return useCurrentClasses()
}

/** The wish list as a predicate over item names (false until the list has loaded). */
function useIsWished(): (item: string) => boolean {
  const wishlist = useWishlist()
  return useMemo(() => (item: string) => wishlist.ready && hasWish(wishlist.list, sourceItemKey(item)), [wishlist])
}

/** The whole roster's readings, read once for the board (BossBoard.tsx). */
export function useBossReadings(): BossReadings {
  const raid = useRaidIntel()
  const mine = useMyClasses()
  const isWished = useIsWished()
  const spots = useVoidlingSpots()
  const met = useMetVersion()
  const landed = useDropsLanded()
  const era = useEraView('bosses', false)
  const [kepts] = useState<ReadingSlots>(() => new Map())
  useEffect(() => {
    if (raid) for (const target of ROSTER) askDrops(raid.of(target).page)
  }, [raid])
  return useMemo(() => {
    void landed // a landed lookup is read by `landedDrops`
    return readBosses(ROSTER, { raid, mine, isWished, spots, met, era }, kepts)
  }, [raid, mine, isWished, spots, met, era, landed, kepts])
}

export const BossReadingsContext = createContext<BossReadings>(new Map())

/** The board's readings, by target name. */
export const useBoardReadings = (): BossReadings => useContext(BossReadingsContext)
