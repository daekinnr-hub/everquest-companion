// maps/useMoveSpeeds.ts — the player's own measured speeds for the Maps tab's zone size (shared/zoneSize.ts): the
// engine's fastest /loc pair per band (character snapshot `moveSpeeds`), kept per character in localStorage so the
// best one survives the live log rolling over. The card shows the fastest as "You, measured" beside the fixed tiers.
// Kept under the alias group's primary (an alias is the same character), written only once main named the group.

import { useEffect, useMemo } from 'react'
import type { CharacterSnap } from '@shared/types'
import { activeGroupKnown, primaryName } from '@shared/characterAliases'
import { keptSpeedsKey, mergeSpeeds, readKeptSpeeds, type KeptSpeeds } from '@shared/zoneSize'
import { useActiveCharacter, useAliasAware } from '../../lib/activeAliases'
import { useModule } from '../../lib/useModule'
import { useRawPref } from '../combat/useCombatPrefs'

export function useMoveSpeeds(): { speeds: KeptSpeeds } {
  const snap = useModule<CharacterSnap>('character')
  const c = useAliasAware(snap?.character ?? null)
  const active = useActiveCharacter()
  const character = c === null ? null : primaryName(c)
  // Before main's group arrives an alias's key would be its own name: the faster band waits for it.
  const known = c !== null && activeGroupKnown(c, active)
  const [raw, setRaw] = useRawPref(keptSpeedsKey(character ?? ''))
  const kept = useMemo(() => readKeptSpeeds(character === null ? null : raw), [character, raw])
  const speeds = useMemo(() => mergeSpeeds(kept, snap?.moveSpeeds), [kept, snap?.moveSpeeds])
  // a faster band from the engine is kept for next time (mergeSpeeds returns `kept` itself when nothing moved)
  useEffect(() => {
    if (known && speeds !== kept) setRaw(JSON.stringify(speeds))
  }, [known, speeds, kept, setRaw])
  return { speeds }
}
