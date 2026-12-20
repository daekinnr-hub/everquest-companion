// pets/PetsStorage.tsx: "Everything in storage the pet can wear": your own storage's copies the
// pets can use, at their +N, narrowed by the tab's search box (name, slot, stat words) and slot
// filter. Every column sorts; a click on a place copies it. Only the rows in view are drawn
// (lib/useMeasuredRows.ts; 447 rows took 870 ms to come back to), so the columns cannot take their widths
// from the drawn cells: each is as wide as its header and its widest cell over EVERY row, up to its kind's
// max (`lib/columnFit.ts`, owner 2026-12-12: "just allow things to increase to maximums if they need to"),
// and they do not move as it scrolls. (Until then a set of hidden rows held each column's widest cell, and
// the auto layout still squeezed the headers to three lines and the names to a word a line.)
//
// What the pets cannot wear is left out, and the table says how many: "N hidden: your pets cannot wear · Show"
// (owner, 2026-12-15: "we need to make sure nothing is ever hidden if we don't have a filter to bring it back").
// Show lists them too, each marked, under a switch that turns it back; Clear filters resets it.

import { memo, useMemo, useRef, type JSX } from 'react'
import { Box, Chip, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import { gearRatio } from '@shared/planner/gearScale'
import { petNotes, petTableRows, petTableView, petTableWears, type PetTableRow } from '@shared/pets/petPlan'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS, type SortValue } from '@shared/tableSort'
import { FilterChip } from '../../components/FilterChip'
import { useColumnSort, type ColumnSortSpec, type ColumnSortState } from '../../lib/useTableSort'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { GameCommand } from '../../lib/GameCommand'
import { useMeasuredRows } from '../../lib/useMeasuredRows'
import { MUI_TABLE_METRICS, type FitColumn } from '../../lib/columnFit'
import { TABLE_WIDTH_KEYS } from '../../lib/columnResize'
import { ColumnResizeScope, useColumnWidths } from '../../lib/useColumnResize'
import { useColumnFit } from '../../lib/useColumnFit'
import { FitColGroup, fitTableSx } from '../../lib/FitColGroup'
import { useResettable } from '../../lib/useViewHistory'
import { HiddenByFiltersNote } from '../../components/HiddenByFiltersNote'
import { useBoolPref } from '../combat/useCombatPrefs'
import { CopyPlace, ItemCell, NoteChips, num, type PetsFilter } from './petsBits'
import type { PetsData } from './usePets'

type Col = 'item' | 'slots' | 'ac' | 'hp' | 'str' | 'sta' | 'agi' | 'dex' | 'haste' | 'ratio' | 'tank' | 'damage' | 'where'
const COLS: readonly Col[] = ['item', 'slots', 'ac', 'hp', 'str', 'sta', 'agi', 'dex', 'haste', 'ratio', 'tank', 'damage', 'where']
const SORT: ColumnSortSpec<Col> = { keys: COLS, initial: { key: 'damage', dir: 'desc' }, natural: namesUpNumbersDown<Col>(['item', 'slots', 'where']) }
const STAT: Partial<Record<Col, 'AC' | 'HP' | 'STR' | 'STA' | 'AGI' | 'DEX' | 'HASTE'>> = { ac: 'AC', hp: 'HP', str: 'STR', sta: 'STA', agi: 'AGI', dex: 'DEX', haste: 'HASTE' }
const LABEL: Record<Col, string> = { item: 'Item', slots: 'Slots', ac: 'AC', hp: 'HP', str: 'STR', sta: 'STA', agi: 'AGI', dex: 'DEX', haste: 'Haste', ratio: 'Ratio', tank: 'Tank', damage: 'Damage', where: 'Where' }

function valueOf(r: PetTableRow, k: Col): SortValue {
  const stat = STAT[k]
  if (stat) return r.cand.row.stats[stat] ?? null
  if (k === 'item') return r.cand.label
  if (k === 'slots') return r.cand.row.slots.join(', ')
  if (k === 'ratio') return gearRatio(r.cand.row.stats) ?? null
  if (k === 'tank') return r.tank
  if (k === 'damage') return r.damage
  return r.cand.where
}

function cell(r: PetTableRow, k: Col): string {
  const v = valueOf(r, k)
  if (k === 'haste') return typeof v === 'number' && v ? `${String(v)}%` : ''
  if (k === 'ratio') return typeof v === 'number' ? v.toFixed(2) : ''
  return typeof v === 'number' ? num(v) : (v ?? '')
}

/** The mark on a row the pets cannot wear, listed by the table's "Show" switch: why, in the hover. */
function CannotWear({ r }: { r: PetTableRow }): JSX.Element {
  const why = r.use === null ? 'No pet of yours can use its classes' : 'Pets do not use Range or Ammo'
  return <Chip size="small" variant="outlined" color="warning" label="pets cannot wear" title={why} data-testid="pets-storage-cannot-wear" sx={{ ml: 0.75, height: 20, fontSize: 11 }} />
}

/** One cell of the table, drawn or held for its width. */
function StorageCell({ r, c, petLevel, cannot }: { r: PetTableRow; c: Col; petLevel: number | null; cannot: boolean }): JSX.Element {
  if (c === 'item') {
    return (
      <TableCell>
        <ItemCell cand={r.cand} label={r.cand.label} petLevel={petLevel} />
        {cannot && <CannotWear r={r} />}
        <NoteChips notes={petNotes(r.cand, r.use)} />
      </TableCell>
    )
  }
  if (c === 'where') return <TableCell><CopyPlace label={r.cand.label} where={r.cand.where} /></TableCell>
  return <TableCell align={c === 'slots' ? 'left' : 'right'} sx={c === 'slots' ? { color: 'text.secondary' } : undefined}>{cell(r, c)}</TableCell>
}

/** Memoized: a scroll draws the rows that come into view, not the ones already there. */
const StorageRow = memo(function StorageRow({ r, petLevel, cannot }: { r: PetTableRow; petLevel: number | null; cannot: boolean }): JSX.Element {
  return (
    <TableRow data-testid="pets-storage-row">
      {COLS.map((c) => (
        <StorageCell key={c} r={r} c={c} petLevel={petLevel} cannot={cannot} />
      ))}
    </TableRow>
  )
})

/** What each column draws on its first line: the item's name, the place, the numbers. */
const STORAGE_FIT: readonly FitColumn<PetTableRow>[] = COLS.map((c) => ({
  id: c,
  label: LABEL[c],
  kind: c === 'item' ? 'name' : c === 'slots' ? 'place' : c === 'where' ? 'text' : 'number',
  sortable: true,
  cell: (r: PetTableRow) => cell(r, c)
}))

/** The height of the rows not drawn. */
function Pad({ height }: { height: number }): JSX.Element | null {
  if (height <= 0) return null
  return (
    <TableBody aria-hidden>
      <TableRow style={{ height }}>
        <TableCell colSpan={COLS.length} sx={{ p: 0, border: 0 }} />
      </TableRow>
    </TableBody>
  )
}

const keyOf = (r: PetTableRow): string => r.cand.id
/** A row not drawn yet: most names take two lines; a proc's line and a note's chip add theirs. */
const guess = (r: PetTableRow): number => 53 + (r.cand.proc === null ? 0 : 60) + (petNotes(r.cand, r.use).length === 0 ? 0 : 20)

/** The table's rows and how they are drawn: the pet's level for the proc line, and the slot a row is worn in. */
interface TableAsk {
  petLevel: number | null
  slot: PetsFilter['slot']
}

function StorageTable({ rows, sort, ask }: { rows: readonly PetTableRow[]; sort: ColumnSortState<Col>; ask: TableAsk }): JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLTableSectionElement>(null)
  const win = useMeasuredRows({ rows, keyOf, guess, scrollRef, bodyRef })
  const widths = useColumnWidths(TABLE_WIDTH_KEYS.petsStorage)
  const fit = useColumnFit(STORAGE_FIT, rows, MUI_TABLE_METRICS, widths.user)
  return (
    <Box ref={scrollRef} sx={{ overflow: 'auto', maxHeight: 520 }}>
      <ColumnResizeScope widths={widths} cols={STORAGE_FIT} ids={COLS} flex="item" fit={fit} testId="pets-storage">
        <Table size="small" stickyHeader data-testid="pets-storage-table" sx={fitTableSx(fit)}>
          <FitColGroup ids={COLS} fit={fit} flex="item" />
          <TableHead>
            <TableRow>
              {COLS.map((c) => (
                <SortHeadCell key={c} col={c} state={sort} align={c === 'item' || c === 'slots' || c === 'where' ? 'left' : 'right'} testid={`pets-storage-sort-${c}`}>
                  {LABEL[c]}
                </SortHeadCell>
              ))}
            </TableRow>
          </TableHead>
          <Pad height={win.topPad} />
          <TableBody ref={bodyRef}>
            {rows.slice(win.start, win.end).map((r) => (
              <StorageRow key={keyOf(r)} r={r} petLevel={ask.petLevel} cannot={!petTableWears(r, ask.slot)} />
            ))}
          </TableBody>
          <Pad height={win.bottomPad} />
        </Table>
      </ColumnResizeScope>
    </Box>
  )
}

/** What the table reads of the tab's data; a Damage / Tank click changes none of it, so it does not draw again. */
type StorageProps = Pick<PetsData, 'storage' | 'setup' | 'includeWorn' | 'dumpAt'> & { filter: PetsFilter }

/** The table's "list what the pets cannot wear" filter: stored, off by default, reset by the tab's Clear filters. */
function useStorageAll(): [boolean, (on: boolean) => void] {
  const [all, setAll] = useBoolPref('eq.pets.storageAll', false)
  useResettable('pets', 'storageAll', { value: all, defaults: false, reset: () => setAll(false) })
  return [all, setAll]
}

/** How many rows the pets cannot wear: hidden with a Show, or listed, with a pressed chip that turns it back. */
function CannotWearControl({ count, all, setAll }: { count: number; all: boolean; setAll: (on: boolean) => void }): JSX.Element {
  if (!all) return <HiddenByFiltersNote count={count} reason="your pets cannot wear" onShow={() => setAll(true)} testId="pets-storage-cannot-wear-hidden" />
  return <FilterChip label="Also list what your pets cannot wear" count={count} on onChange={setAll} title="Turn off to list only what your pets can wear." testId="pets-storage-all" />
}

export const PetsStorage = memo(function PetsStorage({ storage, setup, includeWorn, dumpAt, filter: { query, slot } }: StorageProps): JSX.Element {
  const sort = useColumnSort(TABLE_SORT_KEYS.petsStorage, SORT)
  const [all, setAll] = useStorageAll()
  const table = useMemo(() => petTableRows(storage, setup.rule, setup.ctx), [storage, setup])
  const view = useMemo(() => petTableView(table, { slot, query, includeWorn, all }), [table, slot, query, includeWorn, all])
  const rows = useMemo(() => sortByColumn(view.rows, sort.sort, valueOf, (r) => r.cand.label), [view, sort.sort])
  return (
    <Paper variant="outlined" sx={{ p: 2 }} data-testid="pets-storage">
      <Stack direction="row" sx={{ gap: 1.5, alignItems: 'center', flexWrap: 'wrap', mb: 1 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>{all ? 'Everything in storage' : 'Everything in storage the pet can wear'}</Typography>
        <Typography variant="caption" color="text.secondary" data-testid="pets-storage-count">{`${String(rows.length)} items`}</Typography>
        <CannotWearControl count={view.cannotWear} all={all} setAll={setAll} />
      </Stack>
      {dumpAt === null ? (
        <Typography variant="body2" color="text.secondary" data-testid="pets-no-dump">
          No inventory read yet. Type <GameCommand cmd="/outputfile inventory" /> in game and this list fills itself.
        </Typography>
      ) : (
        <StorageTable rows={rows} sort={sort} ask={{ petLevel: setup.petLevel, slot }} />
      )}
    </Paper>
  )
})
