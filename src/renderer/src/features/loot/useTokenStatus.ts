// loot/useTokenStatus.ts — the token card's numbers (shared/reincarnationTokens.ts) from the progression module's void,
// crawl and token-task columns and the held inventory export. Light on purpose: it reads the held progress copy, not
// the held-count fold, so the Overview's pills cost no loot-history pass.

import { useMemo } from 'react'
import type { ProgressionSnap } from '@shared/types'
import { tokenStatus, type TokenStatus } from '@shared/reincarnationTokens'
import { weeklyRaidsDone } from '@shared/weeklyRaids'
import { useModule } from '../../lib/useModule'
import { foldInventory, itemCountKey } from '../../lib/itemName'
import { useLockoutWeek } from '../bosses/useLockoutWeek'
import { useHeldProgress } from '../posky/progressStore'

const NONE: readonly number[] = []
const NO_STEPS: readonly string[] = []

/** When the export was written (its own stamp, else when the app read it), or undefined. */
export function exportInstant(src: { generatedAt?: number; loadedAt: string } | undefined): number | undefined {
  if (src === undefined) return undefined
  const at = src.generatedAt ?? Date.parse(src.loadedAt)
  return Number.isNaN(at) ? undefined : at
}

export function useTokenStatus(): TokenStatus {
  const [progress] = useHeldProgress()
  const prog = useModule<ProgressionSnap>('progression')
  // the week ticks, so a window left open over the Tuesday reset rolls to the new week
  const weekStart = useLockoutWeek(true).week.start
  const voidGiven = prog?.voidTs ?? NONE
  const raidsDone = useMemo(() => weeklyRaidsDone(prog), [prog])
  const crawlTs = prog?.crawlTs ?? NONE
  const tokenTs = prog?.tokenTs ?? NONE
  const tokenStep = prog?.tokenStep ?? NO_STEPS
  return useMemo(() => {
    const src = progress?.inventorySource
    const exportAt = exportInstant(src)
    return tokenStatus(
      {
        voidGiven,
        raidsDone,
        crawlTs,
        tokenTs,
        tokenStep,
        exported: src ? foldInventory(progress?.inventory ?? {}) : null,
        ...(exportAt === undefined ? {} : { exportAt }),
        weekStart
      },
      itemCountKey
    )
  }, [progress, voidGiven, raidsDone, crawlTs, tokenTs, tokenStep, weekStart])
}
