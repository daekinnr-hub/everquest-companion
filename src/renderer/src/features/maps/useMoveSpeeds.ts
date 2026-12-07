// maps/useMoveSpeeds.ts — the player's walk, run and mount speeds for the Maps tab's zone size (shared/zoneSize.ts).
//
// Owner, 2026-12-06, AC1: "Sure (mount speed, walk speed, run speed)". Run and mount come from the engine's fastest
// /loc pair in each band (character snapshot `moveSpeeds`), kept per character in localStorage so the best one
// survives the live log rolling over; walk is the zone's last /loc pair, kept when the player says it was walked
// (the log cannot tell walking from a stop-start run).

import { useCallback, useEffect, useMemo } from 'react'
import type { CharacterSnap } from '@shared/types'
import type { SpeedSample } from '@shared/characterTypes'
import { keptSpeedsKey, lastPairSpeed, mergeSpeeds, readKeptSpeeds, type KeptSpeeds } from '@shared/zoneSize'
import { useModule } from '../../lib/useModule'
import { useRawPref } from '../combat/useCombatPrefs'

export interface MoveSpeedsState {
  speeds: KeptSpeeds
  /** the zone's last two /loc lines as a pair, or null */
  lastPair: SpeedSample | null
  /** keep `lastPair` as the walking speed; nothing before the log names a character */
  markWalk: (() => void) | null
}

export function useMoveSpeeds(): MoveSpeedsState {
  const snap = useModule<CharacterSnap>('character')
  const character = snap?.character?.name ?? null
  const [raw, setRaw] = useRawPref(keptSpeedsKey(character ?? ''))
  const kept = useMemo(() => readKeptSpeeds(character === null ? null : raw), [character, raw])
  const speeds = useMemo(() => mergeSpeeds(kept, snap?.moveSpeeds), [kept, snap?.moveSpeeds])
  // a faster band from the engine is kept for next time (mergeSpeeds returns `kept` itself when nothing moved)
  useEffect(() => {
    if (character !== null && speeds !== kept) setRaw(JSON.stringify(speeds))
  }, [character, speeds, kept, setRaw])
  const lastPair = useMemo(() => lastPairSpeed(snap?.locs), [snap?.locs])
  const walk = useCallback(() => {
    if (lastPair !== null) setRaw(JSON.stringify({ ...speeds, walk: lastPair }))
  }, [lastPair, speeds, setRaw])
  return { speeds, lastPair, markWalk: character !== null && lastPair !== null ? walk : null }
}
