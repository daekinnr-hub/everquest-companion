// factions/useFactionBestWays.ts — every faction's Ways list (shared/factionWays.ts), worked out once per dump, filter
// and mob catalog, for the remake's work-first pieces (owner, 2026-12-07): the collapsed row's "Best:" line, the race
// cards' best way per faction, and the Quick wins strip (factionBestWays.ts). The inputs are the opened row's own
// (FactionWaysList.tsx `waysOf`): the quests after the quest filters and the kills after the kill filters, so the
// line on a closed row and the Best ways tab of the opened row name the same way. The player's own log adds the kills
// it saw raise a faction (shared/factionLogWays.ts, owner 2026-12-17), and `useWayTotals` counts every way before the
// filters, so a row can tell "no known way to raise this" from "the filters hide N" (AGENTS.md "NOTHING IS HIDDEN").

import { useMemo } from 'react'
import { factionKillRows } from '@shared/factionKills'
import { factionWaysWithLog, waysBeforeFilters, wikiMobKeys } from '@shared/factionLogWays'
import type { FactionWay, WayQuestIn } from '@shared/factionWays'
import { factionNameKey } from '@shared/outputs/factions'
import type { RowDerived } from './factionDerive'
import { quickWins, type QuickWin } from './factionBestWays'
import { factionWorkIndex } from './factionQuests'
import { killsOf, logKillsOf, wayRankOf, type RaiseContext } from './useFactionKills'
import type { FactionRowVm } from './useFactionRows'

/** What one faction's ways are worked out from (a `RaiseContext`'s inputs, not its switches). */
export type WaysContext = Pick<RaiseContext, 'index' | 'care' | 'buyOf' | 'filters' | 'log'>

/** Every mob the wiki says raises the faction, before the filters, by `gapMobKey`. */
export function wikiMobsOf(raise: Pick<RaiseContext, 'index'>, faction: string): Set<string> {
  return wikiMobKeys(killsOf(raise.index, faction))
}

/** One faction's ways, the wiki's and the log's, after the filters: `quests` are its quests after the quest filters. */
export function waysFor(raise: WaysContext, faction: string, toMax: number, quests: readonly WayQuestIn[]): FactionWay[] {
  const kills = factionKillRows(killsOf(raise.index, faction), raise.care, raise.filters)
  return factionWaysWithLog({
    faction,
    toMax,
    quests,
    kills,
    rank: wayRankOf(raise),
    log: logKillsOf(raise.log, faction),
    wikiMobs: wikiMobsOf(raise, faction),
    clean: raise.filters.clean
  })
}

/** How many ways the faction has before any filter (quests, the wiki's mobs, the log's own); 0: none is known. */
export function waysTotalFor(raise: Pick<RaiseContext, 'index' | 'log'>, faction: string): number {
  const quests = factionWorkIndex().get(factionNameKey(faction))?.raise.length ?? 0
  return waysBeforeFilters({ quests, wikiMobs: wikiMobsOf(raise, faction), log: logKillsOf(raise.log, faction) })
}

/** Each row's ways by row id, fewest repeats first; empty for a row at max. */
export function useWaysById(
  all: readonly FactionRowVm[] | null,
  base: ReadonlyMap<number, RowDerived>,
  raise: RaiseContext
): ReadonlyMap<number, FactionWay[]> {
  const { index, care, buyOf, filters, log } = raise
  return useMemo(() => {
    const ctx: WaysContext = { index, care, buyOf, filters, log }
    const out = new Map<number, FactionWay[]>()
    for (const row of all ?? []) {
      if (row.toMax <= 0) continue
      out.set(row.id, waysFor(ctx, row.name, row.toMax, base.get(row.id)?.work?.raise ?? []))
    }
    return out
  }, [all, base, index, care, buyOf, filters, log])
}

/** Each row's ways before any filter (`waysTotalFor`), by row id; a row at max has none listed. */
export function useWayTotals(all: readonly FactionRowVm[] | null, raise: RaiseContext): ReadonlyMap<number, number> {
  const { index, log } = raise
  return useMemo(() => {
    const out = new Map<number, number>()
    for (const row of all ?? []) if (row.toMax > 0) out.set(row.id, waysTotalFor({ index, log }, row.name))
    return out
  }, [all, index, log])
}

/** How many Quick wins the strip shows. */
export const QUICK_WINS_MAX = 4

/** The Quick wins strip's factions (factionBestWays.ts `quickWins`), Ignored factions left out. */
export function useQuickWins(
  all: readonly FactionRowVm[] | null,
  waysById: ReadonlyMap<number, FactionWay[]>,
  ignored: ReadonlySet<string> | undefined
): QuickWin[] {
  return useMemo(
    () => quickWins(all ?? [], (r) => waysById.get(r.id) ?? [], { max: QUICK_WINS_MAX, ...(ignored === undefined ? {} : { ignored }) }),
    [all, waysById, ignored]
  )
}
