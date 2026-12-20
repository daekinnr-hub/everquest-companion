// gear/GearTableHead.tsx — the Gear table's HEADER ROW: the sortable header cells (every column sorts since 2026-12-03), the
// column resize handles (fork decision, kaltinril 2026-08-15) and the one row that assembles them. Split from
// GearTable.tsx when the wish column pushed that file over the repo's 400-code-line ceiling — the
// rule is to split, never to ratchet. The body rows, the windowing and the cell text stay with the
// table; everything about the HEADER lives here. What each header SAYS, its hover title and the
// narrowest its column may be are `gearHeaders.ts`'s (owner, 2026-12-10: short, centred headers that
// are never cut off), and so is the arithmetic of the double-click fit and of Fit columns; this file
// is the DOM half of both.

import { memo, useMemo, type JSX } from 'react'
import { TableCell, TableHead, TableRow, TableSortLabel, tableSortLabelClasses } from '@mui/material'
import { type CellMeasure, type GearColumnWidths } from './gearPrefs'
import {
  HEADER_PAD_PX,
  dragColumnPx,
  fitAllWidths,
  fitColumnPx,
  gripSeedWidths,
  headerLabel,
  headerTitle,
  headerMinPx,
  statedColumnPx
} from './gearHeaders'
import type { GearSort, GearSortKey } from './gearFilter'
import { ColumnResizeGrip } from '../../lib/ColumnResizeGrip'

/** BEST reads the Best in slot tab's board (plans/2026-11-24-bis-sheet.md). */
const BEST_TITLE = 'Scored by your tier list (Best in slot tab)'

/** The headers that explain themselves on hover, beyond a shortened header's full name. Owned's is live (`ownedHint`). */
const HEADER_HINT: Readonly<Partial<Record<string, string>>> = {
  wish: 'Add to or remove from the wish list',
  source: 'How you get it: EPIC (an epic quest rewards it), DROP (a mob drops it), QUEST (a quest rewards it); blank when the wiki names no road',
  zone: 'Where it drops',
  zoneLevel: "The first drop mob's stated level",
  mob: 'Who drops it',
  BIS: BEST_TITLE
}

/** The two headers an e2e names by test id (gear.e2e.mts, gearColumnSteps.mts). */
const HEADER_TEST_ID: Readonly<Partial<Record<string, string>>> = {
  owned: 'gear-owned-header',
  source: 'gear-source-header'
}

/** The seed both gestures start from: every drawn header, read off the DOM, as `gripSeedWidths`
 *  states it (the drawn width in fit mode, the stated one in pixel mode). */
function seedWidths(headRow: HTMLElement, stated: StatedWidths): GearColumnWidths {
  const rendered: Record<string, number> = {}
  for (const cell of headRow.querySelectorAll('th[data-col]')) {
    const id = cell.getAttribute('data-col')
    if (id !== null) rendered[id] = cell.getBoundingClientRect().width
  }
  return gripSeedWidths(rendered, stated.widths, stated.pixel)
}

/** What the table states its widths from: the stored map, and whether it is in pixel mode. */
interface StatedWidths {
  widths: GearColumnWidths | null
  pixel: boolean
}

/** The padding an element states on its two horizontal edges, as the browser resolved it. */
function horizontalPadding(style: CSSStyleDeclaration): number {
  return Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight)
}

/**
 * One node's CONTENT width, measured so the answer can never depend on the width the column has
 * NOW — that dependence is the whole bug this function has been through twice. The first version
 * read the cell's own `scrollWidth`, which is floored at its current width, so every double-click
 * grew the column (fork report, kaltinril 2026-08-15). The second read each CHILD's `scrollWidth`
 * plus a constant 24, and the Item cell's child is a flex Stack whose name shrinks with an
 * ellipsis rather than overflowing - a scrollWidth that never exceeds the cell, minus the cell's
 * 32px of padding, plus 24: eight pixels narrower on every double-click, forever. And an inline
 * link (the Zone and Mob cells) reports a scrollWidth of zero, so those fit to their `+N` tail.
 *
 * So the measurement is of the CONTENT ITSELF, recursively: a text node through a Range (its
 * inline boxes are laid out at full length whatever clips them, so the ellipsis is seen past); a
 * childless element - an icon, the sort arrow - by its own box; a container by the SUM of its
 * children plus the gaps between them, which is what a flex row or an inline run needs to show
 * every child unclipped (a shrunk child's right edge and its neighbour's left edge still state the
 * margin between them). The absolutely-positioned grip is skipped: it overlays padding, it does
 * not occupy. Nothing here reads the cell's width, so a second double-click lands on the same
 * number as the first.
 */
function contentWidth(node: Node): number {
  if (node.nodeType === Node.TEXT_NODE) {
    const range = document.createRange()
    range.selectNodeContents(node)
    return range.getBoundingClientRect().width
  }
  if (!(node instanceof HTMLElement) || node.getAttribute('data-testid') === 'gear-col-resize') return 0
  const style = getComputedStyle(node)
  if (style.position === 'absolute') return 0
  if (node.childNodes.length === 0) return node.getBoundingClientRect().width
  let sum = 0
  let prev: DOMRect | null = null
  for (const child of Array.from(node.childNodes)) {
    sum += contentWidth(child)
    // A gap is measured between two ELEMENT neighbours only; a text run between them is its own
    // width (the Range above) and the span it occupies must not be counted twice as a gap.
    if (!(child instanceof HTMLElement)) {
      prev = null
      continue
    }
    const box = child.getBoundingClientRect()
    if (prev !== null) sum += Math.max(0, box.left - prev.right)
    prev = box
  }
  return sum + horizontalPadding(style)
}

/** A cell as the fit reads it: what its children need, and the padding the cell states around them. */
function measureCell(cell: HTMLElement): CellMeasure {
  let content = 0
  for (const child of Array.from(cell.childNodes)) content += contentWidth(child)
  return { content, padding: horizontalPadding(getComputedStyle(cell)) }
}

/**
 * What a column's fit reads: its header and the mounted body cells, each as its content plus the
 * padding THAT cell states (a numeric cell pads 8+8, an identity cell 16+16 - a constant fits
 * neither). Only the windowed screenful is measured — that is what the user is looking at, and a
 * wider row scrolled far away can be fit again when it is on screen. The arithmetic is
 * `gearHeaders.fitColumnPx` (the widest cell, never under the header floor), pure and node-tested;
 * this is the DOM read. The header's own measure is its text alone (the sort arrow is an SVG or
 * out of flow, which `contentWidth` does not count): the floor is what pays for the arrow.
 */
function columnCells(th: HTMLTableCellElement): CellMeasure[] {
  const cells: CellMeasure[] = [measureCell(th)]
  const idx = th.cellIndex
  const table = th.closest('table')
  for (const tr of table?.querySelectorAll('tbody tr') ?? []) {
    const cell = (tr as HTMLTableRowElement).cells[idx]
    if (cell !== undefined) cells.push(measureCell(cell))
  }
  return cells
}

/**
 * FIT COLUMNS (owner, 2026-12-10): every drawn column of this table fitted at once, from the same
 * DOM read the double-click makes for one. The answer replaces the stored map whole
 * (`gearHeaders.fitAllWidths`).
 */
export function fitTableWidths(table: HTMLTableElement): GearColumnWidths {
  const columns = Array.from(table.querySelectorAll<HTMLTableCellElement>('thead th[data-col]'), (th) => ({
    id: th.getAttribute('data-col') ?? '',
    cells: columnCells(th)
  }))
  return fitAllWidths(columns.filter((c) => c.id !== ''))
}

/** The header cell a grip gesture belongs to — the `th`, its row and its column id, or null when
 *  the event landed outside one. Both gestures resolve their target through this one spelling. */
function gripTarget(e: { target: EventTarget | null }): { th: HTMLTableCellElement; headRow: HTMLElement; id: string } | null {
  const th = (e.target as HTMLElement).closest('th')
  const headRow = th?.parentElement
  const id = th?.getAttribute('data-col')
  if (!th || !headRow || id === null || id === undefined) return null
  return { th, headRow, id }
}

/**
 * THE COLUMN RESIZE HANDLE (fork decision, kaltinril 2026-08-15: *resize and have the sizes stick*), one per
 * header cell, at its right edge. The grip itself (the gesture, the look, the keys) is the app's one
 * (lib/ColumnResizeGrip.tsx, shared with every fitted table since 2026-12-17); what a move means here is Gear's own.
 *
 * THE FIRST GESTURE SNAPSHOTS EVERY COLUMN, not just the touched one: the automatic layout lets
 * the Item column take the slack, and converting one column to a stored width while the rest stay automatic would
 * reflow the whole row under the cursor mid-drag. So every gesture seeds the whole map off the DOM
 * (`seedWidths`) and the table is in stated-pixel mode from the first tick — nothing moves except
 * the edge being worked. DOUBLE-CLICK FITS THE COLUMN to its content (the second fork ask (kaltinril): stat
 * columns do not need their default room); Alt+double-click clears the map, the way back to
 * automatic. On a focused grip an arrow key moves the edge 8 px, as a drag would, and Enter fits.
 */
function ResizeHandle({
  id,
  onWidths,
  stated
}: {
  id: GearSortKey
  onWidths: (next: GearColumnWidths | null) => void
  stated: StatedWidths
}): JSX.Element {
  // Never narrower than the header (2026-12-10): a move stops at the header floor.
  const from = (grip: HTMLElement): ((dx: number) => void) | null => {
    const hit = gripTarget({ target: grip })
    if (hit === null) return null
    const seed = seedWidths(hit.headRow, stated)
    const startW = seed[hit.id] ?? 0
    return (dx) => onWidths({ ...seed, [hit.id]: dragColumnPx(hit.id, startW + dx) })
  }
  const fit = (grip: HTMLElement): void => {
    const hit = gripTarget({ target: grip })
    if (hit !== null) onWidths({ ...seedWidths(hit.headRow, stated), [hit.id]: fitColumnPx(hit.id, columnCells(hit.th)) })
  }
  return (
    <ColumnResizeGrip
      col={id}
      label={headerLabel(id)}
      testId="gear-col-resize"
      onDragStart={from}
      onStep={(grip, dx) => from(grip)?.(dx)}
      onDoubleClick={(e) => {
        if (e.altKey) onWidths(null)
        else fit(e.currentTarget)
      }}
      onReset={fit}
    />
  )
}

/**
 * THE SORT ARROW, sized so the header TEXT is centred (owner, 2026-12-10). MUI keeps every arrow in
 * the flow, invisible until hover, which would sit an unsorted label 11px left of centre - so only
 * the SORTED column draws its arrow (`hideSortIcon`), and that label and its arrow are centred as
 * one. Its 2px gap plus its 18px box is `gearHeaders.SORT_ARROW_PX`, which the header floor pays
 * for on every column, so whichever column is sorted, its arrow fits.
 */
const SORT_LABEL_SX = { [`& .${tableSortLabelClasses.icon}`]: { ml: '2px', mr: 0 } } as const

/**
 * One sortable header cell — clicking it sorts by that column, clicking again flips direction.
 *
 * CENTRED, AND NEVER CUT OFF (owner, 2026-12-10). The stat headers were right-aligned, and a label
 * wider than its column overflowed under the next sticky header ("STA" read "ST"). Every header is
 * centred now, with `HEADER_PAD_PX` a side, and no column is stated narrower than its header
 * (`gearHeaders.headerMinPx`). The words are `headerLabel`'s (FR, not SV FIRE), and a shortened
 * one says its full name on hover. No `position` stated: the table is `stickyHeader` (fork
 * decision, kaltinril 2026-09-04), whose `sticky` anchors the absolute grip.
 */
function SortHeader({
  id,
  sort,
  width,
  hint,
  onSort,
  onWidths,
  stated
}: {
  id: GearSortKey
  sort: GearSort
  width?: string
  /** the hover sentence a wordy column carries, after a shortened header's full name */
  hint?: string
  onSort: (key: GearSortKey) => void
  onWidths: (next: GearColumnWidths | null) => void
  /** the stored map and the mode, which the grip seeds from (`gripSeedWidths`) */
  stated: StatedWidths
}): JSX.Element {
  const active = sort.key === id
  return (
    <TableCell
      align="center"
      title={headerTitle(id, hint)}
      data-col={id}
      data-testid={HEADER_TEST_ID[id]}
      sx={{ ...(width === undefined ? {} : { width }), px: `${String(HEADER_PAD_PX)}px`, whiteSpace: 'nowrap' }}
    >
      <TableSortLabel
        active={active}
        direction={active ? sort.dir : 'desc'}
        data-testid={`gear-sort-${id}`}
        onClick={() => onSort(id)}
        hideSortIcon
        sx={SORT_LABEL_SX}
      >
        {headerLabel(id)}
      </TableSortLabel>
      <ResizeHandle id={id} onWidths={onWidths} stated={stated} />
    </TableCell>
  )
}

/**
 * The header row, split from the table when the wish column took the function over the measured
 * 100-line ceiling (the rule is to split, never to ratchet). It takes the host's LAYOUT and the
 * stored WIDTHS as plain values and resolves each column's width itself — in pixel mode (any stored
 * width) every column states `statedColumnPx`, the stored or fitted pixels inside the header floor
 * and the column's max; otherwise each column states its fit to its content (gearFit.ts). `memo`
 * because every prop is a stable identity or a primitive, so a scroll tick — which re-renders the
 * table for the row window — never re-renders sixteen header cells whose inputs did not move.
 *
 * THE ROSTER IS HANDED IN (`ids`, `gearColumnIds` in GearTable) rather than re-derived here, so a
 * column the user hid (2026-12-10), the drop trio and the Owned column come and go in the header
 * exactly as they do in the body. Without stored widths the item NAME states no width and takes
 * whatever the fitted columns leave (the table's floor keeps it at its own fit); in pixel mode every
 * column is stated, because the SUM is what makes the table wider than the pane.
 */
export const GearHead = memo(function GearHead({
  ids,
  sort,
  ownedHint,
  onSort,
  onWidths,
  widths,
  fit,
  scrolled
}: {
  /** every drawn column in draw order — `gearColumnIds`, memoized by the host */
  ids: readonly GearSortKey[]
  sort: GearSort
  ownedHint: string
  onSort: (key: GearSortKey) => void
  onWidths: (next: GearColumnWidths | null) => void
  /** the dragged widths, `null` until a drag stores one — any map puts the whole table in pixels */
  widths: GearColumnWidths | null
  /** every drawn column's fit to its content (gearFit.ts), by id: what a column states with no stored width */
  fit: Readonly<Record<string, number>>
  /** rows are under the sticky header (fork decision, kaltinril 2026-09-04): the shadow that says
   *  "scrolled — there is more above". A primitive, so `memo` re-renders only when it flips. */
  scrolled: boolean
}): JSX.Element {
  const pixel = widths !== null
  // One identity per (widths, pixel), so the grips' prop does not change on a scroll tick.
  const stated = useMemo(() => ({ widths, pixel }), [widths, pixel])
  return (
    <TableHead sx={{ '& th': { boxShadow: scrolled ? 3 : 'none' } }}>
      <TableRow>
        {ids.map((id) => (
          <SortHeader
            key={id}
            id={id}
            sort={sort}
            width={pixel ? `${String(statedColumnPx(id, widths, fit[id]))}px` : id === 'name' ? undefined : `${String(fit[id] ?? headerMinPx(id))}px`}
            hint={id === 'owned' ? ownedHint : HEADER_HINT[id]}
            onSort={onSort}
            onWidths={onWidths}
            stated={stated}
          />
        ))}
      </TableRow>
    </TableHead>
  )
})
