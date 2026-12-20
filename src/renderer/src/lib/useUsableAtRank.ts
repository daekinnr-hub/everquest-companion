// lib/useUsableAtRank.ts — the spell vendor listings' mark for a scroll above the character's level that upgrade
// ranks make usable: "usable at 55 at +10" (owner, 2026-12-08, Q49: "on our tool sure, on the wiki? no"). The
// words and the rule are shared/spellRankReach.ts `usableAtRankWords`; this reads the character's level. Shared
// by the Gaps tab's spell vendor list and the spell page's Where to get it. Never put into wiki text.

import type { CharacterSnap } from '@shared/characterTypes'
import { usableAtRankWords } from '@shared/spellRankReach'
import { useModule } from './useModule'

/** `usable at <level> at +<rank>` for a scroll stated at `statedLevel`, or null when there is no mark. */
export function useUsableAtRank(statedLevel: number | null | undefined): string | null {
  const charLevel = useModule<CharacterSnap>('character')?.level?.level ?? null
  return usableAtRankWords(statedLevel, charLevel)
}
