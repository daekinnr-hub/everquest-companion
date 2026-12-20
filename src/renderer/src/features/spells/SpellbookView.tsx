// spells/SpellbookView.tsx — THE CORPUS, BROWSABLE (docs/plans/spell-upgrades-and-loadout.md §4.1).
//
// The owner's ask, verbatim (2026-09-10): *"allow spells to be looked at, because right now spells
// and exaltations don't really tell me WHAT it does, it just says the name of the spell which isn't
// helpful on how much stats or what it does."*
//
// ── WHAT THIS IS NOT ──────────────────────────────────────────────────────────────────────────
//
// It is not the Leveling tab's best-spells readout and it deliberately does not rank. That surface
// answers "of everything I own, what should I be casting", over your loadout's slice, on damage and
// healing. This one is the CORPUS: every spell any class gains, filterable, with what it grants and
// what a mote tier buys beside each row. `shared/spellbook.ts`'s header sets the two side by side.
//
// ── NOTHING HERE FILTERS OR SORTS (ruling 4) ──────────────────────────────────────────────────
//
// `spellbookRows` does all of it, in `src/shared`, and this file maps its answer to rows. That is
// not a formality: the sort's null rule (an absent figure trails in BOTH directions) and the
// empty-filter reading (an untouched picker filters nothing) are decisions with tests on them, and
// a component that re-derived either would be a second opinion nobody could see.
//
// ============================================================================
// IT IS THE GEAR TAB'S TABLE NOW, AND THAT IS ONE FIX FOR TWO COMPLAINTS
// ============================================================================
// The owner, 2026-09-10: *"spellbook takes a long time to load for some reason why?"* and *"the
// tabs look like crap compared to the gear tab, why are you not reusing controls"*. One cause.
//
// THIS FILE USED TO CAP THE DRAW AT 200 ROWS AND HANG A MUI TOOLTIP ON NEARLY EVERY CELL - five on
// the payoff column alone, plus the name card and the grants line, which is about 1,400 poppers
// mounted synchronously before the first paint. `GearTable.tsx` has carried the rule against
// exactly that since JOS-143 (*"NO MUI TOOLTIP ANYWHERE... these are dense rows under a toolbar
// full of selects and a slider"*), and it draws 6,766 rows without a cap because it WINDOWS them.
//
// So this is the same shape now, for the same reasons and under the same contract:
//   * `useWindowedRows` over the whole result, so the DOM holds a screenful whatever the filter
//     matches - and the 200-row cap, with the footer that had to apologise for it, is gone.
//   * THE FIXED-HEIGHT CONTRACT (`GearTable.tsx`'s header states it in full): every row is exactly
//     `ROW_HEIGHT` with one clipped line per cell, or the spacer arithmetic desyncs as you scroll.
//     That is why the out-of-era CHIP became a coloured name with a `title` - a chip inside a dense
//     cell is what makes a row two lines tall.
//   * AND THE SAME TYPE SIZE. Every cell here wore `variant="caption"` (0.75rem) while the Gear
//     table puts its text straight in a `TableCell`, which is 0.875rem at `size="small"` - two
//     sizes for one kind of row, three tabs apart, which is what the owner saw when he said the
//     font "seems smaller on the spells pages" and kept saying it after the first fix.
//   * NATIVE `title` FOR EVERY EXPLANATION. The one exception is the spell NAME, which keeps the
//     app's spell card for the reason the gear tab kept its compare card (JOS-338): it is the whole
//     point of this surface, it is one popper rather than one per cell, and it opens on a 250ms
//     hover intent rather than on mount.

import { type JSX, startTransition, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { SpellbookSnapshot } from '@shared/outputs/spellbook'
import { spellbookOwnedKeys, spellbookSpells } from '@shared/spellbookOwnership'
import OutputKindLine from '../../components/OutputKindLine'
import { useSpellbookDump } from '../../lib/useSpellbookDump'
import { useHistoryScroll, useFilterState } from '../../lib/useViewHistory'
import { Box, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TableSortLabel, Typography } from '@mui/material'
import { spellbookCorpus, spellbookRowsOf, type SpellbookQuery, type SpellbookRow, type SpellbookSort } from '@shared/spellbook'
import { useLevelUnlocks } from '../leveling/useLevelUnlocks'
// THE GEAR TAB'S CLASS-FILTER STATE, under this tab's own key (owner, 2026-09-10). See
// `useFollowingClasses` for why the shape is shared with Gear and the storage deliberately is not;
// `SpellClassFilter` for why the Upgrades tab shares this key (owner, 2026-10-20).
import { useSpellClasses } from './SpellClassFilter'
import { useWindowedRows } from '../../lib/useWindowedRows'
import { useModule } from '../../lib/useModule'
import { judgedVendorRowsBySpell } from '@shared/spellVendorStock'
import { SPELL_VENDORS_MODULE, type SpellVendorsSnap } from '@shared/spellVendors'
import SpellbookToolbar from './SpellbookToolbar'
import { useColumnFit } from '../../lib/useColumnFit'
import { FitColGroup, fitTableSx } from '../../lib/FitColGroup'
import { TABLE_WIDTH_KEYS } from '../../lib/columnResize'
import { ColumnGrip, ColumnResizeScope, RESET_WIDTHS_LABEL, useColumnWidths } from '../../lib/useColumnResize'
import { SORT_ICON_SX } from '../../lib/SortHeadCell'
import { useRawPref } from '../combat/useCombatPrefs'
import { toggleInOrder } from '../gear/gearPrefs'
import GearPicker from '../gear/GearPickers'
import { SPELL_ROW_HEIGHT } from './SpellsTypography'
import { UNSTATED } from './spellbookFormat'
import { SPELL_FIT, SPELL_FIT_METRICS, SpellRow } from './SpellbookRow'
import {
  SPELLBOOK_COLUMN_LABEL,
  SPELLBOOK_COLUMNS,
  SPELLBOOK_COLUMNS_KEY,
  SPELLBOOK_COLUMNS_RESET,
  DEFAULT_SPELLBOOK_COLUMNS,
  readSpellbookColumns,
  shownSpellbookColumns,
  spellbookFlexColumn,
  type SpellbookColumn,
  type SpellbookShown
} from './spellbookColumns'

/**
 * Dense row height (px) - the number the windowing hook is handed.
 *
 * IT LIVES WITH THE TYPE SCALE, not here: the area reads a size up (`SpellsTypography`) and a row
 * whose height did not follow would wrap, which desyncs the scroll offset of every row below it.
 * The two numbers are one decision, so they sit in one file.
 */
const ROW_HEIGHT = SPELL_ROW_HEIGHT

/** The rows the first paint draws: none - see `settled` in the view. */
const NO_ROWS: SpellbookRow[] = []

/** The spacer rows that reserve the full scroll height - see `useWindowedRows`. `span`: the columns drawn. */
function PadRow({ height, span }: { height: number; span: number }): JSX.Element | null {
  if (height <= 0) return null
  return (
    <TableRow style={{ height }}>
      <TableCell colSpan={span} sx={{ p: 0, border: 0 }} />
    </TableRow>
  )
}

/**
 * A COLUMN YOU CAN SORT BY, which is the Gear tab's idiom brought over (Malkil, 2026-09-10:
 * *"clicking on a column to sort like you can in the Gear tab would be nice"*).
 *
 * Every column sorts (owner, 2026-12-03: "all tabular grids need columns to be sortable always"):
 * Kind, Line and Grants by the text they show, Upgrade by how many gains it marks (`SORT_VALUE`).
 *
 * FIRST CLICK ON A NEW COLUMN PICKS THE USEFUL DIRECTION rather than always ascending: a name reads
 * A to Z, and every figure reads biggest first, because "which is the best" is the question a
 * reader clicks a damage column to ask. Clicking the column you are already on flips it.
 */
/** The columns whose first click reads ascending: the names, the level and the text columns. */
const ASCENDING_FIRST: ReadonlySet<SpellbookSort> = new Set(['name', 'level', 'kind', 'line', 'grants'])

function SortCell({
  id,
  label,
  query,
  onQuery,
  align,
  title
}: {
  id: SpellbookSort
  label: string
  query: SpellbookQuery
  onQuery: (next: SpellbookQuery) => void
  align?: 'right'
  title?: string
}): JSX.Element {
  const active = (query.sort ?? 'level') === id
  const desc = query.desc === true
  return (
    <TableCell
      align={align}
      sortDirection={active ? (desc ? 'desc' : 'asc') : false}
      title={title}
      data-testid={`spellbook-sort-${id}`}
    >
      <TableSortLabel
        sx={SORT_ICON_SX}
        active={active}
        direction={active && desc ? 'desc' : 'asc'}
        onClick={() =>
          onQuery({ ...query, sort: id, desc: active ? !desc : !ASCENDING_FIRST.has(id) })
        }
      >
        {label}
      </TableSortLabel>
      <ColumnGrip col={id} />
    </TableCell>
  )
}

const SOURCE_HEADER_TITLE =
  "Where to get it: a vendor from the wiki's spell page or one your own log saw offer or sell the scroll (seen by you, at your price), Drop only when the wiki says it drops and no vendor is known, else Unknown. A merchant seen once, and no known vendor of the spell's classes, is marked: it may be a scroll a player sold to it."

const PAYOFF_HEADER_TITLE =
  'What a mote tier buys: N numbers, T duration, M mana, C cast time, R resist. A dim letter is a gain this spell does not get.'

/** A header's alignment and hover, where it has one (the label is `SPELLBOOK_COLUMN_LABEL`). */
const HEAD: Partial<Record<SpellbookShown, { align?: 'right'; title?: string }>> = {
  line: { title: 'The spell line, which is the game\'s own stacking group: two spells on one line never both stand. Hover a row to see what it replaces.' },
  figure: { align: 'right' },
  mana: { align: 'right' },
  cast: { align: 'right' },
  duration: { align: 'right' },
  upgrade: { title: PAYOFF_HEADER_TITLE },
  source: { title: SOURCE_HEADER_TITLE }
}

/**
 * WHICH COLUMNS ARE DRAWN (spellbookColumns.ts; owner, 2026-12-17): the stored pick or the default, the fit's columns
 * for it (one identity per pick, so the fit is not worked out again per render), and the column that takes the room left.
 */
function useSpellbookColumns(): {
  chosen: SpellbookColumn[] | null
  setChosen: (next: SpellbookColumn[] | null) => void
  shown: readonly SpellbookShown[]
  fitCols: typeof SPELL_FIT
  flex: SpellbookShown
} {
  const [stored, setStored] = useRawPref(SPELLBOOK_COLUMNS_KEY)
  const chosen = useMemo(() => readSpellbookColumns(stored), [stored])
  const shown = useMemo(() => shownSpellbookColumns(chosen), [chosen])
  const fitCols = useMemo(() => SPELL_FIT.filter((c) => (shown as readonly string[]).includes(c.id)), [shown])
  const setChosen = (next: SpellbookColumn[] | null): void => setStored(next === null ? null : JSON.stringify(next))
  return { chosen, setChosen, shown, fitCols, flex: spellbookFlexColumn(shown) }
}

/** The Columns chip: the Inventory tab's picker (GearPicker), over the Spellbook's columns. Spell is always drawn. */
function ColumnsPicker({ chosen, onChange }: { chosen: SpellbookColumn[] | null; onChange: (next: SpellbookColumn[] | null) => void }): JSX.Element {
  const widths = useColumnWidths(TABLE_WIDTH_KEYS.spellbook)
  return (
    <GearPicker
      label="Columns"
      testId="spellbook-columns"
      hint="Which columns the table draws. Every one of them sorts."
      options={SPELLBOOK_COLUMNS}
      optionLabel={(c: SpellbookColumn) => SPELLBOOK_COLUMN_LABEL[c]}
      chosen={chosen}
      fallback={DEFAULT_SPELLBOOK_COLUMNS}
      resetLabel={SPELLBOOK_COLUMNS_RESET}
      toggle={(base, c) => toggleInOrder(SPELLBOOK_COLUMNS, base, c)}
      onChange={onChange}
      action={{ label: RESET_WIDTHS_LABEL, testId: 'spellbook-reset-widths', disabled: !widths.resized, onClick: widths.resetAll }}
    />
  )
}

/** Why the list is empty: the ownership chips need the book, which may be unread or not there at all. */
function noHitsText(byOwnership: boolean, book: SpellbookSnapshot | null | undefined): string {
  if (!byOwnership || book) return 'no spell matches those filters'
  return book === null ? 'No spellbook export for this character yet. Type /outputfile spellbook in game.' : 'Reading your spellbook…'
}

export default function SpellbookView(): JSX.Element {
  const data = useLevelUnlocks()
  const dump = useSpellbookDump()
  const owned = useMemo(() => spellbookOwnedKeys(dump.book), [dump.book])
  // The offers, plus a spell the game took out of play that this book has (Conjure Corpse since 2026-12-15).
  const spells = useMemo(() => spellbookSpells(data, owned), [data, owned])
  // The merchants the log saw offer or sell each scroll (`spell_vendors.rs`), judged stock or seen once
  // (`spellVendorStock.ts`) and grouped once per module move.
  const vendorSnap = useModule<SpellVendorsSnap>(SPELL_VENDORS_MODULE)
  const seen = useMemo(() => judgedVendorRowsBySpell(vendorSnap, data.spells), [vendorSnap, data.spells])
  // Mounted HERE and passed down, never inside the toolbar: two mounts of one storage key would
  // each hold their own copy and only one would re-read after the other wrote.
  const classes = useSpellClasses()
  // The form and the scroll ride the history entry a spell link leaves (lib/viewHistory.ts).
  const [query, setQuery] = useFilterState<SpellbookQuery>('spells', 'query', { sort: 'level' })
  const [tier, setTier] = useFilterState('spells', 'tier', 0)
  // THE STANDING SEARCH LAW: the controls echo instantly and the LIST follows. The gear tab's own
  // slider header states the same rule - the thumb is never waiting on a re-sort of a corpus.
  // THE CLASS FILTER IS PART OF THE QUERY, and it lives outside `query` because it is remembered
  // across restarts while the rest of the form is not. Joined here, once, so `spellbookRows` still
  // receives one whole question - the renderer composes the query, it never filters the corpus.
  const asked = useMemo<SpellbookQuery>(
    () => ({ ...query, classes: classes.classes }),
    [query, classes.classes]
  )
  const deferredQuery = useDeferredValue(asked)
  const deferredTier = useDeferredValue(tier)
  // THE CORPUS IS READ ONCE per (catalogue, tier, class picks) and a keystroke only filters and
  // orders it - `spellbookCorpus` states the split, and why the rows it hands out are shared.
  const corpus = useMemo(
    () => spellbookCorpus(spells, deferredTier, deferredQuery.classes, seen),
    [spells, deferredTier, deferredQuery.classes, seen]
  )
  const rows = useMemo(() => spellbookRowsOf(corpus, deferredQuery, owned), [corpus, deferredQuery, owned])
  // The widths are the whole corpus's, so a keystroke that narrows the list moves no column.
  const everyRow = useMemo(() => corpus.map((e) => e.row), [corpus])
  const cols = useSpellbookColumns()
  const widths = useColumnWidths(TABLE_WIDTH_KEYS.spellbook)
  const fit = useColumnFit(cols.fitCols, everyRow, SPELL_FIT_METRICS, widths.user)
  // THE SCREENFUL MOUNTS AFTER THE SHELL HAS PAINTED (the lag sweep, 2026-10-11). The open was one
  // 62-93 ms task, nearly all of it the first screenful's styling; in a transition React slices the
  // row render between tasks and the commit is the rows alone. Mount-only - afterwards a
  // keystroke's rows pass straight through, deferred once already by the query. The no-hits line
  // waits for the settled frame so the first paint cannot flash it.
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    startTransition(() => setSettled(true))
  }, [])
  const shown = settled ? rows : NO_ROWS
  const scrollRef = useRef<HTMLDivElement>(null)
  useHistoryScroll('spells', 'scroll', scrollRef, settled)
  const win = useWindowedRows({ count: shown.length, rowHeight: ROW_HEIGHT, scrollRef })
  return (
    <Stack sx={{ height: '100%', minHeight: 0 }} data-testid="spellbook-view">
      <SpellbookToolbar
        query={query}
        onQuery={setQuery}
        tier={tier}
        onTier={setTier}
        classes={classes}
        shown={rows.length}
        total={data.spells.length}
        bookKnown={owned !== null}
        columns={<ColumnsPicker chosen={cols.chosen} onChange={cols.setChosen} />}
      />
      {/* Keyed on the dump's time, so a Refresh that finds a newer file shows its age. */}
      <OutputKindLine key={dump.book?.at ?? 'none'} kind="spellbook" why="Type it in game to filter by the spells you have." quiet loadedAt={dump.readAt} onRefresh={dump.refresh} testId="spellbook-dump-line" />
      {data.spells.length === 0 ? (
        <Typography variant="body2" sx={{ color: 'text.secondary' }} data-testid="spellbook-empty">
          the spell catalogue has not loaded yet
        </Typography>
      ) : (
        <TableContainer ref={scrollRef} sx={{ flexGrow: 1, minHeight: 0 }}>
          <ColumnResizeScope widths={widths} cols={cols.fitCols} ids={cols.shown} flex={cols.flex} fit={fit} metrics={SPELL_FIT_METRICS} resetInMenu testId="spellbook">
            <Table size="small" stickyHeader sx={fitTableSx(fit)} data-testid="spellbook-table">
              <FitColGroup ids={cols.shown} fit={fit} flex={cols.flex} />
              <TableHead>
                <TableRow>
                  {cols.shown.map((c) => (
                    <SortCell key={c} id={c} label={SPELLBOOK_COLUMN_LABEL[c]} align={HEAD[c]?.align} title={HEAD[c]?.title} query={query} onQuery={setQuery} />
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                <PadRow height={win.topPad} span={cols.shown.length} />
                {shown.slice(win.start, win.end).map((r) => (
                  <SpellRow key={r.key} row={r} shown={cols.shown} />
                ))}
                <PadRow height={win.bottomPad} span={cols.shown.length} />
              </TableBody>
            </Table>
          </ColumnResizeScope>
          {settled && rows.length === 0 && (
            <Box sx={{ p: 2 }}>
              <Typography variant="body2" sx={{ color: 'text.secondary' }} data-testid="spellbook-no-hits">
                {noHitsText(query.ownership !== undefined, dump.book)}
              </Typography>
            </Box>
          )}
        </TableContainer>
      )}
    </Stack>
  )
}

export { UNSTATED }

