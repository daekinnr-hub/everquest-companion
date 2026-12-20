// leveling/guide/GuideHeatmap.tsx — zones down the side, level ranges across, each range's winner
// filled solid with a star and a glow, and the zones that win any range named in gold (owner,
// 2026-11-28: the winner must stand out "more drastic"). A click on a range's head picks the range
// the ranked list below shows, and a second click on it closes the list; a click on a cell picks its
// range and never closes it, and lights the cell's zone in the list (owner, 2026-12-07). With
// "Show 2nd and 3rd best" on, each range's runners-up get a silver 2 or bronze 3 (owner, 2026-11-29).
// A click on a cell or a zone name also lights the whole row for 5 seconds (owner, 2026-11-29: "so i
// can easily see easier which zone maps to that level 50?"; `useRowFlash`). Under Either every
// filled cell carries an S or G badge, the side its number is (solo and group are never pooled,
// owner 2026-11-29); the hover gives both sides, and under Best visit or Typical what the number
// rests on (the visit's date, or the visits averaged).
//
// SPEED (owner, 2026-11-29: "VERY SLOW to change between level, gold, and motes like 700ms to
// 1200ms slow"): "Group levels by 1" is ~50 columns by every zone, 600 to 900 cells. Each was a MUI
// TableCell with its own sx object (the row-light layer in it), so every redraw resolved and hashed
// hundreds of style objects. The cells are plain `td`s with class names, styled once by the table's
// one stylesheet (`HEAT_SX`); only the shade (and a winner's glow or a runner-up's ring) is inline.
// The row light is a class on the row and each row is memoized, so a click redraws the lit row and
// the row it left, not the table.

import { fmtDuration } from '@shared/durationText'
import { guideJourneyTotals, type guideJourneyHours } from '@shared/guideJourneyTime'
import { memo, useCallback, useMemo, type JSX, type KeyboardEvent } from 'react'
import { Box, ButtonBase, Stack, Table, TableBody, TableCell, TableHead, TableRow, TableSortLabel, Typography } from '@mui/material'
import {
  atCapColumn,
  formatGuideHours,
  formatGuideRate,
  guideUnit,
  placeOf,
  type GuideCell,
  type GuidePick,
  type GuideTable,
  type GuideView
} from '@shared/levelingGuide'
import { bestFill, bestGlow, cellShade, INK_ON_FILL, MODE_BADGE, PLACE_COLOR } from './guideColors'
import GuideZoneHead, { CELL_GAP, LIT_Z, rowFlashLayer, ZONE_SX } from './GuideZoneHead'
import { useRowFlash } from './useRowFlash'
import type { WishDrop } from '@shared/levelingGuideZones'
import type { VisitNote } from '@shared/levelingGuideRate'
import { formatDate } from '../../../lib/formatDate'
import { nextColumnSort, sortByColumn, TABLE_SORT_KEYS, type ColumnSort, type SortDir } from '@shared/tableSort'
import { useSortPref } from '../../../lib/useTableSort'

/** The at-cap column reads "At 50", "At 55" from Rulers of Kunark: the cap follows the date. */
export const colLabel = (col: string): string => (col === atCapColumn() ? `At ${col}` : col)


interface HeatProps {
  timeLabel?: 'active' | 'real'
  table: GuideTable
  runHours?: ReturnType<typeof guideJourneyHours>
  view: GuideView
  /** the Solo / Group / All pick: the shading's hue, every view */
  pick: GuidePick
  sel: string | null
  /** a range head's click: toggles the range */
  onSelect: (col: string) => void
  /** a cell's click (or Enter / Space): picks its range, never closes it, and names the cell's zone */
  onPickCell: (col: string, zone: string) => void
  /** versions merged: no difficulty tags */
  merged: boolean
  wishesFor: (zone: string) => readonly WishDrop[]
  onHide: (zone: string) => void
  /** the 2nd and 3rd best are marked: the legend says so */
  alternates: boolean
}

const PLACE_WORD: Record<number, string> = { 1: 'Best', 2: '2nd best', 3: '3rd best' }

const SIDE_WORD = { S: 'solo', G: 'group' } as const

/** What a Best visit or Typical number rests on, in words; '' for Every visit. */
export function noteWords(n: VisitNote | null | undefined): string {
  if (!n) return ''
  if (n.pooled === true) return `no single visit was long enough, so every visit (${String(n.used)}) pooled`
  if (n.mode === 'best') return `best visit${n.start === null ? '' : ` ${formatDate(n.start, { month: 'short', day: 'numeric' })}`}, of ${String(n.of)}`
  return `typical of ${String(n.used)} ${n.used === 1 ? 'visit' : 'visits'}${n.dropped > 0 ? `, ${String(n.dropped)} left out as unusual` : ''}`
}

function cellTitle(c: GuideCell, view: GuideView, place: number | null): string {
  const unit = guideUnit(view)
  const amount = (a: number): string =>
    view === 'levels' ? `${a.toFixed(2)} lv` : view === 'potential' ? `${String(a)} Major Potential` : `${Math.round(a).toLocaleString('en-US')} pp`
  const sideLine = (label: string, r: number | null, s: GuideCell['solo']): string =>
    r === null
      ? `${label}: none ranks`
      : `${label}: ${formatGuideRate(view, r)} ${unit}, ${amount(s.amount)} in ${formatGuideHours(s.hours)}${s.note ? ` (${noteWords(s.note)})` : ''}`
  const head = c.side === null ? '' : ` ${SIDE_WORD[c.side]}`
  const lines = [`${c.zone} - ${colLabel(c.col)}`, `${formatGuideRate(view, c.rate)} ${unit}${head} over ${formatGuideHours(c.hours)}`]
  if (place !== null) lines.splice(1, 0, `${PLACE_WORD[place] ?? ''} in this range`)
  if (c.note) lines.push(`Rests on: ${noteWords(c.note)}`)
  if (c.unsplit > 0) lines.push(`${String(c.amount)} Major Potential, no solo/group split yet`)
  else lines.push(sideLine('Solo', c.soloRate, c.solo), sideLine('Group', c.groupRate, c.group))
  return lines.join('\n')
}

/**
 * The heatmap's one stylesheet: every cell's look by class, so no cell carries an sx object.
 * `gc` every level cell (MUI's small body TableCell look, borderless, rounded); `empty` no number;
 * `cell` a number; `strong` near the range's best; `p1` the best (its fill and glow inline, by the
 * pick), `p2` / `p3` the runners-up (their ring inline); `last` the row's last cell. The row light:
 * every cell's `::after` layer (`rowFlashLayer`), shown under `tr.lit`, which also lifts the cell
 * over the winner glows around it (`LIT_Z`).
 */
const HEAT_SX = {
  borderCollapse: 'separate',
  borderSpacing: `${String(CELL_GAP)}px`,
  '& td.gc': {
    typography: 'body2',
    display: 'table-cell',
    verticalAlign: 'inherit',
    textAlign: 'left',
    p: '6px 16px',
    color: 'text.primary',
    border: 0,
    borderRadius: 1,
    position: 'relative'
  },
  '& td.gc::after': rowFlashLayer(false, null),
  '& td.gc.last::after': rowFlashLayer(false, 'last'),
  '& tr.lit > td.gc': { zIndex: LIT_Z },
  '& tr.lit > td.gc::after': { opacity: 1, transition: 'opacity .15s' },
  // the empty cell's faint fill was the divider at opacity .35; written as a colour so the row's
  // light on it is not dimmed with it (dark theme divider: white at .12; .12 x .35 = .042)
  '& td.gc.empty': { bgcolor: 'rgba(255,255,255,.042)' },
  '& td.gc.cell': {
    minWidth: 64,
    height: 34,
    textAlign: 'center',
    cursor: 'pointer',
    fontVariantNumeric: 'tabular-nums',
    fontWeight: 600,
    fontSize: 12.5,
    color: 'text.secondary',
    '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 1 }
  },
  '& td.gc.strong, & td.gc.p2, & td.gc.p3': { color: 'text.primary' },
  '& td.gc.p1': { color: INK_ON_FILL, fontWeight: 800, fontSize: 14.5, zIndex: 2 },
  '& .gc-place': {
    display: 'inline-block',
    mr: 0.5,
    minWidth: 14,
    px: '2px',
    borderRadius: '7px',
    fontSize: 10,
    fontWeight: 800,
    lineHeight: '14px',
    verticalAlign: 'middle',
    color: INK_ON_FILL
  },
  '& .gc-mode': {
    display: 'inline-block',
    ml: 0.5,
    px: '3px',
    py: '1px',
    borderRadius: '4px',
    border: '1px solid rgba(0,0,0,.55)',
    fontSize: 10.5,
    fontWeight: 800,
    lineHeight: 1.1,
    verticalAlign: 'middle'
  }
} as const

const COL_HEAD_SX = { border: 0, px: 0.5, textAlign: 'center', whiteSpace: 'nowrap' } as const
const COL_BTN = { px: 0.75, py: 0.4, borderRadius: 1, fontSize: 12.5, fontWeight: 600 } as const
const COL_BTN_SX = { ...COL_BTN, color: 'text.secondary', bgcolor: 'transparent', boxShadow: 'none' } as const
const COL_BTN_SEL_SX = { ...COL_BTN, color: 'text.primary', bgcolor: 'action.selected', boxShadow: 'inset 0 -2px 0 #d9b25f' } as const
const CORNER_SX = { ...ZONE_SX, zIndex: 6, color: 'text.disabled', fontSize: 11, textTransform: 'uppercase' } as const

/** One level cell as the table has it: the cell, its place in the range, its share of the best. */
interface CellView {
  cell: GuideCell
  /** 1 the best, 2 and 3 the runners-up (only with alternates on), else null */
  place: number | null
  share: number
}

/** One zone's row: a CellView or null per column, in the table's column order. */
interface RowData {
  zone: string
  winner: boolean
  hours?: ReadonlyMap<string, number>
  cells: (CellView | null)[]
}

// THE SORT. The range heads change with "Group levels by", so the remembered column is any text and a
// column the table no longer has reads as none. Zone sorts A to Z first; a range head (which also
// picks the range) sorts its zones fastest first. With none, the zones keep the table's own order.
const ZONE_COL = 'zone'
const heatNatural = (key: string): SortDir => (key === ZONE_COL ? 'asc' : 'desc')

function sanitizeHeatSort(raw: unknown): ColumnSort<string> | null {
  if (raw === null || typeof raw !== 'object') return null
  const o = raw as { key?: unknown; dir?: unknown }
  if (typeof o.key !== 'string') return null
  return { key: o.key, dir: o.dir === 'asc' || o.dir === 'desc' ? o.dir : heatNatural(o.key) }
}

function sortRows(rows: readonly RowData[], columns: readonly string[], sort: ColumnSort<string> | null): RowData[] {
  const at = sort === null || sort.key === ZONE_COL ? -1 : columns.indexOf(sort.key)
  if (sort === null || (sort.key !== ZONE_COL && at < 0)) return [...rows]
  return sortByColumn(rows, sort, (r) => (at < 0 ? r.zone : r.cells[at]?.cell.rate), (r) => r.zone)
}

function rowsOf(table: GuideTable, runHours?: ReturnType<typeof guideJourneyHours>): RowData[] {
  const byKey = new Map(table.shown.map((c) => [`${c.zone}|${c.col}`, c]))
  const zones = [...new Set([...table.zones, ...runHours?.keys() ?? []])]
  return zones.map((zone) => ({
    hours: runHours?.get(zone),
    zone,
    winner: table.winners.has(zone),
    cells: table.columns.map((col) => {
      const cell = byKey.get(`${zone}|${col}`)
      if (cell === undefined) return null
      const best = table.best.get(col)
      return { cell, place: placeOf(table, cell), share: best ? cell.rate / best.rate : 0 }
    })
  }))
}

interface Look {
  cls: string
  style: { backgroundColor: string; boxShadow?: string }
}

/** A number's look beyond its classes: the shade, or the best's fill and glow, or a runner-up's ring. */
function cellLook({ place, share }: CellView, pick: GuidePick): Look {
  if (place === 1) return { cls: ' p1', style: { backgroundColor: bestFill(pick), boxShadow: bestGlow(pick) } }
  const backgroundColor = cellShade(pick, share)
  // a runner-up: an inset ring (inside the cell, so nothing spills into the gaps) in silver or bronze
  if (place === 2 || place === 3) return { cls: ` p${String(place)}`, style: { backgroundColor, boxShadow: `inset 0 0 0 2px ${PLACE_COLOR[place]}` } }
  return { cls: share > 0.7 ? ' strong' : '', style: { backgroundColor } }
}

interface CellProps {
  timeLabel: 'active' | 'real'
  v: CellView
  hours?: number
  view: GuideView
  pick: GuidePick
  last: boolean
  onPick: (col: string) => void
}

function HeatCell({ v, hours, timeLabel, view, pick, last, onPick }: CellProps): JSX.Element {
  const { cell, place } = v
  const isBest = place === 1
  const look = cellLook(v, pick)
  return (
    <td
      className={`gc cell${look.cls}${last ? ' last' : ''}`}
      style={look.style}
      tabIndex={0}
      title={`${cellTitle(cell, view, place)}${hours === undefined ? '' : `\nRun ${timeLabel} time: ${fmtDuration(hours * 3_600_000)}`}`}
      onClick={() => {
        onPick(cell.col)
      }}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') onPick(cell.col)
      }}
      data-testid={isBest ? 'guide-cell-best' : 'guide-cell'}
    >
      {isBest && <span aria-label="best">{'★ '}</span>}
      {(place === 2 || place === 3) && (
        <span className="gc-place" aria-label={PLACE_WORD[place]} data-testid={`guide-place-${String(place)}`} style={{ backgroundColor: PLACE_COLOR[place] }}>
          {place}
        </span>
      )}
      {formatGuideRate(view, cell.rate)}
      {cell.side !== null && (
        <span
          className="gc-mode"
          data-testid={`guide-mode-badge-${cell.side}`}
          style={{ backgroundColor: MODE_BADGE[cell.side].bg, color: MODE_BADGE[cell.side].fg }}
        >
          {cell.side}
        </span>
      )}
      <RunTime hours={hours} timeLabel={timeLabel} />
    </td>
  )
}

const RUN_TIME_SX = { display: 'block', fontSize: 11, whiteSpace: 'nowrap', fontWeight: 400 } as const

/** The run's time in one cell, under its rate (PR #25): nothing when the run spent none there. */
function RunTime({ hours, timeLabel }: { hours?: number; timeLabel: 'active' | 'real' }): JSX.Element | null {
  if (hours === undefined) return null
  return (
    <Typography component="span" sx={RUN_TIME_SX} data-testid="guide-cell-run-time">
      {fmtDuration(hours * 3_600_000)} {timeLabel}
    </Typography>
  )
}

interface RowProps {
  timeLabel: 'active' | 'real'
  row: RowData
  columns: readonly string[]
  view: GuideView
  pick: GuidePick
  merged: boolean
  wishes: readonly WishDrop[]
  /** this row is lit (`useRowFlash`) */
  lit: boolean
  onPickCell: (col: string, zone: string) => void
  onHide: (zone: string) => void
  onFlash: (zone: string) => void
}

/** One zone's row; memoized, so lighting a row redraws only it and the row it left. */
const HeatRow = memo(function HeatRow({ row, columns, timeLabel, view, pick, merged, wishes, lit, onPickCell, onHide, onFlash }: RowProps): JSX.Element {
  const { zone } = row
  const flashRow = (): void => {
    onFlash(zone)
  }
  const pickCol = (col: string): void => {
    onPickCell(col, zone)
    onFlash(zone)
  }
  const lastAt = columns.length - 1
  return (
    <TableRow className={lit ? 'lit' : undefined} data-testid={lit ? 'guide-row-lit' : undefined}>
      <GuideZoneHead zone={zone} winner={row.winner} merged={merged} wishes={wishes} onHide={onHide} flashed={lit} onFlash={onFlash} />
      {row.cells.map((v, i) =>
        v === null ? (
          <td key={columns[i]} className={`gc empty${i === lastAt ? ' last' : ''}`} onClick={flashRow}><RunTime hours={row.hours?.get(columns[i])} timeLabel={timeLabel} /></td>
        ) : (
          <HeatCell timeLabel={timeLabel} key={columns[i]} hours={row.hours?.get(columns[i])} v={v} view={view} pick={pick} last={i === lastAt} onPick={pickCol} />
        )
      )}
    </TableRow>
  )
})

interface HeadProps {
  totals?: ReadonlyMap<string, number>
  columns: readonly string[]
  sel: string | null
  onSelect: (col: string) => void
  sort: ColumnSort<string> | null
  onSort: (col: string) => void
}

/** The range heads; a click picks the range the ranked list below shows and sorts its zones, a second click closes it. */
const HeatHead = memo(function HeatHead({ columns, sel, onSelect, sort, onSort, totals }: HeadProps): JSX.Element {
  const arrow = (col: string): JSX.Element => (
    <TableSortLabel active={sort?.key === col} direction={sort?.key === col ? sort.dir : heatNatural(col)} onClick={() => onSort(col)} data-testid={col === ZONE_COL ? 'guide-sort-zone' : 'guide-sort-col'} sx={{ ml: 0.25 }}>
      {col === ZONE_COL ? 'Zone' : null}
    </TableSortLabel>
  )
  return (
    <TableRow>
      <TableCell sx={CORNER_SX}>{arrow(ZONE_COL)}</TableCell>
      {columns.map((col) => (
        <TableCell key={col} sx={COL_HEAD_SX}>
          <ButtonBase
            onClick={() => {
              onSelect(col)
              if (sel !== col && sort?.key !== col) onSort(col)
            }}
            aria-pressed={sel === col}
            data-testid="guide-col"
            sx={sel === col ? COL_BTN_SEL_SX : COL_BTN_SX}
          >
            {colLabel(col)}
          </ButtonBase>
          {sort?.key === col && arrow(col)}
          {(totals?.get(col) ?? 0) > 0 && (
            <Typography variant="caption" component="div" data-testid="guide-band-total" sx={{ whiteSpace: 'nowrap' }}>
              {fmtDuration((totals?.get(col) ?? 0) * 3_600_000)} total
            </Typography>
          )}
        </TableCell>
      ))}
    </TableRow>
  )
})

const NO_WISHES: readonly WishDrop[] = []

function GuideHeatmap(props: HeatProps): JSX.Element {
  const { table, sel, onSelect, onPickCell, wishesFor } = props
  const { flashed, flash } = useRowFlash()
  const totals = useMemo(() => props.runHours === undefined ? undefined : guideJourneyTotals(props.runHours), [props.runHours])
  const [sort, setSort] = useSortPref<ColumnSort<string> | null>(TABLE_SORT_KEYS.guideHeatmap, sanitizeHeatSort)
  const onSort = useCallback((col: string): void => setSort(nextColumnSort(sort, col, heatNatural, null)), [sort, setSort])
  const rows = useMemo(() => sortRows(rowsOf(table, props.runHours), table.columns, sort), [table, props.runHours, sort])
  // per zone, one list for the table's life: an empty list from the index is new on each call
  const wishes = useMemo(() => new Map(rows.map(({ zone }) => [zone, wishesFor(zone)])), [rows, wishesFor])
  return (
    <Stack spacing={0.75}>
      <Box sx={{ overflowX: 'auto', border: 1, borderColor: 'divider', borderRadius: 1 }}>
        <Table size="small" sx={HEAT_SX} data-testid="guide-heatmap">
          <TableHead>
            <HeatHead totals={totals} columns={table.columns} sel={sel} onSelect={onSelect} sort={sort} onSort={onSort} />
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <HeatRow
                key={row.zone}
                row={row}
                timeLabel={props.timeLabel ?? 'active'}
                columns={table.columns}
                view={props.view}
                pick={props.pick}
                merged={props.merged}
                wishes={wishes.get(row.zone) ?? NO_WISHES}
                lit={flashed === row.zone}
                onPickCell={onPickCell}
                onHide={props.onHide}
                onFlash={flash}
              />
            ))}
          </TableBody>
        </Table>
      </Box>
      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
        {props.runHours !== undefined && `${props.timeLabel === 'real' ? 'Real' : 'Active'} time beneath each rate is your recorded time in that zone and level band, including unfinished levels. Either totals solo and group time; the rate still shows the better side. ` }
        Shade: against the best zone in that range. {'★'} Solid gold: the best in the range, its zone name in gold.
        D0 to D4 is the difficulty (D0 the default, open world or instance), DC a Dungeon Crawl; all rank together. S / G
        badge: the side the number is (gold = solo, blue = group, as in the switch); under Either each cell shows its better
        side, never solo and group mixed, and the hover gives both. Rate picks the visits behind each number: your best
        visit, a typical one, or every visit pooled. A zone ranks once it passes the
        minimums above. Click a range to open its zones below, and again to close them. Click a zone name or a cell to light its row for 5 seconds; a cell also opens its range and lights its zone there.{props.alternates && ' With "Show 2nd and 3rd best" on, a silver 2 and a bronze 3 mark the next fastest zones in each range.'}
      </Typography>
    </Stack>
  )
}

/** Memoized: the guide's controls re-render on every pick; the heatmap only when its props change. */
export default memo(GuideHeatmap)
