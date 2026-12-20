// leveling/guide/useLogGuide.ts — the player's own guide rows, climbs and crawls, from the snapshots
// the Leveling tab already reads. The RAW progression snapshot on purpose, not
// `useCreditedProgression`: that one moves merchant sales onto their loot and blanks `coinSold`, and
// the guide pairs each merchant sale with the kept loot it paid for itself, valuing that loot at the
// sale (shared/levelingGuideCoin.ts `keptValue`).

import { useMemo } from 'react'
import type { LevelingSnap, ProgressionSnap } from '@shared/types'
import { guideJourneyElapsed } from '@shared/guideJourneyElapsed'
import { guideFromLog, type GuideLog } from '@shared/levelingGuideLog'
import type { GuideData, GuidePrefs } from '@shared/levelingGuide'
import { sinceFrom } from '@shared/levelingGuideRate'
import {
  climbEdits,
  playerCrawls,
  guideClimbs,
  nextClimbMultiplier,
  reincarnatedSoFar,
  type GuideClimb,
  type PlayerCrawls,
  type Reincarnated
} from '@shared/levelingGuideClimbs'
import { useModule } from '../../../lib/useModule'
import { useLootHistory } from '../../loot/useLootHistory'
import { EMPTY_PROGRESSION } from '../progressionDelta'
import { EMPTY_LEVELING } from '../levelingModule'

export interface LogGuide {
  elapsed: GuideData | undefined
  log: GuideLog
  climbs: GuideClimb[]
  reincarnated: Reincarnated
  /** the next climb's multiplier at a ding to a level (1 = base rate) */
  nextMultiplier: (level: number) => number
  crawls: PlayerCrawls
}

/** undefined = all journeys; null = journey filter on but no run found (an empty result). */
export function useLogGuide(prefs: Pick<GuidePrefs, 'rate' | 'climbRanks' | 'next' | 'since'>, journeyFrom?: number | null, timeMode: 'active' | 'real' = 'active'): LogGuide {
  const snap = useModule<ProgressionSnap>('progression') ?? EMPTY_PROGRESSION
  const leveling = useModule<LevelingSnap>('leveling') ?? EMPTY_LEVELING
  const loot = useLootHistory()
  const { levels, aaSpends: spends } = leveling
  const input = useMemo(() => ({ levels, spends, snap }), [levels, spends, snap])
  const climbs = useMemo(() => guideClimbs(input, prefs.climbRanks), [input, prefs.climbRanks])
  const reincarnated = useMemo(() => reincarnatedSoFar(input), [input])
  // one function per pick and log: guideFromLog's memo keys on it
  const nextMultiplier = useMemo(() => nextClimbMultiplier(prefs.next, reincarnated), [prefs.next, reincarnated])
  const { rate, since } = prefs
  // "Since" (owner, 2026-11-29: "perhaps also include some sort of last 30 days calculation to
  // exclude OLD data as an option?"): local midnight N days back, moving on with the day
  const today = new Date().toDateString()
  const sinceStart = useMemo(() => sinceFrom(since, new Date(today).getTime()), [since, today])
  const from = journeyFrom === undefined ? sinceStart : journeyFrom === null ? Infinity : Math.max(journeyFrom, sinceStart ?? -Infinity)
  const log = useMemo(
    () =>
      guideFromLog({
        snap,
        dings: levels,
        spends,
        loot,
        rate,
        nextClimb: nextMultiplier,
        climbRanks: climbEdits(climbs),
        ...(from === null ? {} : { window: { from, to: Infinity } })
      }),
    [snap, levels, spends, loot, rate, nextMultiplier, climbs, from]
  )
  const elapsed = useMemo(() => timeMode === 'real' && journeyFrom !== undefined
    ? guideJourneyElapsed({ snap, dings: levels, spends, from: from ?? Infinity }) : undefined,
  [timeMode, journeyFrom, snap, levels, spends, from])
  const crawls = useMemo(() => playerCrawls(snap, loot), [snap, loot])
  return { log, elapsed, climbs, reincarnated, nextMultiplier, crawls }
}
