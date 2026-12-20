// quests/questItemLogCharacter.ts - the character the Event log's app-written lines belong to (`name|server`): the quest item
// warning's and the spell offers' (features/spells/SpellOfferWatcher.tsx). Mounted once, always, by the spell offer watch, so
// a character switch empties the list whichever of the two is on.

import { useEffect } from 'react'
import type { CharacterSnap } from '@shared/types'
import { primaryName } from '@shared/characterAliases'
import { useAliasAware } from '../../lib/activeAliases'
import { useModule } from '../../lib/useModule'
import { resetQuestItemLogFor } from './questItemLogStore'

let who: string | undefined

/** Read when a line is written. */
export const logCharacterNow = (): string | undefined => who

/** Keep it on the log's character, and empty the list when it changes. */
export function useLogCharacter(): void {
  // The alias group's primary: playing an alias of the same character is no character switch.
  const c = useAliasAware(useModule<CharacterSnap>('character')?.character)
  const key = c === null ? undefined : `${primaryName(c)}|${c.server}`
  useEffect(() => {
    who = key
    if (key !== undefined) resetQuestItemLogFor(key)
  }, [key])
}
