// spells/useSpellSetSuggestInputs.ts - WHAT THE SUGGESTED SPELL SET IS BUILT FROM, IN ONE PLACE (fork #13).
//
// Three places ask `suggestSpellSet` for a set: the Spell sets tab (SuggestedSpellSet.tsx), the Saved
// Set Workbench's palette (SpellSetPalette.tsx; Fill from Suggested set until 2026-12-01) and the
// Spell set overlay's feed
// (useSpellSetOverlayFeed.ts). Each used to gather the inputs itself, and they drifted: Fill read no
// saved-set files, so its "not seen in your spellbook" marks differed; only the tab solved Buffs
// with the group; the overlay capped a typed level and the others did not. Both hooks here are the
// one way in, so the three always suggest the same set for the same classes and kind.
//
// READ ONLY: nothing is written to the game.

import { useMemo } from 'react'
import { primaryName } from '@shared/characterAliases'
import type { CharacterSnap } from '@shared/characterTypes'
import type { ClassAbbr } from '@shared/classCombo'
import { levelCapNow } from '@shared/eraScope'
import type { LevelUnlockData } from '@shared/levelUnlocks'
import type { SpellSetFiles } from '@shared/spellSetsFile'
import { moteDownInputs } from '@shared/spellMoteDown'
import { knownSpells, suggestStackNames, type KnownSpells, type SuggestQuery } from '@shared/spellSetSuggest'
import type { ObservedSpellRanksSnap } from '@shared/spellRanks'
import { OWNED_LOG_MODULE, scribedSince, type OwnedLogSnap } from '@shared/ownedLog'
import { useAliasAware } from '../../lib/activeAliases'
import { useModule } from '../../lib/useModule'
import { useObservedSpellRanks } from '../../lib/useObservedSpellRanks'
import { useLevelUnlocks } from '../leveling/useLevelUnlocks'
import { useSpellSets } from '../leveling/useSpellSets'
import { useLinesPicks } from './spellLinesPicks'
import { spellSetLevel } from './spellSetLevel'
import { useSpellSetFileList } from './spellSetFilesStore'
import { useLoadoutParty } from './spellSetParty'
import { useLoadoutViews } from './useLoadoutViews'
import { useSeenConflicts } from './useSeenConflicts'

export interface SpellSetLevel {
  /** the level suggested for (spellSetLevel.ts) */
  level: number
  /** the log's level within the cap: what "use my level" goes back to */
  mine: number
  cap: number
}

/** The tab's level: the typed one (spellLinesPicks.ts), else the log's, else the cap; never above the cap. */
export function useSpellSetLevel(): SpellSetLevel {
  const { typed } = useLinesPicks()
  const logLevel = useModule<CharacterSnap>('character')?.level?.level
  const cap = levelCapNow()
  return useMemo(
    () => ({ level: spellSetLevel(typed, logLevel, cap), mine: spellSetLevel(null, logLevel, cap), cap }),
    [typed, logLevel, cap]
  )
}

export interface KnownSpellsRead {
  /** what the log and your own saved sets show you have (`knownSpells`); null when nothing does */
  known: KnownSpells | null
  /** the game folder's saved sets */
  files: SpellSetFiles | null
  /** the character's name */
  me: string | undefined
}

/**
 * The spells you are known to have: the log's memorized gems and sets, the ranks it saw (`ranks`), the
 * spells it saw scribed, and your own saved sets in the game folder. Also Best in slot's buff column's
 * evidence (gear/useOutsideStats.ts), so both read the same.
 */
export function useKnownSpells(ranks: ObservedSpellRanksSnap | null): KnownSpellsRead {
  // The game folder's saved sets (read only, one read for the window): they mark which gems you
  // are known to have, and the Suggested pane compares and saves against them.
  const files = useSpellSetFileList()
  const character = useModule<CharacterSnap>('character')?.character
  const me = character?.name
  const logSets = useSpellSets()
  // What the log and your own saved sets show you have: a gem with no such evidence is flagged.
  const owned = useModule<OwnedLogSnap>(OWNED_LOG_MODULE)
  const scribed = useMemo(() => scribedSince(owned), [owned])
  // The game keeps an alias's saved sets under the ORIGINAL name (as useWorkbenchFile reads them): the primary's, on this server.
  const who = useAliasAware(character)
  const fileMe = who === null ? undefined : primaryName(who)
  const server = who?.server
  const known = useMemo(() => knownSpells({ log: logSets, ranks, files, me: fileMe, server, scribed }), [logSets, ranks, files, fileMe, server, scribed])
  return useMemo(() => ({ known, files, me }), [known, files, me])
}

export interface SpellSetSuggestInputs extends SpellSetLevel {
  data: LevelUnlockData
  /** `suggestSpellSet`'s query less the kind (and the tab's own Simulate upgrade, which moves no pick) */
  query: Omit<SuggestQuery, 'kind' | 'simulate' | 'gems'>
  /** the game folder's saved sets, for the tab's Compare a saved set */
  files: SpellSetFiles | null
  me: string | undefined
}

/**
 * Everything a suggested set is built from, for these classes: the data, the level and cap, the
 * ranks the log saw, the spells you are known to have (the log and your saved sets), the client's
 * stacking rows, the stacking pairs your logs saw, the Undead box and the group. `stacking` false
 * skips asking the spell file for stacking rows, for a caller that wants no Buffs or Pet set now;
 * the rows only change those two kinds. `moteDown` (the Suggested pane's "Mote up higher spells" box)
 * asks the spell file about the higher spells an upgrade makes usable now too (spellMoteDown.ts).
 */
export function useSpellSetSuggestInputs(classes: readonly ClassAbbr[], stacking = true, moteDown = false): SpellSetSuggestInputs {
  const data = useLevelUnlocks()
  const at = useSpellSetLevel()
  const { level, cap } = at
  const { undead } = useLinesPicks()
  const party = useLoadoutParty()
  const ranks = useObservedSpellRanks()
  const { known, files, me } = useKnownSpells(ranks)
  const names = useMemo(() => {
    if (!stacking) return []
    const spells = moteDown ? moteDownInputs({ data, ranks, classes, level }).data.spells : data.spells
    return suggestStackNames(spells, classes, level, party)
  }, [stacking, moteDown, data, ranks, classes, level, party])
  const views = useLoadoutViews(names)
  const seen = useSeenConflicts(data.spells)
  const query = useMemo(() => ({ views, cap, known, ranks, undead, seen, party }), [views, cap, known, ranks, undead, seen, party])
  return useMemo(() => ({ ...at, data, query, files, me }), [at, data, query, files, me])
}
