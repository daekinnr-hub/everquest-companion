// LootView — the loot ledger, and (since 2026-08-04) the item drill-down that TAKES THE PANE.
//
// TWO STATES, ONE VIEW. `selected === null` is the ledger: toolbar, summary, notable pickups,
// and the windowed table. A selection swaps the whole body for `ItemDetailPane` — breadcrumb
// "Loot › <item>", a back chevron, and the drill-down at full width. The old modal is gone; see
// that file's header for why.
//
// SCROLL POSITION IS SAVED ACROSS THE SWAP, and that is not a nicety: this table is the
// character's entire loot history, and a reader who clicks a row two thousand rows down must
// come back to it rather than to the top. The list unmounts on the swap (it is the pane that
// takes over), so the offset is captured on the way in and re-applied in a LAYOUT effect on the
// way back — before paint, so there is no visible jump. The windowing hook re-reads the offset
// from the scroll event that assignment fires.
//
// A DEEP LINK LANDS DIRECTLY ON THE DETAIL PANE. `focusItem`/`focusNonce` come from App.tsx's
// `openLoot` (the Overview's drop rows). Keyed on the NONCE, exactly like the Mobs tab's target:
// this view is remounted per character rebuild and unmounted whenever you leave the tab, so the
// effect runs on arrival, and asking for the same item twice must open it twice.
//
// THIS LEDGER MOUNTS NO TOOLTIP POPPER (JOS-127, owner direction 2026-08-09). A 0.14.0 user could
// not change the sort off "Last looted": the Sort select sits in the toolbar, and the surfaces
// stacked directly under it — the notable-pickups chips and the first table rows — wore
// `placement="top"`, INTERACTIVE hover cards (`lib/KnownItemTooltip`, up to 380px wide) that open
// upward across the toolbar and, being interactive, hold `pointer-events: auto` while they are up.
// The card was over the control and ate the click aimed at it. The fix is REMOVAL, not a timeout
// or a placement flip: the app wants fewer tooltips, and none that can sit over an interactive
// control. Same precedent, same reasoning as the nav's UpdateChip; `tests/tooltipCursor.test.mts`
// pins both structurally, because "the popper cannot mount" is what "it cannot eat the click"
// means. What the hover used to say is not lost — clicking a row (or a pickup chip) opens the
// drill-down, which is where the item window and its quest/recipe knowledge live anyway.

import { type JSX, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Box, Snackbar, Stack } from '@mui/material'
import type { ItemKnowledge, LootEvent } from '@shared/types'
import type { EngineClient } from '@shared/dataServer/client'
import type { ZoneShort } from '@shared/maps'
import type { NavBack } from '../../appRouting'
import type { MobTarget } from '../mobs/mobTarget'
import { useBackTarget } from '../../appBack'
import { useFilterState, useHistoryScroll, useHistoryState, useRestored, useViewPart } from '../../lib/useViewHistory'
import { useWindowedRows } from '../../lib/useWindowedRows'
import { itemCountKey } from '../../lib/itemName'
import { lootOf } from '../../lib/lootedByYou'
import { itemDisplayName } from '@shared/itemDisplayName'
import type { MapFocus } from '../maps/mapFocus'
import type { InventoryRow } from '../inventory/reconcile'
import { useInventoryRows } from '../posky/useProgress'
import { ItemDetailPane } from './ItemDetailPane'
import { itemStats, questItemNames } from './lootItemData'
import { ROW_HEIGHT } from './lootRows'
import type { GroupRow, KeyedLoot } from './lootGrouping'
import { LootTable, type LootTableContext } from './LootTables'
// The chrome around the table — the toolbar, the caption and the notices — plus the two pieces of
// view state that belong to them. JOS-160 moved it out when this file crossed its measured line
// ceiling; nothing changed in the move.
import { LootNotices, LootSourceToggle, LootSummary, LootToolbar, pickKinds, useGroupByItem, useLootKindFilters, useLootSort, type LootSource } from './LootChrome'
// THE DATA-SERVER SURFACE (JOS-484). The context is READ DIRECTLY rather than through
// `useEngineClient`, and that is the whole gate: it holds null on every launch without a live engine
// — which is every launch a user makes — so the toggle below never renders and the engine ledger is
// never mounted. `useEngineClient` throws on null by design (it is for a view that has already been
// gated); a view that decides whether to exist has to be able to ask.
import { EngineClientContext } from '../../lib/useView'
import { EngineLootLedger } from './EngineLootLedger'
import { NotablePickupsStrip, useNotableStrip } from './NotablePickupsStrip'
import { useLootRows } from './useLootRows'
// HOW FAST THE SLICE IS PAYING (JOS-261) — the aggregate loot-per-hour the caption states, joined
// against the same `progression` snapshot the slice was resolved from.
import { useSliceLootRates } from './useSliceLootRates'
// THE TIMESLICE (JOS-130): the app's one "which stretch of play is this about" control. The ledger
// is where it was asked for — "what did I gain in totality vs this session" — and it is the SAME
// control and the SAME pick the Leveling tab reads, so the drops and the xp behind them can never
// describe different stretches.
import { SliceBar } from '../timeslice/SliceBar'
import { useTimeslice, type TimesliceState } from '../timeslice/useTimeslice'
import type { Timeslice } from '@shared/timeslice'
import { effectiveRange, ledgerSpan, lootZoneSlice, sliceLedger, type LedgerSpan } from '@shared/lootSlice'
import { kept, type Kept } from '../../lib/kept'
import { characterEpoch } from '../../lib/characterEpoch'
import { lootSearchFromTab } from '@shared/lootSavedSearch'
import { EMPTY_TERM_SEARCH, searchWords, type TermSearch } from '@shared/searchTerms'
import { PinToOverview } from '../overview/PinToOverview'
import { ClearFilters } from '../../lib/ClearFilters'

// THE SLICE CUT OUTLIVES THE VIEW (lib/kept.ts; shared/lootSlice.ts has the argument). The range
// is resolved against `progression`, whose `lastTs` moves every second lines arrive, so under
// `All` the ledger re-filtered 11k rows per second for an answer that could not change. The key
// is the ledger's identity and the range CLAMPED TO ITS ROWS, so it moves only when a row's
// membership can; under a covering range the cut is the ledger itself, same array.
const spanSlot: Kept<LedgerSpan | null> = { last: null }
const slicedSlot: Kept<LootEvent[]> = { last: null }

/** One cached cut feeds the ledger, notable pickups and item details. */
function slicedLootHistory(history: LootEvent[], slice: Timeslice): LootEvent[] {
  const span = kept(spanSlot, [history], () => ledgerSpan(history))
  const eff = effectiveRange(slice, span)
  return kept(
    slicedSlot,
    [history, eff.t0, eff.t1, slice.zoneKey, slice.zoneExactKey, characterEpoch()],
    () => sliceLedger(history, slice, span)
  )
}

/**
 * THE LEDGER'S SLICE BAR, INCLUDING THE SESSION SPLIT (JOS-436).
 *
 * This is the surface that carries "New session" — the instance-reset workflow the ledger was asked
 * for: one click ends the stretch you were farming and opens a new one from that instant, with the
 * old one still in the picker beside it. What it produces is an ordinary custom range, so every
 * other surface reads the result without knowing this button exists.
 *
 * `custom` is handed down BESIDE the resolved slice on purpose: the two datetime fields must show
 * what the user typed rather than what the record clamped it to (`SliceBar.CustomRange` states the
 * measurement behind that — it is the reporter's *cannot select a future date on the end time*).
 *
 * Its own element so `LootView` stays inside the measured lines-per-function ceiling, exactly like
 * `LootLedgerBody` and `LootDetailTakeover` below.
 */
function LootSliceBar(ts: TimesliceState): JSX.Element {
  return (
    <SliceBar
      available={ts.available}
      slice={ts.slice}
      onPick={ts.setId}
      onCustom={ts.setCustom}
      custom={ts.custom}
      sessions={{ segments: ts.segments, index: ts.segmentIndex, onNew: ts.newSession, onPick: ts.pickSegment }}
      testId="loot-slice"
    />
  )
}

export interface LootViewProps {
  /** An item to open on arrival — the Overview's drop rows deep-linking in. Re-applied whenever
   *  `focusNonce` changes, so the same item asked for twice opens twice. */
  focusItem?: string | null
  focusNonce?: number
  /** Told the moment the focus has been applied, so the router drops it and a later plain visit
   *  to this tab lands on the ledger rather than on wherever the last link pointed. */
  onFocusConsumed?: () => void
  /** The app's ONE back contract (appRouting `NavBack`, JOS-43). Present ⇒ the detail pane's Back
   *  returns to whatever tab deep-linked here (the Planner, the Overview, a Sky quest); absent or
   *  empty ⇒ it means the ledger, exactly as it always did. */
  nav?: NavBack
  /** The drill-down's routes out (ItemDetailContent): a source mob's page, a zone's map, and a
   *  Sky quest's page on the Plane of Sky tab (App's `openQuest`). */
  onOpenMob?: (t: MobTarget) => void
  onOpenMapZone?: (zone: ZoneShort) => void
  /** the Maps tab on a merchant's own pin */
  onOpenMapAt?: (focus: MapFocus) => void
  onOpenQuest?: (key: string) => void
}

/** Which item the pane has taken over for, and the ways in and out of it. */
interface LootDetail {
  selected: string | null
  open: (item: string) => void
  /** ITEM → ITEM, in place: a reward named on one page opens its own page. See `useLootDetail`. */
  hop: (item: string) => void
  /** the item whose page `hop` left, which Back returns to; null on the first page of the visit */
  from: string | null
  /** Back to that item, where it was scrolled */
  back: () => void
  close: () => void
  /** the item page's scroller */
  pageRef: React.RefObject<HTMLDivElement | null>
}

/** An item page a hop left behind, and where it was scrolled. */
interface LeftItem {
  item: string
  top: number
}

/**
 * THE PANE-TAKEOVER STATE, and the scroll contract it owes the ledger it replaces.
 *
 * The list unmounts on the swap, so the offset is captured on the way in and re-applied in a
 * LAYOUT effect on the way back — before paint, so returning never flashes the top of an
 * eleven-thousand-row table. A DEEP-LINKED entry saves 0 instead: the reader was on the Overview,
 * so there is no position of theirs to return to — and since JOS-43 "back" does not mean the
 * ledger for them at all, it means the tab they came from.
 *
 * Its own hook rather than inline, so `LootView` itself stays inside the measured
 * lines-per-function ceiling and this rule is readable in one screen.
 */
function useLootDetail(
  props: LootViewProps,
  scrollRef: React.RefObject<HTMLDivElement | null>
): LootDetail {
  const { focusItem, focusNonce, onFocusConsumed } = props
  // THE ITEM PAGE AND THE LEDGER'S PLACE COME BACK WITH THE TAB (lib/viewHistory.ts): a link out
  // keeps both on the history entry, and Back (or Forward) to Loot puts them back, so `Back to Loot`
  // lands on the item the reader left and closing it finds the ledger where it was. Every other
  // arrival, the nav row included, opens exactly as before.
  const [selected, setSelected] = useHistoryState<string | null>('loot', 'item', null)
  const restoredScroll = useRestored<number>('loot', 'scroll')
  const savedScroll = useRef(restoredScroll ?? 0)
  useViewPart('loot', 'scroll', () => (selected === null ? (scrollRef.current?.scrollTop ?? 0) : savedScroll.current))
  // THE ITEMS HOPPED THROUGH (owner, 2026-12-16: every link of the item page, "with Back returning here"): a reward or a
  // recipe opens its page in place, and Back walks the items before it leaves the page.
  const [trail, setTrail] = useHistoryState<readonly LeftItem[]>('loot', 'itemTrail', [])
  const pageRef = useRef<HTMLDivElement>(null)
  useHistoryScroll('loot', 'itemScroll', pageRef)
  // Where the next item page opens: the top for a new one, its old place on Back. Null: leave the scroller alone.
  const nextTop = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (nextTop.current === null || pageRef.current === null) return
    pageRef.current.scrollTop = nextTop.current
    nextTop.current = null
  }, [selected])

  // An inbound focus opens the detail pane, then is consumed. Keyed on the NONCE, not the item's
  // identity — the same item asked for twice must open twice.
  useEffect(() => {
    if (focusItem == null) return
    savedScroll.current = 0
    setTrail([])
    setSelected(focusItem)
    onFocusConsumed?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusNonce])

  useLayoutEffect(() => {
    if (selected === null && scrollRef.current) scrollRef.current.scrollTop = savedScroll.current
  }, [selected, scrollRef])

  // `open` keeps ONE identity across renders (perf audit, 2026-10-20). It is every ledger row's
  // `onSelect`, and the rows are memoized: a fresh arrow per render re-rendered every mounted row
  // on every render of this view, which is what made each knowledge answer and each data push
  // cost a whole table.
  const nav = props.nav
  const open = useCallback(
    (item: string) => {
      savedScroll.current = scrollRef.current?.scrollTop ?? 0
      // A NATIVE drill: the reader clicked a row in the ledger they are standing in, so the list
      // IS where back goes — and whatever a link parked before belongs to a journey that ended
      // when they started browsing here (navOrigin.ts).
      nav?.clear()
      setTrail([])
      setSelected(item)
    },
    [nav, scrollRef, setSelected, setTrail]
  )
  // A hop parks no tab: the origin behind the page and the ledger's scroll stay where they were, and the item it left
  // goes on the trail.
  const hop = useCallback(
    (item: string) => {
      if (selected === null || item === selected) return
      const top = pageRef.current?.scrollTop ?? 0
      nextTop.current = 0
      setTrail((t) => [...t, { item: selected, top }])
      setSelected(item)
    },
    [selected, setSelected, setTrail]
  )
  const last = trail.at(-1)
  return {
    selected,
    open,
    hop,
    from: last?.item ?? null,
    back: () => {
      if (last === undefined) return
      nextTop.current = last.top
      setTrail(trail.slice(0, -1))
      setSelected(last.item)
    },
    close: () => {
      setTrail([])
      setSelected(null)
    },
    pageRef
  }
}

/**
 * THE TAKEOVER, as one element. Its own component so the swap reads as a single line where it
 * happens and the view stays inside its measured line budget — the same reason `useLootDetail`
 * lives beside it rather than inline.
 */
interface TakeoverProps {
  item: string
  events: LootEvent[]
  /** the whole ledger, unsliced: the drop chance's drops (its kills are the whole record) */
  history: LootEvent[]
  slice: Timeslice
  detail: LootDetail
  nav?: NavBack
  /** countKey → reconciled inventory row, for what came after the export and a currency's own count. */
  invByKey: Map<string, InventoryRow>
  onOpenMob?: (t: MobTarget) => void
  onOpenMapZone?: (zone: ZoneShort) => void
  onOpenMapAt?: (focus: MapFocus) => void
  onOpenQuest?: (key: string) => void
}

function LootDetailTakeover(p: TakeoverProps): JSX.Element {
  const { item, events, history, slice, detail, nav, invByKey } = p
  // Back returns to the item a hop left, then consults the origin stack, then closes the pane (the JOS-43
  // contract). `nav.back()` reports whether it navigated, so a natively opened drill
  // (nothing parked) behaves exactly as it did before.
  //
  // ONE expression, read by TWO things (JOS-201): the arrow below, and the mouse's Back button,
  // which registers it for as long as this pane is on screen. Never a second opinion about what
  // Back means here. The ledger behind it registers nothing — it has no Back affordance — so a
  // press there falls through to the app-level origin walk.
  //
  // The tab it returns to comes back as it was left (the mob page whose drop dialog sent the reader
  // here opens on that page): the history entry carries it (lib/viewHistory.ts).
  const back = (): boolean => {
    if (detail.from !== null) detail.back()
    else if (!nav?.back()) detail.close()
    return true
  }
  useBackTarget(back)
  // The item's WHOLE record, then its slice cut by the same shared rule the ledger's was (`sliceLedger`): the
  // drill-down's counts read the slice, the drop chance the whole record (its kills are the whole record,
  // ItemDetailProps.chanceEvents). Under All the slice is the history itself and the chance needs nothing extra.
  // Every +N of the item, as the hover card's "You looted it" and the copies you hold count them; the page says which.
  const itemHistory = lootOf(history, item)
  const whole = events === history
  const cut = useMemo(() => (whole ? itemHistory : sliceLedger(itemHistory, slice, ledgerSpan(itemHistory))), [whole, itemHistory, slice])
  return (
    <ItemDetailPane
      item={item}
      // NOT sliced, unlike `events` below, and deliberately: an inventory export is a single
      // observation of what you hold NOW and carries no timestamps at all (JOS-160). Cutting it to
      // a window would be inventing dates the file does not have.
      held={invByKey.get(itemCountKey(item))}
      // SLICED, like the ledger it came from: the drill-down's counts, its mob table and its
      // per-zone rates all describe the stretch the control says they do.
      events={cut}
      chanceEvents={whole ? undefined : itemHistory}
      slice={slice}
      stats={itemStats[itemCountKey(item)]}
      isQuestItem={questItemNames.has(itemCountKey(item))}
      onBack={back}
      onList={detail.close}
      origin={detail.from === null ? (nav?.origin?.label ?? null) : itemDisplayName(detail.from)}
      scrollRef={detail.pageRef}
      onOpenMob={p.onOpenMob}
      onOpenMapZone={p.onOpenMapZone}
      onOpenMapAt={p.onOpenMapAt}
      onOpenQuest={p.onOpenQuest}
      onOpenItem={detail.hop}
    />
  )
}

/**
 * THE LEDGER BODY: the scroll container, and the windowing hook that reads it — TOGETHER (JOS-260).
 *
 * They used to be apart. `useWindowedRows` was called in `LootView`, which returns the detail
 * takeover early, so the container it windows mounts and unmounts UNDER a hook that never does.
 * That is what broke this list for a 0.23.0 reporter: the hook's listeners bound once, to the
 * first node, and a drill-in-and-back replaced that node — leaving the window frozen at the
 * thirty-odd rows it happened to hold while the rest of the ledger scrolled past blank.
 *
 * The hook is hardened against that on its own side now. This split is the structural half: with
 * the hook living in the same component as the `Box` it measures, there is no lifetime for them to
 * disagree about — the same shape `LogPreview.PreviewLines` and `ReportsPanel.ReportRows` already
 * had, which is why neither of them ever showed this bug.
 *
 * The ref still comes from `LootView`, because the scroll-position contract across the takeover
 * (save on the way in, restore in a layout effect on the way back) belongs to the view.
 */
function LootLedgerBody({
  scrollRef,
  groupByItem,
  groupRows,
  events,
  ctx
}: {
  scrollRef: React.RefObject<HTMLDivElement | null>
  groupByItem: boolean
  groupRows: GroupRow[]
  events: KeyedLoot[]
  ctx: Omit<LootTableContext, 'win'>
}): JSX.Element {
  // Window whichever list is active — only the rows intersecting the viewport are
  // mounted, so a filter keystroke never mounts hundreds of MUI rows synchronously.
  const count = groupByItem ? groupRows.length : events.length
  const win = useWindowedRows({ count, rowHeight: ROW_HEIGHT, scrollRef })
  return (
    // The scroll container owns the ref the windowing hook reads. Spacer rows (top/bottom) reserve
    // the full scroll height so only the visible slice of MUI rows is mounted — see
    // useWindowedRows. `minHeight: 0` is what lets it actually SHRINK inside the column flex above
    // it, so this box is the only thing on the page that scrolls the ledger.
    // `overscrollBehavior: contain` is the other half of the reporter's sentence (JOS-260): they
    // described dead space above and below that the wheel moved through. A wheel gesture that
    // reaches the end of this box CHAINS into whatever is behind it, so a list that had stopped
    // rendering still felt like it was scrolling — the app shell moving instead of the ledger.
    // Contained, the gesture ends here, which is what a self-scrolling pane means.
    <Box
      ref={scrollRef}
      data-testid="loot-scroll"
      sx={{ flexGrow: 1, minHeight: 0, overflow: 'auto', overscrollBehavior: 'contain' }}
    >
      <LootTable groupByItem={groupByItem} rows={groupRows} events={events} ctx={{ ...ctx, win }} />
    </Box>
  )
}

/**
 * THE ENGINE-FED LEDGER, OR NOTHING (JOS-484).
 *
 * Its own function so the branch reads as one line where it happens and `LootView` stays inside the
 * measured lines-per-function ceiling — the same reason `LootLedgerBody` and `LootDetailTakeover`
 * live beside it rather than inline.
 *
 * `client === null` is the ORDINARY answer and short-circuits everything: it is the state on every
 * launch without a live engine, which is every launch a user makes. The drill-down is deliberately
 * NOT swapped with the ledger — a row click still opens the app's pane, with its rates, its per-mob
 * table and its inventory join — so `onSelect` means the same thing in both modes and this ticket
 * moves exactly one surface.
 */
function engineLedger(p: {
  client: EngineClient | null
  source: LootSource
  setSource: (v: LootSource) => void
  knowledgeByKey: Map<string, ItemKnowledge>
  onSelect: (item: string) => void
}): JSX.Element | null {
  if (p.source !== 'engine' || p.client === null) return null
  return (
    <EngineLootLedger
      client={p.client}
      knowledgeByKey={p.knowledgeByKey}
      onSelect={p.onSelect}
      source={p.source}
      setSource={p.setSource}
    />
  )
}

/** "Pin to Overview": the search box and the zone shown, with its tiers, as a Loot search widget. A native
 *  title, no popper: this toolbar mounts none (the header's JOS-127 rule). */
function LootPin({ search, slice }: { search: TermSearch; slice: Timeslice }): JSX.Element {
  return (
    <PinToOverview
      type="loot"
      settings={() => lootSearchFromTab({ query: search.text, terms: search.terms, mode: search.mode, zoneName: slice.zoneName, everyTier: slice.zoneKey !== null && slice.zoneScope === 'allTiers' })}
      hint="Add this search and its zone as a Loot search widget on Overview, without the filter chips."
      testId="loot-pin-overview"
      plainTitle
    />
  )
}

export default function LootView(props: LootViewProps = {}): JSX.Element {
  // ONE subscription to the loot module: the inventory reconcile already owns it, so the merged
  // view reads its history from there rather than holding a second copy of the full loot
  // snapshot. `useInventoryRows`, not `useProgress`: this tab shows no quest, and the quest fold
  // over every Sky quest was ~a third of what the tab paid per mount and per loot push.
  const {
    lootHistory: history,
    inventoryRows,
    countSource,
    setCountSource,
    reloadInventory,
    inventoryInfo
  } = useInventoryRows()
  // The search and the kind chips ride the history entry a link leaves (lib/viewHistory.ts).
  const [zone, setZone] = useFilterState('loot', 'zone', '')
  const [search, setSearch] = useFilterState<TermSearch>('loot', 'search', EMPTY_TERM_SEARCH)
  const [groupByItem, setGroupByItem] = useGroupByItem()
  const kinds = useLootKindFilters()
  const [sort, onSort] = useLootSort()
  const [toast, setToast] = useState<string | null>(null)
  // WHICH WORLD THIS LEDGER READS (JOS-484) — component state, because it is a comparison somebody
  // is making right now and not a preference anybody keeps (LootChrome's LootSourceToggle).
  const [source, setSource] = useState<LootSource>('app')
  const engineClient = useContext(EngineClientContext)
  // `prog` comes back with the slice on purpose (TimesliceState.prog): the rate line below needs a
  // `rangeStats` over this very slice, and a second subscription to the same module is how a
  // numerator and a denominator end up describing two different snapshots.
  const timeslice = useTimeslice()
  const { prog } = timeslice
  const slice = useMemo(() => lootZoneSlice(timeslice.slice, zone), [timeslice.slice, zone])
  // THE SLICE IS APPLIED ONCE, HERE, and everything below reads the result — the ledger, the
  // grouped counts, the notable strip and the drill-down's events. `sliceLedger` runs the shared
  // membership test (`shared/timeslice.inSlice`), half-open exactly like `rangeStats`, so a row is
  // in this table if and only if the same instant is inside the range the xp numbers were measured
  // over. Under `All` it keeps every row, and hands back the ledger itself (the slots above).
  const sliced = slicedLootHistory(history, slice)
  // THE WHOLE history goes in, not `sliced`: the hook applies the slice through the same membership
  // test `inSlice` is, so the caption's count and the caption's rate cannot disagree about what
  // "inside this slice" means (useSliceLootRates' header states the argument).
  const rates = useSliceLootRates(history, slice, prog)
  const rows = useLootRows({
    history: sliced,
    inventoryRows,
    search,
    ...pickKinds(kinds),
    zoneRestricted: zone !== '',
    sort
  })
  const { events, grouped, groupRows, invOnlySource, invOnlyRows, invByKey, eraHidden, tradeskillHidden } = rows
  const { knowledgeByKey, strip } = useNotableStrip(sliced, kinds.hideTradeskill, rows.isTradeskill)

  const onReload = async (): Promise<void> => setToast(await reloadInventory())

  const scrollRef = useRef<HTMLDivElement>(null)
  const detail = useLootDetail(props, scrollRef)

  const selected = detail.selected
  if (selected !== null) {
    const p = { item: selected, events: sliced, history, slice, detail, nav: props.nav, invByKey }
    return <LootDetailTakeover {...p} onOpenMob={props.onOpenMob} onOpenMapZone={props.onOpenMapZone} onOpenMapAt={props.onOpenMapAt} onOpenQuest={props.onOpenQuest} />
  }

  const served = { client: engineClient, source, setSource, knowledgeByKey, onSelect: detail.open }
  const engine = engineLedger(served)
  if (engine !== null) return engine

  return (
    // `minHeight: 0`: this column's last child is the scrolling ledger, and a flex column whose
    // items keep their automatic minimum size cannot shrink one — the list would size itself to
    // its own content and push the scroll onto the app shell behind it (JOS-260).
    <Stack spacing={2} data-testid="loot-list" sx={{ height: '100%', minHeight: 0 }}>
      {/* ABOVE the toolbar and on its own row: it governs everything below it, including the
          filters, and it must never be crowded into the same line as the search box (the
          compact-bar contract — controls never shrink). */}
      <LootSliceBar {...timeslice} slice={slice} />

      {/* Dev only, and gated on a LIVE CONNECTION rather than on a flag — see LootChrome. */}
      {engineClient !== null && <LootSourceToggle source={source} setSource={setSource} />}

      <LootToolbar
        search={search}
        setSearch={setSearch}
        groupByItem={groupByItem}
        setGroupByItem={setGroupByItem}
        {...kinds}
        zone={zone}
        setZone={setZone}
        history={history}
        invOnlyCount={invOnlySource.length}
        eraHidden={eraHidden}
        tradeskillHidden={tradeskillHidden}
        countSource={countSource}
        setCountSource={setCountSource}
        onReload={() => void onReload()}
        pin={
          <>
            <ClearFilters view="loot" />
            <LootPin search={search} slice={slice} />
          </>
        }
      />

      <LootSummary
        eventCount={sliced.length}
        listedCount={events.length}
        totalCount={history.length}
        slice={slice}
        uniqueCount={grouped.length}
        inventoryInfo={inventoryInfo}
        rates={rates}
      />

      <NotablePickupsStrip {...strip} onSelect={detail.open} />

      {/* The states-not-errors. `owned` is only ever non-empty in the UNGROUPED ledger under a
          search: grouped, those rows are IN the table, and with an empty box the set is the
          player's whole bank — a table's job, not a sentence's (JOS-160). */}
      <LootNotices
        historyCount={history.length}
        slicedCount={sliced.length}
        slice={slice}
        owned={!groupByItem && searchWords(search).length > 0 ? invOnlyRows : []}
        onSelect={detail.open}
      />

      <LootLedgerBody
        scrollRef={scrollRef}
        groupByItem={groupByItem}
        groupRows={groupRows}
        events={events}
        ctx={{ knowledgeByKey, invByKey, onSelect: detail.open, sort, onSort }}
      />

      <Snackbar
        open={!!toast}
        autoHideDuration={4000}
        onClose={() => setToast(null)}
        message={toast ?? ''}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      />
    </Stack>
  )
}
