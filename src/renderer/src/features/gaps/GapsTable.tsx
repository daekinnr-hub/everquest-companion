// The Gaps tab's table: one row per unknown name, most mentioned first until a header is clicked
// (every column sorts; the order itself is `sortGaps`, shared/gaps.ts). A click opens the row's details in a pane ABOVE the table (GapDetailsPanel), as the
// Bazaar's picked panel sits above its list; a second click closes it.
//
// WINDOWED THE LOOT LEDGER'S WAY (owner ask, 2026-10-11: no lag anywhere). A domain can fill its
// 500-row cap, and an unwindowed table of memo-less rows is the shape that read 293 ms a keystroke
// at that size elsewhere. So `useWindowedRows` mounts a screenful plus overscan between two pad
// rows, every row is a fixed height with its cells on one line, and the row component is memoized
// on stable props: the row, whether it is the open one, its verdict, and one `onToggle(name)`
// callback. The details pane lives OUTSIDE the window, so an open row never changes a row's height.
//
// FIXED LAYOUT (Malkil, 2026-10-20: the list "rapidly flashes between two spots on the scrollbar").
// An auto-layout table sizes its columns from the widest cell it can SEE, and a windowed table only
// sees a screenful. Scrolling a row with a long name cell (a "Probably ..." caption) into the
// overscan widened the table past its box, the horizontal scrollbar that appeared shortened the
// viewport, the shorter window dropped that row again, the scrollbar went, and the two layouts
// swapped every frame. `tableLayout: fixed` takes the widths from the header alone (`HEADERS`), as
// the Loot ledger and Gear tables do, every cell clips to one line, and a narrow window scrolls
// sideways against a stated `minWidth` that no row can change. THE WIDTHS ARE THE CONTENT'S (owner,
// 2026-12-12, "just allow things to increase to maximums if they need to"): each column fits its header
// and its widest cell over EVERY row of the domain, not the screenful (`lib/columnFit.ts`), up to its
// kind's max, so they still cannot move as the window scrolls.
//
// ONE SCROLLER (owner feedback, 2026-10-12: "no scroll bar inside scroll bar"). The scroll box is
// the page's only scroller: it grows to the room the view's column leaves (`flexGrow: 1`) and may
// shrink below its content (`minHeight: 0`), exactly as the Loot ledger bounds its box, instead of
// a viewport-arithmetic cap that left the page scrolling beside it. The pane above it caps its own
// height modestly so the list keeps room on a short screen.

import { type JSX, type ReactNode, memo, useCallback, useMemo, useRef } from 'react'
import { Box, Button, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, TableSortLabel, Typography } from '@mui/material'
import {
  doneKey,
  factionOf,
  gapZone,
  mobPageOf,
  logSaysText,
  pageSaysText,
  type GapActionContext,
  type GapRow,
  type GapSort,
  type GapSortKey,
  type GapVerdict,
  type GapVerdicts
} from '@shared/gaps'
import { unfoldedEntries, type GapEntry } from '@shared/gapGroups'
import { seenByKey } from '@shared/gapsAllCharacters'
import { replaceWhy } from '@shared/gapDrops'
import { gapHeld, heldLine, heldPasted, heldWhere, type GapHeld, type HeldIndex } from '@shared/gapHeld'
import { hasWindowPart, isItemShotRow } from '@shared/itemShotKeep'
import { UPGRADED_STATS_NEED } from '@shared/wikiPage'
import { gapJob } from '@shared/gapJob'
import { needsWords } from '@shared/gapReady'
import { Tooltip } from '../../lib/Tooltip'
import { useWindowedRows } from '../../lib/useWindowedRows'
import GapActionChips from './GapActionChips'
import SeenAsChips from './SeenAsChips'
import PageFixNote from './PageFixNote'
import GapDetailsPanel from './GapDetailsPanel'
import ShotPanel from './ShotPanel'
import { useItemShots } from './itemShotsStore'
import { WithRowPicture } from './RowPicture'
import GapRowButtons from './GapRowButtons'
import MobHeadingButtons from './MobHeadingButtons'
import { GapNameCell, SuggestCaption } from './GapNameCell'
import GapRecipePanel from './GapRecipePanel'
import { HandFieldsLine } from './GapRowEdit'
import { needsRecipe } from '@shared/gapRecipe'
import { ZoneMapButton } from './ZoneMapLinks'
import { SpellFigureCell, ZONE_LABEL_FIGURES } from './SpellFigureCell'
import { figureCellText } from '@shared/gapSpellFigures'
import { GAP_JOB_LABEL } from '@shared/gapJob'
import { MUI_TABLE_METRICS, type FitColumn } from '../../lib/columnFit'
import { TABLE_WIDTH_KEYS } from '../../lib/columnResize'
import { ColumnGrip, ColumnResizeScope, useColumnWidths } from '../../lib/useColumnResize'
import { useColumnFit } from '../../lib/useColumnFit'
import { FitColGroup, fitTableSx } from '../../lib/FitColGroup'
import { SORT_ICON_SX } from '../../lib/SortHeadCell'
import { shownName } from '@shared/gapEdits'
import type { PageEraPick } from '@shared/wikiPageEra'
import { useHistoryState } from '../../lib/useViewHistory'

/** One line of small cells with a small chip: 6px padding above and below a 24px chip, plus the border. */
const ROW_HEIGHT = 37
const COLUMNS = 8
/** Every body cell: one line, clipped at its column's edge, so a cell can never widen the table. */
const CLIP = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } as const

/** A row's time without the year and seconds, the room Name needs (owner, 2026-11-21); the hover has all of it. */
const shortStamp = (s: string): string => /^\d{4}-(\d\d-\d\d \d\d:\d\d)/.exec(s)?.[1] ?? s

/** The spacer rows that reserve the full scroll height, so only a screenful of rows is mounted. */
function PadRow({ height }: { height: number }): JSX.Element | null {
  if (height <= 0) return null
  return (
    <TableRow style={{ height }}>
      <TableCell colSpan={COLUMNS} sx={{ p: 0, border: 0 }} />
    </TableRow>
  )
}

const GapTableRow = memo(function GapTableRow({
  row,
  open,
  verdict,
  onToggle,
  depth = 0,
  done = false,
  chipContext,
  work,
  held,
  need
}: {
  row: GapRow
  open: boolean
  verdict: GapVerdict
  onToggle: (name: string) => void
  /** what is left to capture, a word each; '' when the row is Ready */
  need: string
  /** marked done: shown only under "Show done", dimmed */
  done?: boolean
  chipContext?: GapActionContext
  /** the row's work buttons, as icons (GapRowButtons) */
  work: RowWork
  /** an Items row the player holds right now (shared/gapHeld.ts) */
  held?: readonly GapHeld[]
  /** grouped: 1 under a zone, 2 under a mob, bulleted and indented below its heading */
  depth?: number
}): JSX.Element {
  return (
    <TableRow hover selected={open} onClick={() => onToggle(row.name)} sx={{ cursor: 'pointer', height: ROW_HEIGHT, opacity: done ? 0.5 : 1 }} data-testid="gaps-row">
      <TableCell data-own-pad={depth > 0 ? '' : undefined} sx={{ ...CLIP, fontWeight: 600, pl: depth > 0 ? 3 + depth * 2 : undefined }}>
        <GapNameCell row={row} verdict={verdict} need={need} chipContext={chipContext} held={held} depth={depth} />
      </TableCell>
      {/* Beside the name (owner, 2026-10-19): the work buttons where the eye already is. */}
      <TableCell sx={{ ...CLIP, py: 0 }}>
        <GapRowButtons row={row} pageText={work.pageText} isDone={done} onDone={work.onDone} compact />
      </TableCell>
      <TableCell sx={{ ...CLIP, px: 1 }}>
        <SeenAsChips kinds={row.kinds} />
      </TableCell>
      {/* A Spell figures row has no zone: the cell says what the page should say instead (SpellFigureCell). */}
      {row.figureFix === undefined ? <TableCell sx={{ ...CLIP, color: 'text.secondary' }} title={gapZone(row)}>{gapZone(row)}</TableCell> : <SpellFigureCell fix={row.figureFix} />}
      <TableCell align="right" sx={CLIP}>{row.count.toLocaleString()}</TableCell>
      <TableCell sx={{ ...CLIP, color: 'text.secondary' }} title={row.first}>{shortStamp(row.first)}</TableCell>
      <TableCell sx={{ ...CLIP, color: 'text.secondary' }} title={row.last}>{shortStamp(row.last)}</TableCell>
      <TableCell sx={CLIP}>
        <GapActionChips row={row} verdict={verdict} ctx={chipContext} />
      </TableCell>
    </TableRow>
  )
})

/** What a row's icon buttons need; one stable object, so the memoized rows stay memoized. */
interface RowWork {
  pageText: (row: GapRow) => string
  onDone: (row: GapRow) => void
}

/** What the open row's pane does beyond showing it: its page text and era, what is still needed, its Done mark. */
interface PaneActions {
  pageText: (row: GapRow) => string
  /** the era banner Copy writes and what it stands on (shared/wikiPageEra.ts) */
  pageEra?: (row: GapRow) => PageEraPick | undefined
  needed: (row: GapRow) => string[]
  done: ReadonlySet<string>
  onDone: (row: GapRow) => void
  /** add a "may be a player" name to the permanent players list */
  onPlayer: (name: string) => void
  /** All characters: who saw each row */
  seenBy?: ReadonlyMap<string, readonly string[]>
  /** what the player holds right now, for an Items row's held line */
  holding: HeldIndex
}

/**
 * The hide button's words: a possible player, or any other Mobs row as a pet (owner, 2026-10-24: "mark a mob as
 * a pet ... maybe i just use that same button"); both hide the name for good the same way.
 */
function hideWords(row: GapRow): { label: string; tip: string } | undefined {
  if (row.maybePlayer === true) return { label: 'Mark as player', tip: 'Hides this name for good; one-word names you only hailed may be players.' }
  if (row.domain === 'mob') return { label: 'Mark as pet', tip: 'Hides this name for good: a pet, not a mob that needs a page.' }
  return undefined
}

/** The open row's details, above the list: capped so the list keeps room on a short screen. */
function DetailsPane({ row, actions }: { row: GapRow; actions: PaneActions }): JSX.Element {
  const isDone = actions.done.has(doneKey(row))
  // A pasted window: the card's own lines say what it still needs (ShotNotes.tsx), so the held line
  // says only where the copies are and "Still needed" drops the +0 stats (owner, 2026-12-13).
  const shot = useItemShots()[row.name]
  const pasted = isItemShotRow(row) && hasWindowPart(shot)
  const needed = actions.needed(row).filter((n) => !(pasted && n === UPGRADED_STATS_NEED))
  const seen = actions.seenBy?.get(seenByKey(row))
  const held = gapHeld(row, actions.holding)
  const hide = hideWords(row)
  return (
    <Paper variant="outlined" sx={{ px: 1.5, py: 0.5, flexShrink: 0, maxHeight: '40vh', overflow: 'auto' }} data-testid="gaps-details-pane">
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <Typography variant="subtitle2">{shownName(row)}</Typography>
        <GapRowButtons row={row} pageText={actions.pageText} pageEra={actions.pageEra} isDone={isDone} onDone={actions.onDone} />
        {hide !== undefined && (
          <Tooltip title={hide.tip}>
            <Button size="small" color="warning" onClick={() => actions.onPlayer(row.name)} data-testid="gaps-mark-player">
              {hide.label}
            </Button>
          </Tooltip>
        )}
      </Stack>
      {/* The text, and the row's picture beside it when wide, under it when narrow (RowPicture.tsx). */}
      <WithRowPicture row={row}>
        {seen !== undefined && (
          <Typography variant="caption" sx={{ color: 'text.secondary' }} component="div" data-testid="gaps-seen-by">
            Seen by: {seen.join(', ')}.
          </Typography>
        )}
        <Typography variant="caption" sx={{ color: 'text.secondary' }} component="div" data-testid="gaps-seen-as">
          Seen as: {row.kinds.join(', ')}.
        </Typography>
        {held.map((h) => (
          <Typography key={h.who ?? ''} variant="body2" sx={{ color: 'success.main' }} component="div" data-testid="gaps-held-line">
            {gapJob(row) === 'update' ? heldWhere(h) : pasted ? heldPasted(h) : heldLine(h)}
          </Typography>
        ))}
        {row.suggest !== undefined && (
          <Typography variant="body2" sx={{ color: 'text.secondary' }} component="div" data-testid="gaps-suggest-line">
            <SuggestCaption s={row.suggest} />
          </Typography>
        )}
        {row.noPage === true && (
          <PageFixNote testId="gaps-no-page-line">
            No page for {mobPageOf(row)} in the wiki data: check the wiki first.
          </PageFixNote>
        )}
        {row.fix !== undefined && (
          <PageFixNote testId="gaps-fix-line">
            The page lists it as {pageSaysText(row.pageSays ?? '')}; your log: {logSaysText(row)}.
          </PageFixNote>
        )}
        {row.replaces !== undefined && (
          <PageFixNote testId="gaps-replace-line">
            {replaceWhy(factionOf(row), row.replaces.lines)}
          </PageFixNote>
        )}
        {row.pageImage !== undefined && (
          <PageFixNote testId="gaps-page-image-line">
            The page&apos;s imagefilename says {row.pageImage}, not {row.image}: the page may need fixing.
          </PageFixNote>
        )}
        <HandFieldsLine row={row} />
        {needed.length > 0 && (
          <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="gaps-needed">
            Still needed for the page: {needed.join(', ')}.
          </Typography>
        )}
        <ShotPanel row={row} />
        {needsRecipe(row) && <GapRecipePanel key={doneKey(row)} row={row} />}
        <GapDetailsPanel row={row} />
      </WithRowPicture>
    </Paper>
  )
}

/**
 * The table's columns: header text, the sort key, which side the cell aligns to (see FIXED LAYOUT above).
 * Their widths are `GAP_FIT`'s; Name takes what the others leave.
 */
const HEADERS: readonly (readonly [string, GapSortKey, 'left' | 'right'])[] = [
  ['Name', 'name', 'left'],
  ['Seen as', 'kinds', 'left'],
  ['Zone', 'zone', 'left'],
  ['Times', 'count', 'right'],
  ['First', 'first', 'left'],
  ['Last', 'last', 'left'],
  ['To do', 'todo', 'left']
]
/** The columns in draw order: Work sits right after Name. */
const GAP_IDS = ['name', 'work', 'kinds', 'zone', 'count', 'first', 'last', 'todo'] as const
/** Four 24 px icon buttons. */
const WORK_PX = 104
/** A small clickable chip (MUI's, 13 px) beside the name or in a cell: its padding, border and gap. */
const chip = (text: string): { text: string; size: number; pad: number } => ({ text, size: 13, pad: 30 })
/** What each column draws, for its fit: the name line leads with its job chip (the widest one's room) and Ready. */
const rowFit = (figures: boolean): readonly FitColumn<GapRow>[] => [
  { id: 'name', label: 'Name', kind: 'name', sortable: true, max: 420, weight: 600, cell: (r) => [chip(GAP_JOB_LABEL.update), chip('Ready'), { text: shownName(r) }] },
  { id: 'work', label: 'Work', kind: 'control', sortable: true, extra: WORK_PX },
  { id: 'kinds', label: 'Seen as', kind: 'chip', sortable: true, pad: 16, cell: (r) => r.kinds.map(chip) },
  figures
    ? { id: 'zone', label: ZONE_LABEL_FIGURES, kind: 'text', sortable: true, max: 320, cell: (r) => (r.figureFix === undefined ? gapZone(r) : figureCellText(r.figureFix)) }
    : { id: 'zone', label: 'Zone', kind: 'place', sortable: true, cell: (r) => gapZone(r) },
  { id: 'count', label: 'Times', kind: 'number', sortable: true, cell: (r) => r.count.toLocaleString() },
  { id: 'first', label: 'First', kind: 'number', sortable: true, cell: (r) => shortStamp(r.first) },
  { id: 'last', label: 'Last', kind: 'number', sortable: true, cell: (r) => shortStamp(r.last) },
  // the action chips are the verdict's (GapActionChips): room for two
  { id: 'todo', label: 'To do', kind: 'chip', sortable: true, cell: () => [chip('Copy page'), chip('Open')] }
]
/** The same over the table's entries: a group heading spans the row and sets no column. */
const gapFit = (figures: boolean): readonly FitColumn<GapEntry>[] =>
  rowFit(figures).map(({ cell, ...c }) => ({ ...c, ...(cell === undefined ? {} : { cell: (e: GapEntry) => (e.kind === 'row' ? cell(e.row) : '') }) }))
const GAP_FIT = gapFit(false)
const FIGURE_FIT = gapFit(true)

/** Every header sorts (owner asks, 2026-10-13 and, for Zone, 2026-10-17): a click picks the column, a second flips it. */
function SortHeader({ sort, onSort, nameLead, figures }: { sort: GapSort; onSort: (key: GapSortKey) => void; nameLead?: ReactNode; figures: boolean }): JSX.Element {
  return (
    <TableHead>
      <TableRow>
        {HEADERS.map(([label, key, align], i) => [
          <TableCell key={key} align={align} sortDirection={sort.key === key ? sort.dir : false} sx={{ whiteSpace: 'nowrap' }}>
            {i === 0 && nameLead}
            <TableSortLabel
              sx={SORT_ICON_SX}
              active={sort.key === key}
              direction={sort.key === key ? sort.dir : 'asc'}
              onClick={() => {
                onSort(key)
              }}
              data-testid={`gaps-sort-${key}`}
            >
              {figures && key === 'zone' ? ZONE_LABEL_FIGURES : label}
            </TableSortLabel>
            <ColumnGrip col={key} />
          </TableCell>,
          // The Work column sits right after Name, as the row's buttons do; it sorts by the Done mark.
          i === 0 ? (
            <TableCell key="work" sortDirection={sort.key === 'work' ? sort.dir : false} sx={{ whiteSpace: 'nowrap' }}>
              <TableSortLabel sx={SORT_ICON_SX} active={sort.key === 'work'} direction={sort.key === 'work' ? sort.dir : 'asc'} onClick={() => onSort('work')} data-testid="gaps-sort-work">
                Work
              </TableSortLabel>
              <ColumnGrip col="work" />
            </TableCell>
          ) : null
        ])}
      </TableRow>
    </TableHead>
  )
}

/** What a mob heading's buttons need (MobHeadingButtons): the page text, the Done marks and their setter. */
interface HeadingWork {
  pageText: (row: GapRow) => string
  done: ReadonlySet<string>
  onDoneAll: (rows: readonly GapRow[], on: boolean) => void
}

/** A zone or mob heading of the grouped list (shared/gapGroups.ts), one row high like the rest; a
 *  click folds what is under it (owner ask, 2026-10-18). A mob heading carries its work buttons:
 *  copy all its page lines, search, edit, Done for all (MobHeadingButtons). */
function GroupRow({
  entry,
  folded,
  onFold,
  work
}: {
  entry: Exclude<GapEntry, { kind: 'row' }>
  folded: boolean
  onFold: (key: string) => void
  work: HeadingWork
}): JSX.Element {
  const zone = entry.kind === 'zone'
  return (
    <TableRow
      onClick={() => onFold(entry.key)}
      sx={{ height: ROW_HEIGHT, cursor: 'pointer', bgcolor: zone ? 'action.selected' : 'action.hover' }}
      data-testid={`gaps-group-${entry.kind}`}
    >
      <TableCell colSpan={COLUMNS} data-own-pad="" sx={{ ...CLIP, fontWeight: zone ? 700 : 600, pl: zone ? 1 : 4 }}>
        <Box component="span" sx={{ color: 'text.secondary', mr: 1 }}>
          {folded ? '▸' : '▾'}
        </Box>
        {zone ? entry.zone : entry.mob}
        <Typography component="span" variant="caption" sx={{ color: 'text.secondary', ml: 1 }}>
          {entry.n} missing
        </Typography>
        {zone && <ZoneMapButton zone={entry.zone} />}
        {entry.kind === 'mob' && <MobHeadingButtons mob={entry.mob} rows={entry.rows} pageText={work.pageText} done={work.done} onDoneAll={work.onDoneAll} />}
      </TableCell>
    </TableRow>
  )
}

export default function GapsTable({
  entries,
  verdicts,
  sort,
  onSort,
  pageText,
  pageEra,
  needed,
  done,
  onDone,
  onDoneAll,
  onPlayer,
  holding,
  chipContext,
  seenBy,
  hiddenByFilter = false,
  folded,
  onFold,
  nameLead
}: {
  /** the rows, or the grouped list with its zone and mob headings */
  entries: readonly GapEntry[]
  verdicts: GapVerdicts
  sort: GapSort
  onSort: (key: GapSortKey) => void
  /** the wiki page text for a row, for its Copy wiki page button */
  pageText: (row: GapRow) => string
  /** the era banner that text carries and what it stands on, for the open row's Classic / Kunark choice */
  pageEra?: (row: GapRow) => PageEraPick | undefined
  /** the page fields still open for a row; none means Ready (shared/gapReady.ts) */
  needed: (row: GapRow) => string[]
  /** the rows marked done, and the mark's toggle */
  done: ReadonlySet<string>
  onDone: (row: GapRow) => void
  /** every row under a mob heading marked done, or cleared */
  onDoneAll: (rows: readonly GapRow[], on: boolean) => void
  onPlayer: (name: string) => void
  /** what the player holds right now (shared/gapHeld.ts): a chip on the row, a line in its details */
  holding: HeldIndex
  /** what the chips may say beyond the row (the data date, which names are mobs) */
  chipContext: GapActionContext
  /** the domain HAS unknown names, so an empty list means the search or zone filter hid them */
  hiddenByFilter?: boolean
  /** All characters: who saw each row, named in its details */
  seenBy?: ReadonlyMap<string, readonly string[]>
  /** the folded headings' keys, held by the view so its Collapse all and Expand all reach them */
  folded: ReadonlySet<string>
  onFold: (key: string) => void
  /** before the Name header's label: the grouped list's fold-all and order controls */
  nameLead?: ReactNode
}): JSX.Element {
  // the open row rides the history entry a link leaves (lib/viewHistory.ts)
  const [open, setOpen] = useHistoryState<string | null>('gaps', 'open', null)
  const onToggle = useCallback((name: string) => setOpen((cur) => (cur === name ? null : name)), [setOpen])
  const shown = useMemo(() => unfoldedEntries(entries, folded), [entries, folded])
  // THE PAGE TEXT IS READ THROUGH A REF (the 2026-11-06 renderer pass): `pageText` is rebuilt on
  // every loot and kill push (it closes over both ledgers), and as a prop it re-rendered every
  // mounted row, its buttons and its chips per push. It is only ever CALLED on a click, so the rows
  // get one function for the life of the table that reads the current one when pressed.
  const pageTextRef = useRef(pageText)
  pageTextRef.current = pageText
  const work = useMemo<RowWork>(() => ({ pageText: (row) => pageTextRef.current(row), onDone }), [onDone])
  const headingWork = useMemo<HeadingWork>(() => ({ pageText: work.pageText, done, onDoneAll }), [work, done, onDoneAll])
  const scrollRef = useRef<HTMLDivElement>(null)
  const win = useWindowedRows({ count: shown.length, rowHeight: ROW_HEIGHT, scrollRef })
  const figures = entries[0]?.kind === 'row' && entries[0].row.domain === 'figure'
  const widths = useColumnWidths(TABLE_WIDTH_KEYS.gaps)
  const fitCols = figures ? FIGURE_FIT : GAP_FIT
  const fit = useColumnFit(fitCols, entries, MUI_TABLE_METRICS, widths.user)
  if (entries.length === 0) {
    return (
      <Typography variant="body2" sx={{ color: 'text.secondary', py: 2 }} data-testid="gaps-empty">
        {hiddenByFilter
          ? 'No unknown names match the search or the filters.'
          : "Nothing here: every name the log mentioned in this domain is in the app's data."}
      </Typography>
    )
  }
  const opened = open === null ? undefined : entries.find((e) => e.kind === 'row' && e.row.name === open)
  const openedRow = opened?.kind === 'row' ? opened.row : undefined
  return (
    <Stack spacing={1.5} sx={{ flexGrow: 1, minHeight: 0 }}>
      {openedRow !== undefined && <DetailsPane row={openedRow} actions={{ pageText, pageEra, needed, done, onDone, onPlayer, seenBy, holding }} />}
      <Box ref={scrollRef} sx={{ flexGrow: 1, minHeight: 0, overflow: 'auto', overscrollBehavior: 'contain' }} data-testid="gaps-scroll">
        <ColumnResizeScope widths={widths} cols={fitCols} ids={GAP_IDS} flex="name" fit={fit} testId="gaps">
          <Table size="small" stickyHeader sx={fitTableSx(fit)} data-testid="gaps-table">
            <FitColGroup ids={GAP_IDS} fit={fit} flex="name" />
            <SortHeader sort={sort} onSort={onSort} nameLead={nameLead} figures={figures} />
            <TableBody>
              <PadRow height={win.topPad} />
              {shown.slice(win.start, win.end).map((e) =>
                e.kind === 'row' ? (
                  <GapTableRow key={e.key} row={e.row} open={open === e.row.name} verdict={verdicts[e.row.name] ?? 'unchecked'} onToggle={onToggle} depth={e.depth} done={done.has(doneKey(e.row))} chipContext={chipContext} work={work} held={gapHeld(e.row, holding)} need={needsWords(needed(e.row))} />
                ) : (
                  <GroupRow key={e.key} entry={e} folded={folded.has(e.key)} onFold={onFold} work={headingWork} />
                )
              )}
              <PadRow height={win.bottomPad} />
            </TableBody>
          </Table>
        </ColumnResizeScope>
      </Box>
    </Stack>
  )
}
