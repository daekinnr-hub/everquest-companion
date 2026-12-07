// leveling/guide/useGuideJourney.ts — "Current trio & journey" (PR #25, alathon): the current
// trio's run, found from its recorded level-ups or started by hand. Its switches live in the
// Guide's own settings (`GuidePrefs.journey`, `timeMode`, `runStarts`: sanitized, one key), and a
// hand start is kept per character, server and exact trio (`journeyKey`), never as a global date.

import { useMemo } from 'react'
import type { CharacterSnap, LevelingSnap } from '@shared/types'
import { currentTrioKey, guideJourney, journeyKey, type GuideJourney } from '@shared/guideJourney'
import type { GuidePrefs, JourneyTime } from '@shared/levelingGuide'
import { useModule } from '../../../lib/useModule'
import { useComboSnap } from '../../profiles/ClassComboData'
import { EMPTY_LEVELING } from '../levelingModule'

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
  const character = useModule<CharacterSnap>('character')?.character
  const combo = useComboSnap()
  const levels = (useModule<LevelingSnap>('leveling') ?? EMPTY_LEVELING).levels
  const trio = currentTrioKey(combo)
  const identity = character && trio !== null ? journeyKey(character.name, character.server, trio) : ''
  const manual = identity === '' ? null : (prefs.runStarts[identity] ?? null)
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
