import { useDeferredValue, useEffect, useMemo } from 'react'
import type { LootEvent } from '@shared/types'
import { epicOwnersOf } from '../../../../shared/quests/questEpicKeep'
import { useEpicOwners } from '../quests/questEpicKeepData'
import { isTradeskillOnlyMarks } from '../../../../shared/itemKnowledge'
import { marksReleases, releaseRowFilter } from '../../../../shared/itemEra'
import type { EraView } from '../../../../shared/eraView'
import { fetchItemMarks, useItemMarksSettledReader } from '../../lib/itemMarks'
import { matchWords, searchWords, type NameMatch, type TermSearch } from '@shared/searchTerms'
import { itemCountKey } from '../../lib/itemName'
import { kept, type Kept } from '../../lib/kept'
import { characterEpoch } from '../../lib/characterEpoch'
import type { InventoryRow } from '../inventory/reconcile'
import { buildInvOnlyRows, filterLootEvents, groupLootRows, type GroupRow, type KeyedLoot } from './lootGrouping'
import { selectInvOnly, showsInvOnly } from './ownedItems'
import { eraHiddenCount, leftOutCount } from './lootFilter'
import type { LootSort, SortableLootRow } from './lootSort'

export interface LootRowsInput {
  history: LootEvent[]
  inventoryRows: InventoryRow[]
  /** The raw search box value (its chips, its text, Any / All) — deferred in here, so typing
   *  never blocks on the filter. */
  search: TermSearch
  questOnly: boolean
  /** Only items an epic takes: the whole epic list (`useEpicOwners`), nothing until the quest data loads. */
  epicOnly: boolean
  /** The tab's Era chip (shared/itemEra.ts `releaseRowFilter`), read off the item marks it asks for every
   *  listed name while it limits; a name whose marks have not landed yet is left out. */
  era: EraView
  /** "Hide tradeskill items": leaves out what `isTradeskill` names, everywhere on the tab. */
  hideTradeskill: boolean
  showInventoryOnly: boolean
  /** Inventory exports cannot prove where an item dropped. */
  zoneRestricted: boolean
  /** Which order the GROUPED table is in (lootSort.ts). The flat ledger is a chronological
   *  ledger and stays newest-first whatever this says — see the toolbar's gate. */
  sort: LootSort
}

export interface LootRows {
  /** The filtered flat history, most recent first. */
  events: KeyedLoot[]
  /** The grouped-by-item rows (loot only) — the "unique items" count comes from here. */
  grouped: GroupRow[]
  /** What the grouped table renders: `grouped`, plus the opt-in inventory-only tail. */
  groupRows: GroupRow[]
  /** Held per the export but never looted this epoch — the toolbar chip counts these. */
  invOnlySource: InventoryRow[]
  /** Those of them the current filters admit. Already inside `groupRows`; surfaced separately so
   *  the UNGROUPED ledger — which renders loot events and so can never hold one — can still say
   *  that a search matched something the app owns (JOS-160). */
  invOnlyRows: GroupRow[]
  /** countKey → reconciled inventory row, for the O(1) per-row "In inventory" estimate. */
  invByKey: Map<string, InventoryRow>
  /** Items, looted or held, that the Era chip alone keeps off the list (`eraHiddenCount`); 0 while it limits nothing. */
  eraHidden: number
  /** Items listed but for the "Hide tradeskill items" chip; 0 while it is off. */
  tradeskillHidden: number
  /** A recipe ingredient and nothing else, by the item marks, and no epic takes it. The Notable pickups strip asks this
   *  too, so the strip and the table can never disagree. False while the marks are on their way: not known, not hidden. */
  isTradeskill: (item: string) => boolean
}

// THE LEDGER FOLDS OUTLIVE THE VIEW (lib/kept.ts, the 2026-11-06 renderer pass). The Loot tab
// unmounts on every tab switch, and `useMemo` forgets with it, so each revisit re-keyed, re-filtered
// and re-grouped the whole history (79-129 ms measured on an 11k-row ledger) for the rows it had
// just been showing. The folds over the ledger are now module-scope slots keyed on the history's
// identity (held across visits by useModule) and the character epoch, and on PRIMITIVES for the
// per-mount inputs (the sort is read back from storage as a fresh object each mount). One Loot
// view exists at a time, so one slot per question is the whole cache.
const matchSlot: Kept<NameMatch | null> = { last: null }
const keyedSlot: Kept<KeyedLoot[]> = { last: null }
const countKeysSlot: Kept<Set<string>> = { last: null }
const invByKeySlot: Kept<Map<string, InventoryRow>> = { last: null }
const invOnlySlot: Kept<InventoryRow[]> = { last: null }
const eventsSlot: Kept<KeyedLoot[]> = { last: null }
const groupedSlot: Kept<GroupRow[]> = { last: null }

/**
 * Everything the Loot tables derive from the raw history + reconciled inventory. Split out
 * of the view because it is pure derivation: each step is memoized on exactly the inputs it
 * reads, so a keystroke re-runs the filter and nothing else.
 */
export function useLootRows({
  history,
  inventoryRows,
  search,
  questOnly,
  epicOnly,
  era,
  hideTradeskill,
  showInventoryOnly,
  zoneRestricted,
  sort
}: LootRowsInput): LootRows {
  // Typing echoes IMMEDIATELY (the caller's local `search` state); the filter consumes a
  // DEFERRED copy so a keystroke never blocks on the filter + re-render (Task #41).
  const deferred = useDeferredValue(search)
  const words = searchWords(deferred)
  const mode = words.length > 1 ? deferred.mode : 'any'
  // The search as a PRIMITIVE ('' for none), so the slots below hit across visits as the plain
  // query string did; its test is built once per search, not per row (shared/searchTerms.ts).
  const searchKey = words.length === 0 ? '' : `${mode}\n${words.join('\n').toLowerCase()}`
  const match = kept(matchSlot, [searchKey], () => matchWords(words, mode))

  const epoch = characterEpoch()
  // Precompute the lowercase + counting keys ONCE per history change (not per keystroke).
  const keyed = kept(keyedSlot, [history, epoch], () =>
    history.map((e) => ({ ...e, itemKey: e.item.toLowerCase(), countKey: itemCountKey(e.item) }))
  )

  // countKey → reconciled inventory row, rebuilt ONCE per inventory change so the estimate
  // lookup stays O(1) per rendered row (the table is windowed; never scan per row).
  const invByKey = kept(invByKeySlot, [inventoryRows, epoch], () => {
    const m = new Map<string, InventoryRow>()
    for (const r of inventoryRows) m.set(r.key, r)
    return m
  })

  // Every counting key that appears in loot history, so "inventory-only" means exactly
  // "held per the export but never looted this epoch".
  const lootCountKeys = kept(countKeysSlot, [keyed], () => new Set(keyed.map((e) => e.countKey)))

  const invOnlySource = kept(invOnlySlot, [inventoryRows, lootCountKeys], () =>
    selectInvOnly(inventoryRows, lootCountKeys)
  )

  const epicOwners = useEpicOwners()
  const isEpicItem = useMemo(() => (item: string): boolean => epicOwnersOf(epicOwners, item).length > 0, [epicOwners])
  const readMarks = useItemMarksSettledReader()
  // Asked for every listed name while a filter reads them: the Era chip limits, or tradeskill items are hidden.
  const asksMarks = era.off.size > 0 || hideTradeskill
  const markNames = useMemo(
    () => (asksMarks ? [...new Set([...keyed.map((e) => e.item), ...invOnlySource.map((r) => r.name)])] : []),
    [asksMarks, keyed, invOnlySource]
  )
  useEffect(() => {
    if (markNames.length > 0) void fetchItemMarks(markNames)
  }, [markNames])
  const isTradeskill = useMemo(
    () => (item: string): boolean => {
      const m = readMarks(item)
      return m != null && isTradeskillOnlyMarks(m) && !isEpicItem(item)
    },
    [readMarks, isEpicItem]
  )
  const leaveOut = hideTradeskill ? isTradeskill : undefined
  const inEra = useMemo(() => releaseRowFilter(era, (item) => marksReleases(readMarks(item))), [era, readMarks])
  const events = kept(eventsSlot, [keyed, searchKey, questOnly, epicOnly, epicOwners, inEra, leaveOut], () =>
    filterLootEvents({ keyed, questOnly, match, epicOnly, isEpicItem, inEra, leaveOut })
  )
  // Re-sorting is the ONLY thing a sort change costs: the filter above it is memoized on the
  // query, so switching to "last looted" never re-runs the per-keystroke work.
  // The In-inventory column sorts on the same `net` its cell draws, joined by counting key.
  const grouped = kept(groupedSlot, [events, sort.key, sort.dir, invByKey], () => {
    const invOf = (r: SortableLootRow): number => invByKey.get((r as GroupRow).countKey)?.net ?? 0
    return groupLootRows(events, sort, invOf)
  })

  // The inventory-only tail is kept OUT of the default BROWSE so the Loot table stays a loot
  // table (the toolbar chip says how many are hiding) — but a SEARCH always reaches it, because a
  // search asks whether the app knows this item at all (JOS-160, `showsInvOnly`). So does the era
  // filter: "which Kunark items do I have" means the held ones too.
  const showsHeld = !zoneRestricted && (showsInvOnly(showInventoryOnly, match) || inEra !== undefined)
  const invOnlyRows = useMemo<GroupRow[]>(
    () => (showsHeld ? buildInvOnlyRows({ source: invOnlySource, questOnly, match, epicOnly, isEpicItem, inEra, leaveOut }) : []),
    [showsHeld, invOnlySource, questOnly, match, epicOnly, isEpicItem, inEra, leaveOut]
  )

  const groupRows = useMemo(
    () => (invOnlyRows.length === 0 ? grouped : [...grouped, ...invOnlyRows]),
    [grouped, invOnlyRows]
  )

  // WHAT THE ERA CHIP ALONE HOLDS BACK (owner, 2026-12-14: "just say N items hidden by filters or something"):
  // the same filters without it, looted and held, minus what it lists. Only while the chip limits.
  const eraHidden = useMemo(() => {
    if (inEra === undefined) return 0
    const looted = filterLootEvents({ keyed, questOnly, match, epicOnly, isEpicItem, leaveOut })
    const held = zoneRestricted ? [] : buildInvOnlyRows({ source: invOnlySource, questOnly, match, epicOnly, isEpicItem, leaveOut })
    return eraHiddenCount([...looted, ...held], inEra, (item) => readMarks(item) !== undefined)
  }, [inEra, keyed, questOnly, match, epicOnly, isEpicItem, zoneRestricted, invOnlySource, readMarks, leaveOut])

  // The same for the tradeskill chip: every other filter's rows, the held tail only while it is on screen.
  const tradeskillHidden = useMemo(() => {
    if (leaveOut === undefined) return 0
    const looted = filterLootEvents({ keyed, questOnly, match, epicOnly, isEpicItem, inEra })
    const held = showsHeld ? buildInvOnlyRows({ source: invOnlySource, questOnly, match, epicOnly, isEpicItem, inEra }) : []
    return leftOutCount([...looted, ...held], leaveOut)
  }, [leaveOut, keyed, questOnly, match, epicOnly, isEpicItem, inEra, showsHeld, invOnlySource])

  return { events, grouped, groupRows, invOnlySource, invOnlyRows, invByKey, eraHidden, tradeskillHidden, isTradeskill }
}
