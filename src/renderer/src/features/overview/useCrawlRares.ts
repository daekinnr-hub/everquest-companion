// useCrawlRares — the Overview's Dungeon Crawl rares with this run's ticks (owner, 2026-12-08: "which
// rare am I missing"). The same pack the Dungeon Crawl overlay asks for (main/zoneLootPack.ts, saved
// "rare creature" cons marked), this session's marked cons joined, and the kills module's ticks: all
// of it shared/crawlRares.ts. Null while no run is on screen. The pack alone (`useCrawlPack`) also
// marks the named mobs of the Dungeon Crawl 100% mark (CrawlMarkControls.tsx).

import { useEffect, useMemo, useState } from 'react'
import { crawlPlace, type CrawlRun } from '@shared/crawlKills'
import { crawlRareTally, crawlRares, slainThisRun, type CrawlRareTally } from '@shared/crawlRares'
import type { KillsSnap } from '@shared/kills'
import type { ConsiderSnap } from '@shared/types'
import { EMPTY_ZONE_LOOT_PACK, type ZoneLootPack } from '@shared/zoneLoot'
import { ringRareCons, withRareSpawns } from '@shared/zoneLootRare'
import { useMetVersion } from '../../lib/useMetInLog'
import { useModule } from '../../lib/useModule'

/** The run's zone pack with this session's rare cons joined; the empty pack while no run is on screen. */
export function useCrawlPack(run: Pick<CrawlRun, 'zone'> | null): ZoneLootPack {
  const zone = run === null ? '' : crawlPlace(run.zone).zone
  const [pack, setPack] = useState<ZoneLootPack>(EMPTY_ZONE_LOOT_PACK)
  const era = useMetVersion()
  useEffect(() => {
    if (zone === '') {
      setPack(EMPTY_ZONE_LOOT_PACK)
      return
    }
    let alive = true
    void window.eq.getZoneLoot(zone).then(
      (p) => {
        if (alive) setPack(p)
      },
      () => undefined
    )
    return () => {
      alive = false
    }
  }, [zone, era])
  const consider = useModule<ConsiderSnap>('consider')
  return useMemo(() => withRareSpawns(pack, ringRareCons(consider)), [pack, consider])
}

export function useCrawlRares(run: Pick<CrawlRun, 'zone' | 'startTs'> | null): CrawlRareTally | null {
  const pack = useCrawlPack(run)
  const kills = useModule<KillsSnap>('kills')
  const rares = useMemo(() => crawlRares(pack), [pack])
  return useMemo(() => (run === null ? null : crawlRareTally(rares, slainThisRun(kills?.mobs, run))), [rares, kills, run])
}
