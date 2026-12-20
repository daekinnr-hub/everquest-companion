// gear/useOutsideStats.ts — THE ATTRIBUTE POINTS THE BEST IN SLOT SHEET'S GEAR ADDS TO (owner,
// 2026-12-12: *"take into account the recommended buffs for my trio into the stats"*): the race's and
// classes' starting stats, Innate Eminence, and the buffs the Spell sets tab suggests. The sums and
// their sources are `shared/planner/statOutside.ts`; this hook only gathers what they read.
//
// THE BUFFS ARE THE SPELL SETS TAB'S OWN SUGGESTION (`suggestSpellSet`, Buffs plus Permanent: what is
// kept up, never a short fight buff), for the BOARD's classes and Level box, at the ranks the log saw.
// Solo: a group-mate's buffs are not the trio's. Nothing is asked of the spell file while the box is off.
//
// ONLY WHAT YOU CAN CAST NOW (owner, 2026-12-14: *"use the buffs recommended, as long as i can use them"*):
// the suggestion is solved over the spells the spellbook export (with the log's scribes since) or the log
// shows you have, usable at your stated level at the rank you hold (`shared/spellSetUsable.ts`). The rest
// are named in the column's hover with why.

import { useMemo } from 'react'
import { aaRankOf } from '@shared/aaRanks'
import type { ClassAbbr } from '@shared/classCombo'
import { levelCapNow } from '@shared/eraScope'
import { EMINENCE_AA, outsideStats, type OutsideStats } from '@shared/planner/statOutside'
import { reincarnationsOldestFirst } from '@shared/reincarnationClimbs'
import { currentLoadout } from '@shared/reincarnationPenalty'
import { classDisplayName } from '@shared/spellLevels'
import { suggestStackNames } from '@shared/spellSetSuggest'
import type { ObservedSpellRanksSnap } from '@shared/spellRanks'
import { NO_TRIO_BUFFS, usableTrioBuffs, type TrioBuffs, type UsableEvidence } from '@shared/spellSetUsable'
import type { LevelingSnap, ProgressionSnap } from '@shared/types'
import { useModule } from '../../lib/useModule'
import { useObservedSpellRanks } from '../../lib/useObservedSpellRanks'
import { useSpellbookDump } from '../../lib/useSpellbookDump'
import { useAaRanks } from '../aa/useAaRanks'
import { EMPTY_PROGRESSION } from '../leveling/progressionDelta'
import { useLevelUnlocks } from '../leveling/useLevelUnlocks'
import { useStatedLevel } from '../leveling/useStatedLevel'
import { useLoadoutViews } from '../spells/useLoadoutViews'
import { useSeenConflicts } from '../spells/useSeenConflicts'
import { useKnownSpells } from '../spells/useSpellSetSuggestInputs'

const NO_NAMES: string[] = []

/** What the app knows of your spells, for `usableTrioBuffs`: the spellbook export, the log's evidence, your stated level. */
function useUsableEvidence(on: boolean): { ranks: ObservedSpellRanksSnap | null; ev: UsableEvidence | null } {
  const ranks = useObservedSpellRanks()
  const { known } = useKnownSpells(ranks)
  // Asked only while the box is on; undefined until the answer, null with no export.
  const { book } = useSpellbookDump(on)
  const prog = useModule<ProgressionSnap>('progression') ?? EMPTY_PROGRESSION
  const stated = useStatedLevel(prog).level
  return useMemo(() => ({ ranks, ev: book === undefined ? null : { book: book?.names ?? null, known, level: stated } }), [ranks, book, known, stated])
}

/** The suggested Buffs and Permanent sets of the spells you can cast now, for these classes at this level; none while `on` is false. */
function useTrioBuffs(classes: readonly ClassAbbr[], level: number, on: boolean): TrioBuffs {
  const data = useLevelUnlocks()
  const { ranks, ev } = useUsableEvidence(on)
  const seen = useSeenConflicts(data.spells)
  const names = useMemo(() => (on ? suggestStackNames(data.spells, classes, level) : NO_NAMES), [on, data, classes, level])
  const views = useLoadoutViews(names)
  return useMemo(() => {
    // Until the spellbook read answers, nothing is counted rather than a guess that moves a moment later.
    if (!on || classes.length === 0 || ev === null) return NO_TRIO_BUFFS
    return usableTrioBuffs(data, { classes, level }, { views, cap: levelCapNow(), ranks, seen }, ev)
  }, [on, data, classes, level, views, ranks, seen, ev])
}

/** The race the log's latest reincarnation into these classes named; null when none did. */
function useRaceOf(classes: readonly ClassAbbr[]): string | null {
  const snap = useModule<LevelingSnap>('leveling')
  const levels = snap?.levels
  const spends = snap?.aaSpends
  return useMemo(() => {
    if (levels === undefined || spends === undefined || classes.length === 0) return null
    return currentLoadout(reincarnationsOldestFirst(levels, spends), classes.map(classDisplayName))?.race ?? null
  }, [levels, spends, classes])
}

/** Everything that is not gear, for the board's classes and level. `buffs` false leaves the buffs out. */
export function useOutsideStats(classes: readonly ClassAbbr[], level: number, buffs: boolean): OutsideStats {
  const { ranked } = useAaRanks()
  const eminence = aaRankOf(ranked, EMINENCE_AA)
  const race = useRaceOf(classes)
  const trio = useTrioBuffs(classes, level, buffs)
  return useMemo(() => outsideStats({ race, classes, eminence }, trio.totals, trio), [race, classes, eminence, trio])
}
