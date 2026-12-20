// pets/keptPetGear.ts: the newest `/pet inventory check`, kept per character. Its own small file
// because the Exports menu reads it in the title bar: through usePets.ts that one hook put the Pet
// Den's item and mob data (mobs.json, about 3.5 MB) into the file the app loads at startup.

import { useEffect, useMemo } from 'react'
import type { CharacterSnap } from '@shared/types'
import type { PetGearRead } from '@shared/characterTypes'
import { activeGroupKnown, aliasKeys } from '@shared/characterAliases'
import { newerPetGear, petGearKey, sanitizePetGear } from '@shared/pets/petSetup'
import { useActiveCharacter, useAliasAware } from '../../lib/activeAliases'
import { useRawPref } from '../combat/useCombatPrefs'

/** A stored value as JSON, or null when there is none or it does not parse. */
export function parseStored(raw: string | null): unknown {
  if (raw === null) return null
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return null
  }
}

const NO_GEAR_KEY = 'eq.pets.gear.none'

/**
 * The newest check: the stored one or the log's, and the log's is written down when newer. Also the Exports menu's
 * `/pet inventory check` age (components/ExportsMenu.tsx). Kept per character under the alias group's primary
 * (`petGearKey`); a check an alias kept under its own name still reads. The log's check is written only once main
 * named the group, so a first render never files it under the alias's own name.
 */
export function useKeptPetGear(who: CharacterSnap | null): PetGearRead | null {
  const c = useAliasAware(who?.character ?? null)
  const keys = c === null ? null : aliasKeys(c, (n) => petGearKey(c.server, n))
  const [raw, setRaw] = useRawPref(keys?.key ?? NO_GEAR_KEY)
  const [aliasRaw] = useRawPref(keys?.fallback ?? NO_GEAR_KEY)
  const stored = useMemo(() => sanitizePetGear(parseStored(raw ?? aliasRaw)), [raw, aliasRaw])
  const active = useActiveCharacter()
  const known = c !== null && activeGroupKnown(c, active)
  const live = who?.petGear
  const gear = newerPetGear(stored, live)
  useEffect(() => {
    if (known && live && (stored === null || live.ts > stored.ts)) setRaw(JSON.stringify(live))
  }, [known, live, stored, setRaw])
  return gear
}
