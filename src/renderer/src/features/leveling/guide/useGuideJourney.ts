import { useMemo } from 'react'
import type { CharacterSnap, LevelingSnap } from '@shared/types'
import { guideJourney, type GuideJourney } from '@shared/guideJourney'
import { useModule } from '../../../lib/useModule'
import { useComboSnap } from '../../profiles/ClassComboData'
import { useRawPref } from '../../combat/useCombatPrefs'
import { EMPTY_LEVELING } from '../levelingModule'

export interface GuideJourneyState {
  identity: string
  timeMode: 'active' | 'real'
  setTimeMode: (mode: 'active' | 'real') => void
  enabled: boolean
  setEnabled: (enabled: boolean) => void
  run: GuideJourney | null
  start: () => void
}

/** A manual start belongs to one character/server and exact trio, never a global start date. */
export function useGuideJourney(): GuideJourneyState {
  const character = useModule<CharacterSnap>('character')?.character
  const combo = useComboSnap()
  const levels = (useModule<LevelingSnap>('leveling') ?? EMPTY_LEVELING).levels
  const who = character ? `${character.name}_${character.server}`.toLowerCase() : ''
  const detected = useMemo(() => guideJourney({ combo, levels, manualStart: null, now: Date.now() }), [combo, levels])
  const identity = who === '' || detected === null ? '' : `${who}:${detected.trioKey}`
  const [manual, setManual] = useRawPref(`eq.leveling.guide.run.${identity}`)
  const [timeMode, setTimeMode] = useRawPref(`eq.leveling.guide.timeMode.${who}`)
  const [filter, setFilter] = useRawPref(`eq.leveling.guide.journey.${who}`)
  const run = useMemo(() => identity === '' ? null : guideJourney({
    combo, levels, manualStart: manual === null ? null : Number(manual), now: Date.now()
  }), [identity, combo, levels, manual])
  return {
    identity,
    timeMode: timeMode === 'real' ? 'real' : 'active',
    setTimeMode,
    enabled: filter === '1',
    setEnabled: (enabled) => { if (who !== '') setFilter(enabled ? '1' : '0') },
    run,
    start: () => {
      if (identity === '') return
      setManual(String(Date.now()))
      setFilter('1')
    }
  }
}
