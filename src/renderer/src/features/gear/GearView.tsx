// gear/GearView.tsx — THE GEAR TAB (JOS-284, phase 3 of the gear planner).
//
// WHAT IT IS. A searchable, sortable, filterable table over the whole candidate index — 6,766
// equippable items, every one of them described in numbers (`GearRow`, phase 2). SEARCH IS THE
// WHOLE SURFACE (owner ruling, JOS-325): no plan and no selection is needed to use it. You open
// the tab and you are looking at the corpus.
//
// THE PIPELINE IS THREE MEMOS, IN THIS ORDER, AND THE ORDER IS THE FEATURE:
//
//     scaleAll(rows, plusState)  →  filterGearRows(…)  →  sortGearRows(…)
//
// The global plus-state selector changes what every row IS, so filtering and sorting run on the
// SCALED numbers — ask for "ratio at least 1.0" under a +5 slider and you get the weapons that
// reach 1.0 AT +5, which is the question the control exists to ask. Splitting it into three memos
// is what keeps each keystroke cheap: a search keystroke re-runs the filter and the sort but never
// re-scales 6,766 rows, and a header click re-runs only the sort.
//
// TWO DEFERRALS, ONE LAW. The search box echoes instantly and the FILTER runs on
// `useDeferredValue(text)` — the standing search law, with the lowercase key precomputed once in
// `gearData.toRow`. The plus-state slider obeys the SAME law for the same reason, and the state is
// deferred as a STRING (`"2:3"`) rather than as the `{full, fraction}` object: `useDeferredValue`
// compares by identity, so deferring a fresh object every render would defer nothing at all, and
// deferring the two numbers separately could tear into a combination neither slider was ever in.
// One primitive, parsed back on the other side.
//
// THE LIST IS WINDOWED AND THE BOX IS BOUNDED. `useWindowedRows` keeps the mounted DOM at about a
// screenful whether the filter matches 12 rows or 6,766, and the table lives inside its own
// fixed-height scroller so a growing list never grows the page (the standing UI law).
//
// AND SINCE JOS-285 (phase 4) IT SAYS WHAT YOU ALREADY HAVE. The ownership join hangs off exactly
// the seam phase 3 left — `row.key` is `itemKey(name)` is `ownershipKey` — so the OWNED column is
// one map lookup per rendered row and the "Owned or looted" filter is one injected predicate,
// beside the era one. Two things are deliberately NOT restated here: the dump's age (the
// `/outputfile` freshness line owns both instants — JOS-253/268) and the keyring exclusion (the
// fold owns the roster; this tab only reports what the fold left out of the player's own file).
//
// THE SETS ARE GONE, AND SEARCH IS NOW THE WHOLE TAB (JOS-325, owner ruling 2026-08-13). JOS-286
// hung a second document off this view — named virtual loadouts in a pane beside the table, a `+`
// on every row to fill them, a totals block, a diff against the body. It is all removed: the pane,
// the chip that opened it, the per-row `+` and the `onAssign` plumbing that carried it into
// `GearTable`. ACQUISITION PLANNING IS THE WISH LIST'S JOB NOW (JOS-326), one tab over in the same
// gear area, and this view answers exactly one question again — what is out there, and what of it
// do I already have.
//
// NOTHING ABOVE THIS PARAGRAPH CHANGED FOR IT, and that is the shape of the removal rather than a
// happy accident: the sets were additive from the day they shipped (the tab always mounted with no
// set, no plan and no selection), so taking them out is a deletion and never a rewrite. The three
// memos, both deferrals, the windowing, the columns picker, the controls picker, the era/owned/
// class/slot/weapon filters and the global plus-state slider are byte-for-byte the surface JOS-302
// and JOS-297 left. THE STORED SETS ARE UNTOUCHED TOO — `ProgressState.gearSets` is retired from
// the UI and kept on disk (progressState.ts holds the ruling); this view simply no longer asks for
// it.
//
// AND SINCE JOS-297 YOU CHOOSE WHAT IS ON SCREEN — the columns and the filter controls both, each
// remembered in `localStorage` (`useGearPrefs`). The two choices meet the pipeline above at two
// different points, and which point is the whole design:
//
//   * the CONTROLS choice meets it FIRST. `inertFilters` forces every hidden control's field to the
//     value that does not filter, BEFORE the filter memo sees it — so a control that is not on
//     screen cannot be holding rows back, and the empty state can never name a toggle nobody can
//     find. The user's own value is kept in `own` and comes back untouched when the control does.
//   * the COLUMNS choice meets it LAST, at `columnsFor`, which draws either the user's list or the
//     derived seed. It changes what is DISPLAYED and nothing that is computed — the same rows, in
//     the same order, at the same plus-state.
//
// The plus-state is the one control on both sides of that line: hiding it does not merely remove a
// slider, it puts the corpus back at base, because a simulation nobody can see or cancel is a quiet
// lie. THAT CLAUSE USED TO END "…the quiet lie `useUpgradeState` refuses to persist for exactly the
// same reason", and the second half of it is retired: JOS-329's owner ruling persists the slider.
// The clamp above is untouched and is now the whole of that defence — a plus-state you cannot see
// is put back to base, and a plus-state you CAN see says what it is (`gearData.useUpgradeState`
// carries the overruled law and the argument that answers it).
//
// AND SINCE JOS-329 NOTHING ON THIS TAB IS LOST TO A TAB SWITCH (owner report 2026-08-13: *we're
// losing everything right now*). A view unmounts on every switch, and until this ticket only the
// two JOS-297 chips were written down — the filters, the search box, the class pin, the sort and
// the slider were all `useState`, so a glance at the Loot tab reset the whole form. All five go
// through `useAreaMemory` now, on the tier `areaMemory.AREA_FORM_TIER` assigns them: the structural
// picks survive a restart, the search box lasts the session. THE PIPELINE ABOVE DID NOT CHANGE FOR
// IT — the three memos, both deferrals and both JOS-297 meeting points are byte-for-byte what they
// were, because where a field is STORED is not a question the filter model has ever asked.
//
// AND SINCE JOS-335 A SEARCH ROW CAN BE WANTED. The sentence three paragraphs up — "ACQUISITION
// PLANNING IS THE WISH LIST'S JOB NOW" — was true and only half wired: the Exaltations donor rows
// could write a wish (JOS-326) and the 6,766 rows of this table could not, so the tab that IS the
// item corpus was the one surface with no way to say "I want that". The gesture is per row and the
// door is the one every other writer uses (`useWishlist` → `addWish` → the same character-scoped
// document), so there is no second model, no second dedupe and nothing here that knows how a wish
// is stored. The pipeline above is untouched again: a wish is not a filter, so the three memos
// never see it — `wished` is read straight off the loaded document and joined to the rows in the
// TABLE, by `row.key`, which is `itemKey(name)`, which is `WishEntry.itemKey` (phase 3's seam, for
// the third time).
//
// AND SINCE JOS-343 THE GESTURE GOES BOTH WAYS, AND IT IS THE EXALTATIONS CONTROL (owner ruling
// 2026-08-13, one day after JOS-335 shipped a heart). The row's control is the donor row's — the
// same component, `features/wishlist/WishToggle.tsx` — and a second click on a row already on the
// list REMOVES the wish through `useWishlist.remove`, the Wish list tab's own deletion. Everything
// the paragraph above says is still true; what changed is that this table now writes the document
// in both directions instead of one, and `useGearWishes` is where both doors are.
//
// AND SINCE JOS-338 A ROW SAYS WHAT IT WOULD REPLACE. Phase 4 taught the table whether you OWN a
// candidate; hovering one now opens a card with the item's numbers, what is in each CELL that item
// would occupy (`useGearCompare`, over the `plannerInventory` seam — gearData.ts argues the choice),
// and how old the dump making that claim is. It is outside the three-memo pipeline for the same
// reason the wish list is: what you are wearing is not a filter. The JOS-143 law the table has
// carried since it shipped is narrowed rather than broken, and GearTable.tsx's header states how.
//
// MOUNTED HERE, AND WHAT MAKES THAT SAFE IS THE HOOK RATHER THAN THE ROUTER (JOS-346). This used
// to read: the three tabs are siblings, App renders one view at a time, so two `useWishlist` mounts
// never coexist and the remount is what re-reads a wish removed on another tab. The premise held
// and the promise did not — a per-mount copy made the refresh depend on view lifecycle and on a
// fire-and-forget write beating the next view's read. `useWishlist` holds ONE document for the
// window now, so this table's controls are reading the same object the Wish list tab edits, and
// they were correct before this view was ever rebuilt.
//
// AND SINCE JOS-302 THE FIRST TOOLBAR ROW NARROWS HARDER, in three ways the pipeline above did not
// change one line for. The CLASS picks remove rows instead of chipping them (the owner's ruling —
// gearFilter.ts `GearFilters.classes` holds the argument, GearTable.tsx holds the deleted chip's
// tombstone); the SLOT picker is a multi-select whose picks UNION; and a WEAPON TYPE picker joins
// it, unioning over the nine skills the corpus states plus the three categories that span them.
// All three are ordinary fields of `GearFilters`, so they AND with era, owned, effect, ratio and
// the thresholds exactly as everything else does — the only thing this file had to learn is that a
// third filter can now be the reason the table is empty (`emptyText`, and the pass that counts it).

import { type JSX, startTransition, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Box, Chip, Stack, Typography } from '@mui/material'
import { ITEM_UPGRADE_BASE, isAmplified, type ItemUpgradeState } from '@shared/itemUpgrade'
import type { MobTarget } from '../mobs/mobTarget'
import type { ZoneShort } from '@shared/maps'
import OutputKindLine from '../../components/OutputKindLine'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import { type Kept, kept } from '../../lib/kept'
import { useWindowedRows } from '../../lib/useWindowedRows'
import { useElementWidth } from '../../lib/useElementWidth'
import { useHistoryScroll } from '../../lib/useViewHistory'
import GearFilterBar from './GearFilterBar'
import { ShapePickers } from './GearPickers'
import GearTable, { ROW_HEIGHT } from './GearTable'
import { useWishlist } from '../wishlist/useWishlist'
import { wishFromGear } from '../wishlist/wishSearch'
import { useGearPrefs, type GearPrefs } from './useGearPrefs'
import { useTierScoring } from './useBisData'
import { modelOffHand } from '@shared/planner/tierWeights'
import { sanitizeGearForm, sanitizeGearSort, type GearFormMemory } from './areaMemory'
import { useRemembered, useRememberedSearch } from './useAreaMemory'
import { nextSort as nextColumnSort, namesUpNumbersDown } from '@shared/tableSort'
import { controlsVisible, inertFilters, keepHiddenFilters, type GearControl } from './gearPrefs'
import { columnsFor, sortWithin, type GearColumn } from './gearColumns'
import {
  useEraHidden,
  useLeftOut,
  type GearOwnershipState,
  type GearViewRow,
  useGearClasses,
  useGearCompare,
  useGearIndex,
  useGearOwnership,
  useOwnedOrLooted,
  useUpgradeState
} from './gearData'
import { equippedHaste, ownedCellText, ownershipFor, uncountedNote, type GearOwnershipMap } from './gearOwnership'
import type { OwnershipEntry } from '@shared/planner/ownership'
import { EVERY_RELEASE } from '@shared/eraView'
import { localDayOfIso, unbrokenDays } from '@shared/localDay'
import { useEraView } from '../../lib/useEraFilter'
import { useDeity } from '../character/useDeity'
import type { GearRow } from '@shared/planner/gear'
import { deityLabel } from '@shared/planner/deity'
import {
  DEFAULT_GEAR_FILTERS,
  derivedOpts,
  filterGearRows,
  gearSearchFix,
  ownedHiddenByEra,
  hiddenByDeity,
  queryOf,
  readsDerivedOpts,
  scaleAll,
  sortGearRows,
  type GearFilterDeps,
  type GearFilters,
  type GearSort,
  type GearSortKey,
  type GearSortMarks
} from './gearFilter'

/** The plus-state as one primitive, so `useDeferredValue` has something it can actually compare. */
function stateKey(state: ItemUpgradeState): string {
  return `${String(state.full)}:${String(state.fraction)}${state.amplified === true ? ':a' : ''}`
}

function parseStateKey(key: string): ItemUpgradeState {
  const [full, fraction, amp] = key.split(':')
  return { full: Number(full), fraction: Number(fraction), ...(amp === 'a' ? { amplified: true as const } : {}) }
}

/** The shared header rule (`@shared/tableSort`): flip the direction when the same column is clicked
 *  again; a new column opens on its natural end.
 *  Names read A→Z — the item's, the zone's and the mob's alike; every number reads best-first,
 *  which for WEIGHT and DELAY is still "most" — this table states what an item HAS, and inverting
 *  two columns' defaults would be a preference the user can express in one click anyway. */
const GEAR_NATURAL = namesUpNumbersDown<GearSortKey>(['name', 'zone', 'mob', 'source', 'slot', 'classes', 'owned'])
function nextSort(sort: GearSort, key: GearSortKey): GearSort {
  return nextColumnSort<GearSortKey>(sort, key, GEAR_NATURAL)
}

/** What the Wish list and Owned columns sort by: the wish list and the Owned cell's own text. */
function useSortMarks(wished: ReadonlySet<string>, map: GearOwnershipMap | null): GearSortMarks {
  return useMemo(() => ({ wished, ownedText: (row: GearRow) => (map === null ? '' : ownedCellText(ownershipFor(map, row))) }), [wished, map])
}

interface TableState {
  rows: GearViewRow[]
  columns: GearColumn[]
  /**
   * The sort actually in force — the requested one, unless the column it names is no longer drawn
   * (`sortWithin`). The table reads THIS so the lit header and the row order can never disagree.
   */
  sort: GearSort
  /** how many rows the era filter alone is holding back — only computed when the table is EMPTY */
  hiddenByEra: number
  /** …and the same question for the Owned toggle, which can hide 6,693 of 6,766 rows in one click */
  hiddenByOwned: number
  /** …and for the class picks, which since JOS-302 REMOVE rows instead of chipping them */
  hiddenByClasses: number
  /** your own (owned or looted) rows the Era menu alone keeps off the list, table empty or not (`ownedHiddenByEra`) */
  yoursHidden: number
  /** rows the deity rule alone keeps off the list, table empty or not (`hiddenByDeity`) */
  deityHidden: number
  /** the typed text and the corrected one the rows match, when the typed text matched nothing (`gearSearchFix`) */
  searchedInstead: { typed: string; text: string } | null
  /** how many rows the pipeline answered — `rows.length` once `settled`, the count line's number before */
  count: number
  /**
   * False for the mount's first paint only (the lag sweep, 2026-10-11): the shell — toolbar, count
   * line, header — commits first with no rows, and the screenful mounts in a transition one frame
   * later, so the open is two short tasks rather than one long one. The empty text waits for it.
   */
  settled: boolean
}

/** The rows the first paint draws: none (`TableState.settled`). */
const NO_ROWS: GearViewRow[] = []

/**
 * THE THREE ANSWERS OUTLIVE THE TAB (the lag sweep, owner ask 2026-10-11: no lag anywhere). A tab
 * switch unmounts this view and every `useMemo` with it, so each re-open ran all three stages
 * again for the rows it had just drawn — 116 ms on the main thread on the warm open, measured
 * against 6,899 rows. These slots keep the last answer per stage for the window (`lib/kept.ts`),
 * and the keys below say what each stage READS, which is also why a re-open with the same form,
 * the same slider and the same sort paints from the kept rows without deriving a thing.
 */
const SCALED: Kept<GearViewRow[]> = { last: null }
const FILTERED: Kept<GearViewRow[]> = { last: null }
const SORTED: Kept<GearViewRow[]> = { last: null }

/**
 * The three stages, as three kept answers (see the header, and the slots above). Split out of the
 * component so the view stays inside the function-length ceiling and so the ORDER is readable in
 * one place.
 *
 * THE COLUMNS ARE RESOLVED BEFORE THE SORT IS, and never the other way round: the derived seed
 * reads the REQUESTED sort key (asking for a ranking is asking to see the number), and the sort is
 * then confined to what came out. Reversing them would be a cycle.
 */
function useTableRows(
  rows: readonly GearViewRow[],
  state: ItemUpgradeState,
  filters: GearFilters,
  opts: {
    sort: GearSort
    deps: GearFilterDeps
    chosen: GearSortKey[] | null
    /** the identity columns hidden from the Columns picker: a sort on one falls to a drawn column */
    hidden: ReadonlySet<string>
    marks: GearSortMarks
  }
): TableState {
  const { sort, deps, chosen, hidden: hiddenCols, marks } = opts
  // The index is one array per window, the plus-state is two numbers, and the two together are the
  // whole of what a scaled row is.
  // The Amplified box is part of it at +11 (`isAmplified`): without it a tick re-drew nothing.
  const scaled = kept(SCALED, [rows, state.full, state.fraction, isAmplified(state)], () => scaleAll(rows, state))
  // The form is a fresh object per mount (read back from storage), so it keys by CONTENT; the two
  // injected verdicts key by identity, and only while the toggle that consults each one is on —
  // the owned join arrives after the first paint, and a filter that never asked it must not re-run.
  const filtered = kept(
    FILTERED,
    [scaled, JSON.stringify(filters), filters.eraOnly ? deps.eraHidden : null, deps.leftOut, filters.ownedOnly ? deps.ownedOrLooted : null, deps.deity],
    () => filterGearRows(scaled, filters, deps)
  )
  // THE TYPO-FORGIVING SEARCH (owner, 2026-12-08): only when the typed text matched nothing, the
  // same filters with its misspelt words corrected to item-name words (`gearSearchFix`).
  const fix = useMemo(() => (filtered.length > 0 ? null : gearSearchFix(scaled, filters, deps)), [filtered, scaled, filters, deps])
  const shown = fix?.rows ?? filtered
  const columns = useMemo(() => columnsFor(chosen, sort), [chosen, sort])
  const inForce = useMemo(() => sortWithin(sort, columns, hiddenCols), [sort, columns, hiddenCols])
  // The worn haste rides in `deps` beside the two injected verdicts - the same seam, for the same
  // reason: it comes off the dump. The knobs are in the key only for a column that READS them
  // (`readsDerivedOpts`): an AC sort is the same order whatever the dump says about haste.
  const derived = derivedOpts(filters, deps.ownedHaste, deps.tier)
  const knobs = readsDerivedOpts(inForce.key) ? [derived.ignoreHaste, derived.ownedHaste, derived.classes?.join(' '), derived.tier] : []
  // The Wish list and Owned sorts read the host's answers, so those join the key only under them.
  const marked = inForce.key === 'wish' ? [marks.wished] : inForce.key === 'owned' ? [marks.ownedText] : []
  const sorted = kept(SORTED, [shown, inForce.key, inForce.dir, ...knobs, ...marked], () => sortGearRows(shown, inForce, derived, marks))
  // WHY THE LIST IS EMPTY, when it is (the JOS-67 law: a filter that can hide everything must be
  // able to admit it). THREE filters can do it without the user having chosen them in the moment:
  // the era one, which is on by DEFAULT rather than by choice; the Owned one, which is one click
  // and removes 99% of the corpus by design; and — since JOS-302 — the CLASS picks, which the view
  // fills from DETECTION and which now remove rows rather than chipping them. The slot and weapon
  // pickers are deliberately NOT in this list: both are empty until somebody picks, and both wear
  // their picks as chips in the toolbar, so an empty table under them already explains itself.
  // Each costs one extra pass, and only at the moment there is nothing else to draw.
  const hidden = useMemo(() => {
    if (sorted.length > 0) return { hiddenByEra: 0, hiddenByOwned: 0, hiddenByClasses: 0 }
    const count = (over: Partial<GearFilters>, given = deps): number => filterGearRows(scaled, { ...filters, ...over }, given).length
    return {
      hiddenByEra: filters.eraOnly || deps.leftOut !== undefined ? count({ eraOnly: false }, { ...deps, leftOut: undefined }) : 0,
      hiddenByOwned: filters.ownedOnly ? count({ ownedOnly: false }) : 0,
      hiddenByClasses: filters.classes.length > 0 ? count({ classes: [] }) : 0
    }
  }, [sorted.length, scaled, filters, deps])
  // YOUR OWN ITEMS ARE NEVER HIDDEN WITHOUT A WORD (owner, 2026-12-14: "just say N items hidden by filters or
  // something"): an unticked release hides a held or looted copy too, so the count line says how many.
  const yoursHidden = useMemo(() => ownedHiddenByEra(scaled, filters, deps), [scaled, filters, deps])
  // NOTHING IS HIDDEN WITHOUT A WAY BACK (owner, 2026-12-15): the deity rule says how many it takes off, always.
  const deityHidden = useMemo(() => hiddenByDeity(scaled, filters, deps), [scaled, filters, deps])
  // The screenful mounts after the shell has painted (`TableState.settled`): a transition, so React
  // slices the row render between tasks and the commit is the rows alone. Mount-only — after it,
  // a keystroke's rows pass straight through, deferred once already by the text.
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    startTransition(() => setSettled(true))
  }, [])
  const searchedInstead = fix === null ? null : { typed: fix.typed, text: fix.text }
  return { rows: settled ? sorted : NO_ROWS, columns, sort: inForce, count: sorted.length, settled, searchedInstead, yoursHidden, deityHidden, ...hidden }
}

/**
 * The one sentence an empty table says, naming the filter responsible when there is one.
 *
 * OWNED IS NAMED FIRST when several are holding rows back, because it is the one the user just
 * clicked — and because it is the one whose effect is total rather than partial. THE CLASS LINE IS
 * LAST for the opposite reason (JOS-302): the class picks are usually the app's own detection
 * rather than a click, so naming them first would explain an empty table with something the user
 * did not do while a toggle they DID flip sits unmentioned. Same voice as the other two: the count
 * that would come back, and the control that is holding it.
 */
function emptyText(ready: boolean, refused: boolean, table: TableState, deity: string | null): string {
  if (refused) return 'This build cannot read the gear index it was served - it states a newer version.'
  if (!ready) return 'Reading the item database…'
  if (table.hiddenByOwned > 0) {
    return `Nothing here is owned or looted - ${String(table.hiddenByOwned)} items match the other filters. Ownership is read from your newest /outputfile inventory dump plus this character's loot history.`
  }
  if (table.hiddenByEra > 0) {
    return `No gear matches these filters - but ${String(table.hiddenByEra)} items are hidden by the Era filter above.`
  }
  if (table.hiddenByClasses > 0) {
    return `No gear matches these filters - but ${String(table.hiddenByClasses)} items match once the Classes picker is cleared. An item whose page states no class list is never hidden by it.`
  }
  if (table.deityHidden > 0 && deity !== null) {
    return `No gear matches these filters - but ${String(table.deityHidden)} items are hidden as not for your deity (${deityLabel(deity)}). Click the Deity chip above to show them.`
  }
  return 'No gear matches these filters.'
}

/**
 * The Owned header's own explanation: the two rules a reader of that column has to know, plus the
 * uncounted-keyring note when the player's dump actually has rows in one (`uncountedNote` — the
 * exclusion is stated over THEIR file, not as a fact about EverQuest).
 */
function ownedHint(map: GearOwnershipMap | null, uncounted: string | null): string {
  if (map === null) return ''
  const base =
    'Where your newest /outputfile inventory dump names a copy, and at what +N. Each +N is its own copy, never a total. Looted means the log saw it and the dump names none.'
  return uncounted === null ? base : `${base} ${uncounted}`
}

/** `ownedHint`, memoized on the join. (A hook of its own since 2026-09-26, purely for GearView's
 *  100-code-line ceiling — the zone options' prop tipped it over.) */
function useOwnedHint(ownership: GearOwnershipState): string {
  return useMemo(
    () => ownedHint(ownership.map, uncountedNote(ownership.payload.uncounted)),
    [ownership.map, ownership.payload.uncounted]
  )
}

/**
 * THE LINE UNDER THE TOOLBAR: how much of the index is on screen, when the data is from, when the
 * dump was, and the chips that are NOT filters — columns, controls, the drop trio and Fit columns
 * (`ShapePickers`, GearPickers.tsx since 2026-12-10).
 *
 * IT USED TO CARRY A THIRD (JOS-286's Sets toggle, with the loadout count on it), and JOS-325
 * removed it with the surface it opened. The reason the other two belong here is unchanged: both
 * toolbar rows are `nowrap` and full, and neither of these narrows the corpus.
 */
function CountLine({
  counts,
  deityNote,
  scrapedAt,
  ownership,
  prefs,
  columns,
  searchedInstead,
  scrollRef
}: {
  counts: { shown: number; total: number; yoursHidden: number }
  /** the deity rule's count and its way back (`hiddenByDeity`); null while the deity is unknown */
  deityNote: { count: number; deity: string; show: () => void } | null
  scrapedAt: string | null
  ownership: { readAt: number | null }
  prefs: GearPrefs
  columns: readonly GearColumn[]
  searchedInstead: { typed: string; text: string } | null
  /** the list box the table lives in — what Fit columns measures */
  scrollRef: React.RefObject<HTMLDivElement | null>
}): JSX.Element {
  return (
    // WRAPS (owner UI review, 2026-12-11): at 900px the line overlapped the Columns chip and broke
    // one word per line. Each piece is its own unbreakable `nowrap` item, so a narrow pane moves a
    // whole piece to the next line instead of splitting it.
    // TWO GROUPS (review 2026-12-16: at 1280 px "Fit columns" dropped alone to a second line): the facts wrap inside
    // their own box (basis 0, never under their widest piece), and the shape chips stay together on the right, so a
    // narrow pane moves the chips as one group and a middling one wraps the facts beside them.
    <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'baseline', flexWrap: 'wrap', rowGap: 0.5, mb: 0.5, flexShrink: 0 }}>
      <Stack direction="row" spacing={0.75} useFlexGap sx={{ alignItems: 'baseline', flexWrap: 'wrap', rowGap: 0.5, flex: '1 1 0' }} data-testid="gear-count-facts">
        <Typography variant="caption" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }} data-testid="gear-count">
          {counts.shown.toLocaleString()} of {counts.total.toLocaleString()} items
        </Typography>
        <HiddenByFiltersNote
          count={counts.yoursHidden}
          one="of your items"
          many="of your items"
          title="Items you own or looted that the Era chip above leaves out. Tick their expansion there to list them."
          testId="gear-yours-hidden"
          dot
        />
        {deityNote !== null && (
          <HiddenByFiltersNote
            count={deityNote.count}
            reason={`not for your deity (${deityLabel(deityNote.deity)})`}
            onShow={deityNote.show}
            title="Items whose page names other deities. The Deity chip above turns this off."
            testId="gear-deity-hidden"
            dot
          />
        )}
        {searchedInstead !== null && (
          <Typography variant="caption" sx={{ color: 'warning.main' }} data-testid="gear-searched-instead">
            · No match for "{searchedInstead.typed}"; showing results for "{searchedInstead.text}" instead
          </Typography>
        )}
        {/* WHEN the data is from, never when the index was built — the corpus's own `scrapedAt`. */}
        {scrapedAt !== null && (
          <Typography variant="caption" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
            · wiki data from {unbrokenDays(localDayOfIso(scrapedAt))}
          </Typography>
        )}
        {/* THE DUMP'S AGE, SAID ONCE, BY THE THING THAT OWNS IT (JOS-253/268). The Owned column rests
            on a file the player rewrites, and "when did they write it" / "when did we read it" is
            exactly what this line answers — so nothing in this feature restates an age, and the
            looted-not-in-dump wording points here instead of guessing. `loadedAt` is THIS window's
            own read instant, which is the fact the prop is documented to want. */}
        <Box sx={{ whiteSpace: 'nowrap', flexShrink: 0, '& *': { whiteSpace: 'nowrap' } }}>
          <OutputKindLine kind="inventory" quiet loadedAt={ownership.readAt} testId="gear-dump-line" />
        </Box>
      </Stack>

      <Stack direction="row" spacing={0.75} useFlexGap sx={{ alignItems: 'baseline', flexShrink: 0 }} data-testid="gear-shape-chips">
        <ShapePickers prefs={prefs} columns={columns} scrollRef={scrollRef} />
      </Stack>
    </Stack>
  )
}

/**
 * THE WISH JOIN (JOS-335, made a toggle by JOS-343), and every half of it is one line because the
 * seam was already there.
 *
 * `wished` is keyed on `WishEntry.itemKey`, which is `row.key`; the ADD half builds the entry
 * through `wishFromGear` — the SAME builder the wish list's own add control uses for a gear hit
 * (wishSearch.ts) — so a wish written from this table and one written from that popover are the
 * same bytes, `source: 'user'` included.
 *
 * AND THE REMOVE HALF IS `wishlist.remove`, WHICH IS NOT A SECOND DELETION (owner ruling
 * 2026-08-13). It is the identical call `WishlistView` hands its per-row remove button — one
 * `removeWish` fold over the character's document, one IPC write, one shape. A row that came off
 * here is off there the moment that tab is opened, for the reason the header states: the tabs are
 * siblings, so entering one re-reads the store.
 *
 * THE HANDLER TAKES THE ROW'S DRAWN STATE rather than consulting `wished`, and that is what keeps
 * it a STABLE callback: `add` and `remove` are stable, `wished` is a fresh Set on every edit, and a
 * handler depending on the set would re-render the whole mounted screenful on every click.
 *
 * IT IS UNDEFINED UNTIL THE DOCUMENT HAS LOADED, which is the absent-not-disabled rule arriving at
 * its one real case here (`GearTableProps.onToggleWish` argues it): before `ready` the empty list is
 * a default rather than an answer, and a control drawn unadded over an item that IS wished would be
 * the app contradicting its own store — and now it would also offer the wrong ACTION.
 *
 * A HOOK RATHER THAN FIVE LINES IN THE VIEW, for the ordinary reason: the component is at the
 * measured 100-code-line function ceiling and this is a self-contained join with one output.
 */
function useGearWishes(): {
  wished: ReadonlySet<string>
  onToggleWish?: (row: GearViewRow, wished: boolean) => void
} {
  const wishlist = useWishlist()
  const entries = wishlist.list.entries
  const wished = useMemo(() => new Set(entries.map((e) => e.itemKey)), [entries])
  const { add, remove } = wishlist
  const onToggleWish = useCallback(
    (row: GearViewRow, wasWished: boolean) => {
      if (wasWished) remove(row.key)
      else add(wishFromGear(row, Date.now()))
    },
    [add, remove]
  )
  return { wished, onToggleWish: wishlist.ready ? onToggleWish : undefined }
}

/**
 * Is anything on screen reading the derived scores? Drawn columns, or a search threshold naming
 * one — the token half is what keeps hiding the chip honest (GearFilterBarProps.hasteRelevant).
 * WHICH keys read the knobs is `gearFilter.readsDerivedOpts`'s to say, beside the dispatch that
 * makes it true — a third opts-reading key added there is counted here without a second edit. The
 * text goes through `queryOf`'s cache, so the per-render call never re-parses an unchanged query
 * (the view renders on every scroll tick).
 */
function readsDerivedScores(columns: readonly GearColumn[], text: string): boolean {
  return columns.some((c) => readsDerivedOpts(c.key)) || queryOf(text).thresholds.some((t) => readsDerivedOpts(t.key))
}

/**
 * THE HASTE THIS CHARACTER WEARS (fork ruling, kaltinril 2026-08-25: *haste should only be
 * EQUIPPED items*), read off the ownership join's equipped rows and the corpus by key — the number
 * EFF DMG and BEST credit an item's haste only above (`gearScale.GearDerivedOpts.ownedHaste`).
 * Memoized on the two inputs, both of which move only when the dump or the corpus does; the Ignore
 * haste chip stays as the explicit override for a machine with no dump to read this from.
 */
function useOwnedHaste(entries: readonly OwnershipEntry[], byKey: ReadonlyMap<string, GearRow>): number {
  return useMemo(() => equippedHaste(entries, byKey), [entries, byKey])
}

/**
 * The verdicts the pure filter cannot answer for itself (`GearFilterDeps`): era, the Era menu, ownership, the worn haste,
 * the BEST board and the deity. A hook of its own for GearView's function-length ceiling.
 */
function useFilterDeps(
  filters: GearFilters,
  visible: ReadonlySet<GearControl>,
  ownership: GearOwnershipState,
  { byKey, tier }: { byKey: ReadonlyMap<string, GearRow>; tier: GearFilterDeps['tier'] }
): GearFilterDeps & { deity: string | null } {
  const era = useEraHidden()
  // A hidden Era control filters nothing (`inertFilters`).
  const eraTab = useEraView('gear', !filters.eraOnly)
  const leftOut = useLeftOut(visible.has('era') ? eraTab : EVERY_RELEASE)
  const owned = useOwnedOrLooted(ownership.map)
  const ownedHaste = useOwnedHaste(ownership.payload.entries, byKey)
  const deity = useDeity()
  return useMemo(() => ({ ...era, leftOut, ...owned, ownedHaste, tier, deity }), [era, leftOut, owned, ownedHaste, tier, deity])
}

export interface GearViewProps {
  /**
   * Deep-link an item name into the Loot tab's drill-down (App's `openLoot`) — where the ItemWindow
   * already draws the per-item tier block. That is the per-item half of the upgrade sim: the table
   * answers "what does the whole corpus read at +N", the drill answers "and what about this one".
   */
  onOpenLoot?: (item: string) => void
  /** The Mob cell's door (App's `openMob`) — GearTable states the contract; absent means text. */
  onOpenMob?: (t: MobTarget) => void
  /** The Zone cell's door (App's `openMapZone`) — same rule, refusal argument in dropLinks.ts. */
  onOpenMapZone?: (zone: ZoneShort) => void
}

/**
 * THE BAR'S OWN `GearFilters`, REBUILT FROM THE STORED FORM.
 *
 * `GearFilters` has seven fields and only five of them belong to this key: `text` and `classes`
 * are remembered separately (different tier, and a provenance respectively) and are merged in
 * by the view, exactly as they always were. Keeping the bar's prop a whole `GearFilters` is what
 * lets `GearFilterBar` stay unchanged — it writes back a whole object and `setOwn` projects the
 * five fields worth storing out of it, which is also what stops the deferred text and the
 * detected trio from being written into a key that would only overwrite them on the next render.
 *
 * (A hook of its own since 2026-08-17, purely for GearView's 100-code-line ceiling — the drop
 * trio's door props tipped it over; every rule above is verbatim from where it stood.)
 */
function useOwnFilters(
  form: GearFormMemory,
  setForm: (next: GearFormMemory) => void,
  visible: ReadonlySet<GearControl>
): { own: GearFilters; setOwn: (f: GearFilters) => void } {
  const own = useMemo<GearFilters>(() => ({ ...DEFAULT_GEAR_FILTERS, ...form }), [form])
  // The bar is handed the INERT copy, so a hidden control's field comes back forced; it is put back
  // to the stored value before anything is written (`keepHiddenFilters`).
  const setOwn = useCallback(
    (bar: GearFilters) => {
      const { slots, weaponTypes, zones, effect, eraOnly, ownedOnly, ignoreHaste, deityOn } = keepHiddenFilters(bar, own, visible)
      setForm({ slots, weaponTypes, zones, effect, eraOnly, ownedOnly, ignoreHaste, deityOn })
    },
    [setForm, own, visible]
  )
  return { own, setOwn }
}

/** "There is more above" said out loud, for the reader the header shadow is too quiet for: the
 *  count is free arithmetic off the fixed row height, and the click is the way back to the top. */
function RowsAbove({
  scrollTop,
  scrollRef
}: {
  scrollTop: number
  scrollRef: React.RefObject<HTMLDivElement | null>
}): JSX.Element | null {
  if (scrollTop <= 0) return null
  return (
    <Chip
      size="small"
      clickable
      label={`↑ ${String(Math.floor(scrollTop / ROW_HEIGHT))} above`}
      title="Back to top"
      data-testid="gear-rows-above"
      onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
      sx={{ position: 'absolute', top: 40, left: '50%', transform: 'translateX(-50%)', zIndex: 3 }}
    />
  )
}

export default function GearView({ onOpenLoot, onOpenMob, onOpenMapZone }: GearViewProps = {}): JSX.Element {
  const { rows, zones, ready, refused, scrapedAt } = useGearIndex()
  const classes = useGearClasses()
  const upgrade = useUpgradeState()
  const ownership = useGearOwnership()
  // JOS-335. The wish list, mounted here so a search row can write to it and so every row knows
  // whether it is already wanted — see the header for why one mount is the whole story.
  const wishes = useGearWishes()
  // JOS-297. A view unmounts on every tab switch, so both choices are localStorage-backed.
  const prefs = useGearPrefs()
  // JOS-329, and the same law one level up: EVERY field of this form outlives the tab now. The five
  // structural filters and the sort are on the RESTART tier, the search box is on the SESSION tier
  // — `areaMemory.ts` states the rule and owns both sanitizers.
  const [form, setForm] = useRemembered<GearFormMemory>('eq.gear.filters', sanitizeGearForm, 'gear')
  const [text, setText] = useRememberedSearch('eq.gear.search', 'gear')
  const [sort, setSort] = useRemembered<GearSort>('eq.gear.sort', sanitizeGearSort, 'gear')
  const scrollRef = useRef<HTMLDivElement>(null)

  // The bar's own five stored fields — rebuilt and projected by `useOwnFilters` (its header
  // carries the argument, verbatim from when the pair lived inline here).
  const visible = useMemo(() => controlsVisible(prefs.controls), [prefs.controls])
  const { own, setOwn } = useOwnFilters(form, setForm, visible)

  // Both deferrals, and nothing else deferred: the two controls whose every movement re-derives
  // six thousand rows (see the header).
  const deferredText = useDeferredValue(text)
  const deferredState = useDeferredValue(stateKey(upgrade.state))
  // NO SLIDER, NO SIMULATION: the corpus reads at base when the control that moves it is hidden.
  const state = useMemo(
    () => (visible.has('upgrade') ? parseStateKey(deferredState) : ITEM_UPGRADE_BASE),
    [deferredState, visible]
  )

  // The class trio lives in its own hook (it FOLLOWS detection until pinned), so it is merged in
  // here rather than stored twice — one answer to "which classes", however it was arrived at.
  // `inertFilters` is LAST, so a hidden control's field cannot survive into the filter memo.
  const filters = useMemo(
    () => inertFilters({ ...own, text: deferredText, classes: classes.classes }, visible),
    [own, deferredText, classes.classes, visible]
  )
  // JOS-338. The hover card's data, and it is deliberately OUTSIDE the three-memo pipeline below:
  // what you are wearing is not a filter, not a sort and not a scale, so no keystroke and no slider
  // tick can reach it. It takes the UNSCALED corpus (the card joins an equipped item by key and
  // scales it at ITS OWN `+N`) and the state IN FORCE, which is what lets the card admit that its
  // item half is a simulation while the equipped half is a fact off the player's dump.
  // BEST reads the Best in slot tab's board (useBisData.ts), the same answer that tab ranks by; the hover's
  // Both hands row reads that board's off hand (classes, level, Ambidexterity, logged skills).
  const tier = useTierScoring(rows, classes.classes)
  const offHand = useMemo(() => modelOffHand(tier.model), [tier.model])
  const compare = useGearCompare(rows, state, offHand)
  // The two injected verdicts the pure filter cannot answer for itself, plus the haste this
  // character WEARS (the scores credit an item's haste only above it - `useOwnedHaste`), merged
  // into one stable object so `filterGearRows`' memo re-runs when any MOVES and never merely
  // because it rendered.
  const deps = useFilterDeps(filters, visible, ownership, { byKey: compare.byKey, tier })
  const deity = deps.deity
  const marks = useSortMarks(wishes.wished, ownership.map)
  const shape = { chosen: prefs.columns, hidden: prefs.hiddenSet }
  const table = useTableRows(rows, state, filters, { sort, deps, ...shape, marks })
  const win = useWindowedRows({ count: table.rows.length, rowHeight: ROW_HEIGHT, scrollRef })
  const paneWidth = useElementWidth(scrollRef)
  // The form is remembered for the session (useAreaMemory); where the table stood rides the history
  // entry a link leaves (lib/viewHistory.ts), so Back from an item's Loot page finds the same row.
  useHistoryScroll('gear', 'scroll', scrollRef, table.settled)
  const hint = useOwnedHint(ownership)
  // STABLE while the sort is, so `GearHead`'s memo holds across scroll ticks — an inline arrow
  // would hand the header a fresh identity every frame. The base is the sort IN FORCE, not the
  // requested one: after a picker removed the sorted column, clicking the header that took over
  // must FLIP it rather than re-open it.
  const onSort = useCallback((key: GearSortKey) => setSort(nextSort(table.sort, key)), [table.sort, setSort])

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }} data-testid="gear-view">
      <GearFilterBar
        filters={filters}
        setFilters={setOwn}
        text={text}
        setText={setText}
        classes={classes}
        zoneOptions={zones}
        upgrade={upgrade}
        visible={visible}
        hasteRelevant={readsDerivedScores(table.columns, deferredText)}
        deity={deity}
      />

      <CountLine
        counts={{ shown: table.count, total: rows.length, yoursHidden: table.yoursHidden }}
        deityNote={deity === null ? null : { count: table.deityHidden, deity, show: () => setOwn({ ...own, deityOn: false }) }}
        scrapedAt={scrapedAt}
        ownership={ownership}
        prefs={prefs}
        columns={table.columns}
        searchedInstead={table.searchedInstead}
        scrollRef={scrollRef}
      />

      {/* THE TABLE IS THE WHOLE BODY NOW. Until JOS-325 this was a `nowrap` ROW — the list on the
          left, the sets pane as a fixed column on the right — and with the pane retired the row has
          nothing left to lay out. What survives is the part that was never about the pane: the list
          is its own bounded scroller, so a filter that matches 6,766 rows grows this box's scroll
          height and never the page (the standing UI law, measured in gear.e2e.mts).
          The relative WRAPPER exists for the one overlay below it: the "rows above" chip floats
          over the scroller without living inside it, where a sticky would fight the horizontal
          scroll the pixel layout is allowed to have (fork decision, kaltinril 2026-09-04). */}
      <Box sx={{ position: 'relative', display: 'flex', flexGrow: 1, minHeight: 0 }}>
      <Box
        ref={scrollRef}
        data-testid="gear-list"
        sx={{
          flexGrow: 1,
          minWidth: 0,
          minHeight: 0,
          overflow: 'auto',
          border: 1,
          borderColor: 'divider',
          borderRadius: 1
        }}
      >
        <GearTable
          rows={table.rows}
          columns={table.columns}
          win={win}
          sort={table.sort}
          ownership={ownership.map}
          ownedHint={hint}
          onSort={onSort}
          onOpenLoot={onOpenLoot}
          // The drop trio's doors (fork decision, kaltinril 2026-08-17): a Mob cell opens the mob's page, a Zone
          // cell opens that zone's map. Threaded from App's router like `onOpenLoot` above.
          onOpenMob={onOpenMob}
          onOpenMapZone={onOpenMapZone}
          // JOS-335, JOS-343 — the per-row wish gesture (add, and click again to remove) and the
          // added state it reads. UNDEFINED until the document has loaded (`useGearWishes`), which
          // is what draws no control at all rather than one lying about what is already on the list.
          onToggleWish={wishes.onToggleWish}
          wished={wishes.wished}
          // The dragged column widths (2026-08-15) — a view choice like the columns themselves.
          widths={prefs.widths}
          onWidths={prefs.setWidths}
          // The derived-score knobs (2026-08-15): the drawn EFF DMG / BEST cells read the same
          // options the sort just ranked by — the haste opt-out, the worn haste AND the class
          // picks, so a casting stat nobody picked can use scores nothing (the 1000-INT-warrior case).
          derived={derivedOpts(filters, deps.ownedHaste, deps.tier)}
          hidden={prefs.hiddenSet}
          paneWidth={paneWidth}
          // JOS-338 — hovering a row opens the comparison card. Passed always: the card is useful
          // with no dump at all (the item half plus the command that fills the other half), and
          // `GearCompareData.ready` is what keeps it from claiming anything before the first read.
          compare={compare}
        />
        {table.settled && table.rows.length === 0 && (
          <Typography variant="body2" data-testid="gear-empty" sx={{ color: 'text.secondary', p: 2 }}>
            {emptyText(ready, refused, table, deity)}
          </Typography>
        )}
      </Box>
      <RowsAbove scrollTop={win.scrollTop} scrollRef={scrollRef} />
      </Box>
    </Box>
  )
}
