// leveling/guide/useGuideJourney.ts — "Current trio & journey" (PR #25, alathon): the current
// trio's run, found from its recorded level-ups or started by hand. Its switches live in the
// Guide's own settings (`GuidePrefs.journey`, `timeMode`, `runStarts`: sanitized, one key), and a
// hand start is kept per character, server and exact trio (`journeyKey`), never as a global date.
// Below level 10 the run is on the character's two classes; once the tertiary arrives the trio's run
// continues it, and a hand start made under the pair's key still applies (`runStartKeys`).

import { useMemo } from 'react'
import type { CharacterSnap, LevelingSnap } from '@shared/types'
import { guideJourney, journeyKey, manualRunStart, runStartKeys, type GuideJourney } from '@shared/guideJourney'
import type { GuidePrefs, JourneyTime } from '@shared/levelingGuide'
import { useModule } from '../../../lib/useModule'
import { useComboSnap } from '../../profiles/ClassComboData'
import { EMPTY_LEVELING } from '../levelingModule'
import { primaryName } from '@shared/characterAliases'
import { useAliasAware } from '../../../lib/activeAliases'

export interface GuideJourneyState {
  /** the run's key, '' while the character or the trio is not known */
  identity: string
  timeMode: JourneyTime
  setTimeMode: (mode: JourneyTime) => void
  enabled: boolean
  setEnabled: (enabled: boolean) => void
  run: GuideJourney | null
  start: () => void
}

export function useGuideJourney(prefs: GuidePrefs, set: (patch: Partial<GuidePrefs>) => void): GuideJourneyState {
  // An alias's run is its character's: kept under the primary's name (lib/activeAliases.ts).
  const character = useAliasAware(useModule<CharacterSnap>('character')?.character)
  const combo = useComboSnap()
  const levels = (useModule<LevelingSnap>('leveling') ?? EMPTY_LEVELING).levels
  const keys = character ? runStartKeys(combo).map((classes) => journeyKey(primaryName(character), character.server, classes)) : []
  const identity = keys[0] ?? ''
  const manual = manualRunStart(prefs.runStarts, keys)
  // the clock is read when the run's inputs change, not per render: a run only moves on new log lines
  const run = useMemo(
    () => (identity === '' ? null : guideJourney({ combo, levels, manualStart: manual, now: Date.now() })),
    [identity, combo, levels, manual]
  )
  return {
    identity,
    timeMode: prefs.timeMode,
    setTimeMode: (timeMode) => {
      set({ timeMode })
    },
    enabled: prefs.journey,
    setEnabled: (journey) => {
      set({ journey })
    },
    run,
    start: () => {
      if (identity === '') return
      set({ journey: true, runStarts: { ...prefs.runStarts, [identity]: Date.now() } })
    }
  }
}
