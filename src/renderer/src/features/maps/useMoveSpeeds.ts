// maps/useMoveSpeeds.ts — the player's own measured speeds for the Maps tab's zone size (shared/zoneSize.ts): the
// engine's fastest /loc pair per band (character snapshot `moveSpeeds`), kept per character in localStorage so the
// best one survives the live log rolling over. The card shows the fastest as "You, measured" beside the fixed tiers.

import { useEffect, useMemo } from 'react'
import type { CharacterSnap } from '@shared/types'
import { keptSpeedsKey, mergeSpeeds, readKeptSpeeds, type KeptSpeeds } from '@shared/zoneSize'
import { useModule } from '../../lib/useModule'
import { useRawPref } from '../combat/useCombatPrefs'

export function useMoveSpeeds(): { speeds: KeptSpeeds } {
  const snap = useModule<CharacterSnap>('character')
  const character = snap?.character?.name ?? null
  const [raw, setRaw] = useRawPref(keptSpeedsKey(character ?? ''))
  const kept = useMemo(() => readKeptSpeeds(character === null ? null : raw), [character, raw])
  const speeds = useMemo(() => mergeSpeeds(kept, snap?.moveSpeeds), [kept, snap?.moveSpeeds])
  // a faster band from the engine is kept for next time (mergeSpeeds returns `kept` itself when nothing moved)
  useEffect(() => {
    if (character !== null && speeds !== kept) setRaw(JSON.stringify(speeds))
  }, [character, speeds, kept, setRaw])
  return { speeds }
}
