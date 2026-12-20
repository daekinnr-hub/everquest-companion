// factions/useFactionKills.ts — everything the Kills way to raise needs, as one hook for the controller: the
// mob catalog (loaded when the tab opens, the Quests fold's way), every faction's raising kills indexed once
// per catalog and era (`raiseKillIndex`), the page -> race map the families are keyed by, the remembered
// "Around my level" switch, the remembered All | Quests | Kills choice,
// and the kill count each closed row shows beside its quest count.
//
// The derivation is shared (shared/factionKills.ts); this file only wires it to the stores.

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import type { MobEntry, ProgressionSnap } from '@shared/types'
import { aroundOnOf, AROUND_LEVEL_KEY, factionKillCount, type CareOf, type KillFilters } from '@shared/factionKills'
import { DEFAULT_RAISE_VIEW, RAISE_VIEW_KEY, sanitizeRaiseView, type RaiseView } from '@shared/factionRaiseWays'
import { metVersion } from '@shared/metInLog'
import { raiseKillIndex, type RaiseKill } from '@shared/quests/questFactionRaise'
import { factionSquash } from '@shared/quests/questMarks'
import { aroundLevel } from '@shared/worldMap/filters'
import racesJson from '../../data/eqlegends/mobRaces.json'
import { useRawPref } from '../combat/useCombatPrefs'
import { EMPTY_PROGRESSION } from '../leveling/progressionDelta'
import { useStatedLevel } from '../leveling/useStatedLevel'
import { useModule } from '../../lib/useModule'
import { loadMobCatalog, loadedMobCatalog, mobCatalogLoaded, subscribeMobCatalog } from '../mobs/mobCatalog'
import type { FactionRowVm } from './useFactionRows'
import type { WayItemBuy, WayRank } from '@shared/factionWays'
import type { FactionWikiPick } from '@shared/factionWikiPicks'
import wikiPicksJson from '../../data/eqlegends/factionWikiPicks.json'
import { useTurnInBuy } from './useTurnInBuy'
import { logKillsShown, wikiMobKeys, type LogKill } from '@shared/factionLogWays'
import { useLogRaiseIndex } from './useLogRaiseIndex'

/** The faction pages' best-way sentences (scripts/gen-faction-wiki-picks.mts, from the page cache). */
const WIKI_PICKS: readonly FactionWikiPick[] = wikiPicksJson.picks

/** What ranks the Ways list beyond repeats (shared/factionWays.ts `byBestWay`): the wiki's pick, buyable, loss. */
export function wayRankOf(raise: Pick<RaiseContext, 'buyOf' | 'care'>): WayRank {
  return { buyOf: raise.buyOf, care: raise.care, picks: WIKI_PICKS }
}

/** What an opened row's Kills section reads: one object for every row, so the memoized rows share it. */
export interface RaiseContext {
  /** every faction's raising kills by `factionSquash`; null while the mob catalog loads */
  index: ReadonlyMap<string, RaiseKill[]> | null
  care: CareOf
  /** can a turn-in item be bought, and from whom (useTurnInBuy.ts): the Ways ranking's buyable group */
  buyOf: (item: string) => WayItemBuy | null
  raceOf: ReadonlyMap<string, string>
  filters: KillFilters
  /** the level the log last stated; null when none has (the level switch is then greyed) */
  level: number | null
  aroundOn: boolean
  onAround: (on: boolean) => void
  /** the All | Quests | Kills choice, one for the tab */
  view: RaiseView
  onView: (v: RaiseView) => void
  /** every faction's raising kills in the player's own log, by `factionSquash` (shared/factionLogWays.ts) */
  log: ReadonlyMap<string, LogKill[]>
}

let RACE_OF: Map<string, string> | null = null

/** Page title -> the page's `|race`, built once from the committed race index. */
function raceOfPage(): ReadonlyMap<string, string> {
  if (RACE_OF !== null) return RACE_OF
  RACE_OF = new Map()
  const races: Record<string, string[]> = racesJson.races
  for (const [race, pages] of Object.entries(races)) for (const page of pages) RACE_OF.set(page, race)
  return RACE_OF
}

let INDEX: { mobs: readonly MobEntry[]; at: number; index: Map<string, RaiseKill[]> } | null = null

/** The index over the loaded catalog, kept until the catalog or the eras in play move (`metVersion`). */
function killIndexOf(mobs: readonly MobEntry[]): Map<string, RaiseKill[]> {
  const at = metVersion()
  if (INDEX?.mobs !== mobs || INDEX.at !== at) INDEX = { mobs, at, index: raiseKillIndex(mobs) }
  return INDEX.index
}

const NO_KILLS: readonly RaiseKill[] = []

/** A faction's raising kills from the index (one empty list when none, or before the catalog is in). */
export function killsOf(index: RaiseContext['index'], faction: string): readonly RaiseKill[] {
  return index?.get(factionSquash(faction)) ?? NO_KILLS
}

const NO_LOG: readonly LogKill[] = []

/** A faction's raising kills in the player's log (none when the log saw none). */
export function logKillsOf(log: RaiseContext['log'], faction: string): readonly LogKill[] {
  return log.get(factionSquash(faction)) ?? NO_LOG
}

const NO_COUNTS: ReadonlyMap<number, number> = new Map()

/** A faction's Kills count: the wiki's kills the filters keep, and the log's own kills they keep. */
export function killCountOf(ctx: Pick<RaiseContext, 'index' | 'log' | 'care' | 'filters'>, faction: string): number {
  const wiki = killsOf(ctx.index, faction)
  return factionKillCount(wiki, ctx.care, ctx.filters) + logKillsShown(logKillsOf(ctx.log, faction), wikiMobKeys(wiki), ctx.care, ctx.filters.clean).length
}

/** The Kills way's state and every row's kill count (null while the catalog loads). */
export function useFactionKills(
  all: readonly FactionRowVm[] | null,
  care: CareOf,
  clean: boolean
): { ctx: RaiseContext; counts: ReadonlyMap<number, number> | null } {
  const ready = useSyncExternalStore(subscribeMobCatalog, mobCatalogLoaded)
  useEffect(() => {
    void loadMobCatalog()
  }, [])
  const mobs = ready ? loadedMobCatalog() : null
  const index = useMemo(() => (mobs === null ? null : killIndexOf(mobs)), [mobs])
  const level = useStatedLevel(useModule<ProgressionSnap>('progression') ?? EMPTY_PROGRESSION).level
  // remembered across visits like the switch (coordinator, 2026-12-04); off until first turned on
  const [rawAround, setRawAround] = useRawPref(AROUND_LEVEL_KEY)
  const aroundOn = aroundOnOf(rawAround)
  const onAround = useCallback((on: boolean) => setRawAround(on ? 'on' : null), [setRawAround])
  const [rawView, setRawView] = useRawPref(RAISE_VIEW_KEY)
  const view = sanitizeRaiseView(rawView ?? DEFAULT_RAISE_VIEW)
  const onView = useCallback((v: RaiseView) => setRawView(v), [setRawView])
  const filters = useMemo<KillFilters>(
    () => ({ clean, around: aroundOn && level !== null ? aroundLevel(level) : null }),
    [clean, aroundOn, level]
  )
  const log = useLogRaiseIndex()
  const counts = useMemo(() => {
    if (index === null) return null
    if (all === null) return NO_COUNTS
    // the wiki's kills the filters keep, plus the log's own the same filters keep: the Kills table's rows (factionLogWays.ts)
    return new Map(all.map((r) => [r.id, killCountOf({ index, log, care, filters }, r.name)]))
  }, [index, all, care, filters, log])
  const buyOf = useTurnInBuy()
  const ctx = useMemo<RaiseContext>(
    () => ({ index, care, buyOf, raceOf: raceOfPage(), filters, level, aroundOn, onAround, view, onView, log }),
    [index, care, buyOf, filters, level, aroundOn, onAround, view, onView, log]
  )
  return { ctx, counts }
}
