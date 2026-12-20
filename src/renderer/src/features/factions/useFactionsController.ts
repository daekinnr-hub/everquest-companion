// factions/useFactionsController.ts — ALL of the Factions tab's state and derivation, as one
// hook: the row filters and their reveal, the work filters, the sort, the multi-expand set, the
// zone deep link, and every join (gear worthiness, wishlist keys, per-row derived work). Split
// out of FactionsView.tsx at the measured ceilings (the view is a render shell now) — and split
// as a CONTROLLER rather than five hooks because these pieces move together: a filter change
// re-derives the rows, a derive feeds the counts, the counts feed the bar.

import { useCallback, useDeferredValue, useEffect, useMemo } from 'react'
import type { ClassAbbr } from '@shared/classCombo'
import type { ZoneShort } from '@shared/maps'
import type { PlannerTarget } from '@shared/factionPlanner'
import type { TradeskillItemDoor } from '@shared/tradeskillItemDoor'
import type { MapFocus } from '../maps/mapFocus'
import type { NavBack } from '../../appRouting'
import { kept, type Kept } from '../../lib/kept'
import { useGearIndex } from '../gear/gearData'
// THE LOUD WISHLIST JOIN: a faction whose quests reward something you have DECIDED you want is
// the most valuable row on the table, and it says so before anyone expands anything.
import { useWishlist } from '../wishlist/useWishlist'
// The controller returns exactly the prop bundles these components take, so their types are the one source of the shapes.
import type { FilterBarProps, WorkFilterProps } from './FactionControls'
import type { WorkLinks } from './FactionRow'
import {
  DEFAULT_SORT,
  deriveRows,
  gearMaps,
  narrowDerived,
  visibleRows,
  type DeriveJoins,
  type GearMaps,
  type RowDerived,
  type RowFilters,
  type RowSort,
  type SortKey
} from './factionDerive'
import { careReader } from '@shared/factionKills'
import { filtersActive, onlyCleanActive, type SlotFilter, type WorkFilters } from './factionFilters'
import { raisedFactionKeys } from './factionQuests'
import { useDontCareFactions } from './useDontCareFactions'
import { useFactionData, type FactionRowVm } from './useFactionRows'
import { useFactionKills, type RaiseContext } from './useFactionKills'
import { useQuestIdDataWhen } from '../quests/questData'
import { useQuestFavorites } from '../quests/questProgressSeam'
import { rulesOf } from '@shared/unlocks/unlockGraph'
import { nextSort as nextColumnSort, namesUpNumbersDown, sanitizeColumnSort, TABLE_SORT_KEYS } from '@shared/tableSort'
import { useSortPref } from '../../lib/useTableSort'
// The search, the switches, the open rows: what Back puts back (owner, 2026-12-05: "when i pressed
// back to the factions, my query filter was gone and i couldn't remember which faction i was looking
// at"). Each rides the history entry a link leaves (lib/viewHistory.ts).
import { useFilterState, useHistoryState } from '../../lib/useViewHistory'

/** The gear index's two maps, kept across visits (performance review 2026-10-20, finding 7): a
 *  ~5 ms walk of 6,963 rows that ran on every visit and every wishlist edit, for an index that is
 *  one array per window (`useGearIndex`), so its identity is the whole key. */
const GEAR_MAPS: Kept<GearMaps> = { last: null }

/** The set with one member toggled — a fresh Set, because React compares by identity. */
function toggledSet(s: ReadonlySet<number>, id: number): ReadonlySet<number> {
  const next = new Set(s)
  if (!next.delete(id)) next.add(id)
  return next
}

/** The shared header rule: a repeat click flips the direction; a new column starts at its natural
 *  reading — names ascending, everything numeric biggest-first. */
const FACTION_NATURAL = namesUpNumbersDown<SortKey>(['name'])
function nextSort(s: RowSort, key: SortKey): RowSort {
  return nextColumnSort<SortKey>(s, key, FACTION_NATURAL)
}
function sanitizeFactionSort(raw: unknown): RowSort {
  return sanitizeColumnSort<SortKey>(raw, ['name', 'ignore', 'regard', 'standing', 'ladder'], DEFAULT_SORT)
}

/** The row-filter STATE — the search, the toggles, and the race-chip reveal. `query` is the box's
 *  own value; `rowFilters.query` is the DEFERRED one the rows read (owner ask, 2026-10-11: no
 *  lag) — the keystroke echoes in its own render and the table follows in one React may
 *  interrupt for the next key. Both bundles are memoized on their primitives so a render that
 *  changed nothing hands the derivation the same objects. */
function useRowFilterState(): {
  query: string
  rowFilters: RowFilters
  onQuery: (q: string) => void
  toggles: FilterBarProps['toggles']
  reveal: (name: string) => void
  recentMinutes: number
} {
  const [query, setQuery] = useFilterState('factions', 'query', '')
  const deferredQuery = useDeferredValue(query)
  const [hideUntouched, setHideUntouched] = useFilterState('factions', 'hideUntouched', true)
  const [hideMaxed, setHideMaxed] = useFilterState('factions', 'hideMaxed', true)
  const [unlocksOnly, setUnlocksOnly] = useFilterState('factions', 'unlocksOnly', false)
  const [unlocksPending, setUnlocksPending] = useFilterState('factions', 'unlocksPending', false)
  const [races, setRaces] = useFilterState<string[]>('factions', 'races', [])
  const [rewardsOnly, setRewardsOnly] = useFilterState('factions', 'rewardsOnly', false)
  const [recentOnly, setRecentOnly] = useFilterState('factions', 'recentOnly', false)
  const [recentMinutes, setRecentMinutes] = useFilterState('factions', 'recentMinutes', 30)
  // A race chip's click REVEALS its faction row: the search finds it, and both hide-toggles come
  // off — a race's missing faction is usually untouched, which is exactly what the default view
  // hides, and a reveal that landed on an empty table would read as a broken link.
  const reveal = useCallback((name: string) => {
    setQuery(name)
    setHideUntouched(false)
    setHideMaxed(false)
  }, [setQuery, setHideUntouched, setHideMaxed])
  const rowFilters = useMemo<RowFilters>(
    () => ({ query: deferredQuery, hideUntouched, hideMaxed, unlocksOnly, unlocksPending, races, rewardsOnly, recentOnly }),
    [deferredQuery, hideUntouched, hideMaxed, unlocksOnly, unlocksPending, races, rewardsOnly, recentOnly]
  )
  const toggles = useMemo(
    () => ({
      hideUntouched,
      onHideUntouched: setHideUntouched,
      hideMaxed,
      onHideMaxed: setHideMaxed,
      unlocksOnly,
      onUnlocksOnly: setUnlocksOnly,
      unlocksPending,
      onUnlocksPending: setUnlocksPending,
      races,
      onRaces: setRaces,
      rewardsOnly,
      onRewardsOnly: setRewardsOnly,
      recentOnly,
      onRecentOnly: setRecentOnly,
      recentMinutes,
      onRecentMinutes: setRecentMinutes
    }),
    // the setters are React's own (useHistoryState), listed for the lint
    [hideUntouched, hideMaxed, unlocksOnly, unlocksPending, races, rewardsOnly, recentOnly, recentMinutes, setHideUntouched, setHideMaxed, setUnlocksOnly, setUnlocksPending, setRaces, setRewardsOnly, setRecentOnly, setRecentMinutes]
  )
  return { query, rowFilters, onQuery: setQuery, toggles, reveal, recentMinutes }
}

/**
 * The table's rows and their derived work, in the two halves factionDerive.ts's header names:
 * `deriveRows` once per dump, filter click and join change; `visibleRows` (a substring test over
 * each row's prepared haystack) and `narrowDerived` (the visible rows alone) per keystroke.
 */
function useTableRows(
  all: FactionRowVm[] | null,
  f: { rows: RowFilters; sort: RowSort; work: WorkFilters; marks: ReadonlySet<string> },
  joins: DeriveJoins,
  killCounts: ReadonlyMap<number, number> | null
): { rows: FactionRowVm[]; derivedById: ReadonlyMap<number, RowDerived>; base: ReadonlyMap<number, RowDerived> } {
  const { rows: rowFilters, sort, work: workFilters, marks } = f
  const base = useMemo(() => deriveRows(all, workFilters, joins), [all, workFilters, joins])
  const visible = useMemo(
    () => (all === null ? [] : visibleRows(all, rowFilters, sort, marks)),
    [all, rowFilters, sort, marks]
  )
  const derivedById = useMemo(
    () => narrowDerived(visible, base, { query: rowFilters.query, rewardsOnly: rowFilters.rewardsOnly }, joins),
    [visible, base, rowFilters.query, rowFilters.rewardsOnly, joins]
  )
  const rows = useMemo(() => {
    // A narrowing filter is a reward hunt: a faction with no matching quest — attributed OR
    // home-zone — is not an answer to it, however interesting its standing is.
    // "No loss I care about" alone filters the kills too (owner, 2026-12-04), so a faction with a
    // clean kill and no clean quest still answers it.
    if (!filtersActive(workFilters)) return visible
    const killsCount = onlyCleanActive(workFilters) && killCounts !== null ? killCounts : null
    return visible.filter((r) => {
      const w = derivedById.get(r.id)?.work
      return (w?.raise.length ?? 0) > 0 || (w?.nearby.length ?? 0) > 0 || (killsCount?.get(r.id) ?? 0) > 0
    })
  }, [visible, workFilters, derivedById, killCounts])
  return { rows, derivedById, base }
}

/** The bar's tallies of the WHOLE dump — they move with the dump, never with a keystroke. */
function useTallies(all: FactionRowVm[] | null): {
  untouched: number
  maxed: number
  unlockers: number
  recent: number
} {
  return useMemo(
    () => ({
      recent: (all ?? []).filter((r) => r.recent !== null).length,
      untouched: (all ?? []).filter((r) => r.standing === 0).length,
      maxed: (all ?? []).filter((r) => r.toMax <= 0).length,
      unlockers: (all ?? []).filter((r) => r.unlocks.length > 0).length
    }),
    [all]
  )
}

/** What the app hands the tab: the three drill-down openers the links reach. */
export interface FactionsViewProps {
  onOpenLoot?: (item?: string) => void
  onOpenMob?: (t: { mob: string }) => void
  /** a zone's map (appRouting `openMapZone`): the Maps tab on the Zone view, with a Back to this tab */
  onOpenMapZone?: (zone: ZoneShort) => void
  /** a link in from another tab (appRouting `openFactions`): the faction to find, by a name the
   *  search matches */
  focus?: string | null
  /** moves on every ask, so the same faction asked twice arrives twice */
  focusNonce?: number
  /** retires the ask once it is applied */
  onFocusConsumed?: () => void
  /** the app's one Back contract: FactionBack.tsx draws "Back to <tab>" while a link in is parked */
  nav?: NavBack
  /** the Faction Planner's quest page doors (quests/questContexts.ts): an NPC's pin on the Zone map, a recipe */
  onOpenMapAt?: (focus: MapFocus) => void
  onOpenTradeskills?: (door: TradeskillItemDoor) => void
}

/**
 * A link in names a faction: find it the way a race chip does (`reveal`: the search filled, both
 * hide switches off), then retire the ask so a later plain visit opens the tab as it was left.
 */
function useFocusArrival(props: FactionsViewProps, reveal: (name: string) => void): void {
  const { focus, focusNonce, onFocusConsumed } = props
  useEffect(() => {
    if (focus == null) return
    reveal(focus)
    onFocusConsumed?.()
  }, [focus, focusNonce, reveal, onFocusConsumed])
}

/** Everything the render shell draws, in the shapes its children take. */
export interface FactionsController {
  all: FactionRowVm[] | null
  readAt: number | null
  raceUnlocks: ReturnType<typeof useFactionData>['raceUnlocks']
  reveal: (name: string) => void
  work: WorkFilterProps
  bar: FilterBarProps
  head: { sort: RowSort; onSort: (key: SortKey) => void }
  rows: FactionRowVm[]
  derivedById: ReadonlyMap<number, RowDerived>
  /** every row's work after the work filters, not the search (the planner's pickers: the search narrows the list only) */
  baseDerived: ReadonlyMap<number, RowDerived>
  links: WorkLinks
  /** the Kills way's state, one object for every row */
  kills: RaiseContext
  /** each row's kill count after the filters; null while the mob catalog loads */
  killCounts: ReadonlyMap<number, number> | null
  expanded: ReadonlySet<number>
  toggleRow: (id: number) => void
  /** find a faction's row and open it (a Quick win's click): the race chip's reveal, then the row expanded */
  openRow: (id: number, name: string) => void
  /** the Faction Planner on screen (FactionPlannerPage.tsx), or null for the list; rides the history entry */
  planner: PlannerTarget | null
  openPlanner: (t: PlannerTarget) => void
  closePlanner: () => void
}

/** The race picker's closed list is the rulebook's race list, in the game's order — the same
 *  names the row chips wear, so a pick and a chip agree by plain equality. The dump used to be
 *  the only source; it still adds a race the rulebook lacks. */
function useRaceOptions(raceUnlocks: ReturnType<typeof useFactionData>['raceUnlocks']): string[] {
  return useMemo(() => {
    const names = rulesOf('race').map((r) => r.name)
    for (const c of raceUnlocks ?? []) if (!names.includes(c.race)) names.push(c.race)
    return names
  }, [raceUnlocks])
}

/** THE FACTION PLANNER (Malkil's idea, owner 2026-12-07): a Ways line opens it over the list, which stays mounted;
 *  it rides the history entry a link leaves, so Back from another tab finds it again. */
function usePlanner(): { planner: PlannerTarget | null; onPlan: (t: PlannerTarget) => void; closePlanner: () => void } {
  const [planner, setPlanner] = useHistoryState<PlannerTarget | null>('factions', 'planner', null)
  const closePlanner = useCallback(() => setPlanner(null), [setPlanner])
  return { planner, onPlan: setPlanner, closePlanner }
}

/** The open rows: a SET, not a single id: comparing two factions' work side by side is the ordinary reading
 *  posture, and an accordion that closes one panel to open another forbids it. `openRow` finds a row (the race
 *  chip's reveal) and opens it (a Quick win's click). */
function useExpandedRows(reveal: (name: string) => void): {
  expanded: ReadonlySet<number>
  toggleRow: (id: number) => void
  openRow: (id: number, name: string) => void
  onCollapseAll: () => void
} {
  const [expanded, setExpanded] = useHistoryState<ReadonlySet<number>>('factions', 'expanded', () => new Set())
  const toggleRow = useCallback((id: number) => {
    setExpanded((cur) => toggledSet(cur, id))
  }, [setExpanded])
  const openRow = useCallback((id: number, name: string) => {
    reveal(name)
    setExpanded((cur) => (cur.has(id) ? cur : toggledSet(cur, id)))
  }, [reveal, setExpanded])
  const onCollapseAll = useCallback(() => {
    setExpanded(new Set())
  }, [setExpanded])
  return { expanded, toggleRow, openRow, onCollapseAll }
}

/** "Show" on a "N ways hidden by filters" line: every filter that sets a way to raise aside, off (the quest filters,
 *  No loss I care about, Around my level). The rows' own filters (hide untouched, maxed, the search) stay. */
function useShowWays(set: {
  setClassSel: (v: ClassAbbr[]) => void
  setSlot: (v: SlotFilter) => void
  setCoinOnly: (v: boolean) => void
  setRepeatableOnly: (v: boolean) => void
  setFavoritesOnly: (v: boolean) => void
  setCleanOnly: (v: boolean) => void
  onAround: (on: boolean) => void
}): () => void {
  const { setClassSel, setSlot, setCoinOnly, setRepeatableOnly, setFavoritesOnly, setCleanOnly, onAround } = set
  return useCallback(() => {
    setClassSel([])
    setSlot('ANY')
    setCoinOnly(false)
    setRepeatableOnly(false)
    setFavoritesOnly(false)
    setCleanOnly(false)
    onAround(false)
  }, [setClassSel, setSlot, setCoinOnly, setRepeatableOnly, setFavoritesOnly, setCleanOnly, onAround])
}

export function useFactionsController(props: FactionsViewProps): FactionsController {
  const { onOpenLoot, onOpenMob, onOpenMapZone: onOpenZone } = props
  const { query, rowFilters, onQuery, toggles, reveal, recentMinutes } = useRowFilterState()
  useFocusArrival(props, reveal)
  const { rows: all, readAt, held, raceUnlocks } = useFactionData(recentMinutes)
  const [classSel, setClassSel] = useFilterState<ClassAbbr[]>('factions', 'classes', [])
  const [slot, setSlot] = useFilterState<SlotFilter>('factions', 'slot', 'ANY')
  const [coinOnly, setCoinOnly] = useFilterState('factions', 'coinOnly', false)
  const [repeatableOnly, setRepeatableOnly] = useFilterState('factions', 'repeatableOnly', false)
  const [favoritesOnly, setFavoritesOnly] = useFilterState('factions', 'favoritesOnly', false)
  const [cleanOnly, setCleanOnly] = useFilterState('factions', 'cleanOnly', false)
  const dontCare = useDontCareFactions()
  // THE ONE "No loss I care about" predicate (shared/factionKills.ts careReader): quests, receipts and kills
  const care = useMemo(() => careReader(all ?? [], dontCare.keys), [all, dontCare.keys])
  // Remembered across tab switches and restarts (the shared table-sort store).
  const [sort, setSort] = useSortPref<RowSort>(TABLE_SORT_KEYS.factions, sanitizeFactionSort)
  const { expanded, toggleRow, openRow, onCollapseAll } = useExpandedRows(reveal)
  const planner = usePlanner()
  // The favorite stars (the Quests tab's stored list): the quest data's page ids are loaded only once a
  // row is opened or Favorites only is on, never for a look at the standings.
  const favorites = useQuestFavorites(useQuestIdDataWhen(favoritesOnly || expanded.size > 0))
  const onSort = useCallback(
    (key: SortKey) => {
      setSort(nextSort(sort, key))
    },
    [sort, setSort]
  )
  const gearIndex = useGearIndex()
  const wishlist = useWishlist()
  const wishKeys = useMemo(
    () => new Set(wishlist.list.entries.map((e) => e.itemKey)),
    [wishlist.list.entries]
  )
  const kills = useFactionKills(all, care, cleanOnly)
  const onShowWays = useShowWays({ setClassSel, setSlot, setCoinOnly, setRepeatableOnly, setFavoritesOnly, setCleanOnly, onAround: kills.ctx.onAround })
  const links: WorkLinks = useMemo(
    () => ({
      onOpenLoot,
      onOpenMob,
      onOpenZone,
      held,
      wished: wishKeys,
      dontCare: dontCare.keys,
      onToggleDontCare: dontCare.toggle,
      dontCareBlocked: dontCare.blocked,
      care,
      raisable: raisedFactionKeys(),
      favorites,
      onPlan: planner.onPlan,
      onShowWays
    }),
    [onOpenLoot, onOpenMob, onOpenZone, held, wishKeys, dontCare.keys, dontCare.toggle, dontCare.blocked, care, favorites, planner.onPlan, onShowWays]
  )
  const joins = useMemo<DeriveJoins>(
    () => ({ maps: kept(GEAR_MAPS, [gearIndex.rows], () => gearMaps(gearIndex.rows)), wishKeys }),
    [gearIndex.rows, wishKeys]
  )
  // The work filters WITHOUT the search: the query narrows per keystroke in `useTableRows`, on
  // top of this base, never inside the whole-dump derivation (factionDerive.ts's header).
  // Favorites only narrows once the favorites have loaded (a moment after the switch, the first time), and
  // reads the set only while on, so a star clicked with the switch off re-derives nothing.
  const favoriteSet = favoritesOnly && !favorites.loading ? favorites.pages : undefined
  const workFilters = useMemo<WorkFilters>(
    () => ({ classes: classSel, slot, coinOnly, repeatableOnly, query: '', rewardsOnly: false, cleanOnly, care, ...(favoriteSet === undefined ? {} : { favorites: favoriteSet }) }),
    [classSel, slot, coinOnly, repeatableOnly, cleanOnly, care, favoriteSet]
  )
  const tableFilters = useMemo(() => ({ rows: rowFilters, sort, work: workFilters, marks: dontCare.keys }), [rowFilters, sort, workFilters, dontCare.keys])
  const { rows, derivedById, base: baseDerived } = useTableRows(all, tableFilters, joins, kills.counts)
  const raceOptions = useRaceOptions(raceUnlocks)
  const tallies = useTallies(all)
  const total = all?.length ?? 0
  const counts = useMemo(() => ({ ...tallies, shown: rows.length, total }), [tallies, rows.length, total])
  return {
    all,
    readAt,
    raceUnlocks,
    reveal,
    work: {
      classes: classSel,
      onClasses: setClassSel,
      slot,
      onSlot: setSlot,
      coinOnly,
      onCoinOnly: setCoinOnly,
      repeatableOnly,
      onRepeatableOnly: setRepeatableOnly,
      favoritesOnly,
      onFavoritesOnly: setFavoritesOnly,
      cleanOnly,
      onCleanOnly: setCleanOnly,
      dontCareCount: dontCare.keys.size
    },
    bar: {
      query,
      onQuery,
      toggles,
      counts,
      unlocksKnown: raceUnlocks !== undefined,
      raceOptions,
      expandedCount: expanded.size,
      onCollapseAll
    },
    head: { sort, onSort },
    rows,
    derivedById,
    baseDerived,
    links,
    kills: kills.ctx, killCounts: kills.counts,
    expanded,
    toggleRow, openRow, planner: planner.planner, openPlanner: planner.onPlan, closePlanner: planner.closePlanner
  }
}
