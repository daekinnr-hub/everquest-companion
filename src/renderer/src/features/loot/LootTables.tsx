import { useMemo, type JSX } from 'react'
import { Table, TableBody, TableCell, TableHead, TableRow, TableSortLabel } from '@mui/material'
import type { ItemKnowledge } from '@shared/types'
// The engine's served rows (JOS-484) — `{key, cells}`, identity outside the data.
import type { Row } from '@shared/dataServer/protocol.generated'
import type { WindowedRows } from '../../lib/useWindowedRows'
import type { InventoryRow } from '../inventory/reconcile'
import { useHeldWhere } from '../inventory/useHeldWhere'
import type { GroupRow, KeyedLoot } from './lootGrouping'
import { EngineFlatRow, FlatRow, GroupedRow, estimateOf } from './lootRows'
import type { LootSort, LootSortKey } from './lootSort'
import { SORT_ICON_SX, SortHeadCell } from '../../lib/SortHeadCell'
import { useColumnSort, type ColumnSortSpec, type ColumnSortState } from '../../lib/useTableSort'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS, type ColumnSort, type SortValue } from '@shared/tableSort'
import { itemDisplayName } from '@shared/itemDisplayName'
import { MUI_TABLE_METRICS, type FitCell, type FitColumn, type FitPiece } from '../../lib/columnFit'
import { TABLE_WIDTH_KEYS } from '../../lib/columnResize'
import { ColumnGrip, ColumnResizeScope, useColumnWidths } from '../../lib/useColumnResize'
import { useColumnFit } from '../../lib/useColumnFit'
import { FitColGroup, fitTableSx } from '../../lib/FitColGroup'
import { formatShortStamp } from '../../lib/formatDate'
import { isQuestItem } from './lootItemData'

/** The flat ledgers' four columns. Every one sorts (owner, 2026-12-03); newest first is the start. */
export type FlatLootCol = 'time' | 'item' | 'from' | 'zone'
export const FLAT_LOOT_SORT: ColumnSortSpec<FlatLootCol> = {
  keys: ['time', 'item', 'from', 'zone'],
  initial: { key: 'time', dir: 'desc' },
  natural: namesUpNumbersDown<FlatLootCol>(['item', 'from', 'zone'])
}
const flatValue = (e: KeyedLoot, key: FlatLootCol): SortValue =>
  key === 'time' ? e.ts : key === 'item' ? e.item : key === 'from' ? e.source : e.zone

/** The events arrive newest first, which is the log's own order for equal times (the engine ledger's
 *  `at, seq`): Time keeps it, or reverses it, instead of breaking ties by name. */
function sortFlat(events: KeyedLoot[], sort: ColumnSort<FlatLootCol> | null): KeyedLoot[] {
  if (sort === null || (sort.key === 'time' && sort.dir === 'desc')) return events
  if (sort.key === 'time') return [...events].reverse()
  return sortByColumn(events, sort, flatValue, (e) => e.item)
}

/** The flat ledger's header. */
function FlatHead({ sort }: { sort: ColumnSortState<FlatLootCol> }): JSX.Element {
  return (
    <TableHead>
      <TableRow>
        <SortHeadCell col="time" state={sort} testid="loot-flat-sort-time">
          Time
        </SortHeadCell>
        <SortHeadCell col="item" state={sort} testid="loot-flat-sort-item">
          Item
        </SortHeadCell>
        <SortHeadCell col="from" state={sort} testid="loot-flat-sort-from">
          From
        </SortHeadCell>
        <SortHeadCell col="zone" state={sort} testid="loot-flat-sort-zone">
          Zone
        </SortHeadCell>
      </TableRow>
    </TableHead>
  )
}

/**
 * `tableLayout: fixed` — the other half of the fixed-height contract (JOS-260, lootRows.tsx).
 *
 * An AUTO-layout table sizes its columns from the widest cell it can see, and a windowed table can
 * only ever see a screenful: scrolling swaps the rows underneath, the widest visible item name
 * changes, the columns re-measure and the row heights move with them — under a hook whose every
 * index assumes they cannot. Fixed layout takes the widths from the `<colgroup>` alone, so the
 * geometry stops depending on which slice happens to be mounted, and a long name is clipped by the
 * cell rather than being allowed to wrap the row to two lines.
 *
 * THE WIDTHS ARE THE CONTENT'S (owner, 2026-12-12: "just allow things to increase to maximums if
 * they need to (set some max)"). Each column is as wide as its header and its widest cell over EVERY
 * row, not the screenful (`lib/columnFit.ts`, measured in the app's font), up to its kind's maximum;
 * the Item column takes what the others leave and never less than its own fit. The percentages
 * that stood here squeezed "Times looted" to "Times looteo" and the zones to "Zo" at a 1000 px
 * window; now a pane narrower than the columns scrolls the ledger sideways in its own box.
 */
/** Beside an item's name: its icon (22) and the gap after it (8), then room for one knowledge tag ("tradeskill",
 *  "quest", an epic's): those are read per drawn row (KnowledgeBadge), so the fit keeps the widest one's room. */
const ITEM_BESIDE = 30 + 64
/** A tag chip beside a name: its 11 px word, its padding and border, the gap before it. */
const tag = (text: string): FitPiece => ({ text, size: 11, pad: 22 })
const nameCell = (name: string, shown: string, disposition: string | undefined): FitPiece[] => [
  { text: shown },
  ...(isQuestItem(name) ? [tag('PoSky')] : []),
  ...(disposition === undefined ? [] : [tag(disposition)])
]
const ITEM_MAX = 440

const FLAT_IDS = ['time', 'item', 'from', 'zone'] as const
const FLAT_FIT: readonly FitColumn<KeyedLoot>[] = [
  { id: 'time', label: 'Time', kind: 'number', sortable: true, cell: (e) => formatShortStamp(e.ts) },
  {
    id: 'item',
    label: 'Item',
    kind: 'name',
    sortable: true,
    max: ITEM_MAX,
    extra: ITEM_BESIDE,
    cell: (e) => [
      ...nameCell(e.item, e.count && e.count > 1 ? `${String(e.count)} × ${itemDisplayName(e.item, e.count)}` : itemDisplayName(e.item), e.disposition),
      ...(e.created ? [{ text: `→ ${e.created}`, size: 12, pad: 8 }] : [])
    ]
  },
  { id: 'from', label: 'From', kind: 'place', sortable: true, cell: (e) => e.source ?? '-' },
  { id: 'zone', label: 'Zone', kind: 'place', sortable: true, cell: (e) => e.zone ?? '-' }
]
const cellText = (r: Row, name: string): string => {
  const v = r.cells[name]
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : ''
}
const ENGINE_FIT: readonly FitColumn<Row>[] = [
  { id: 'time', label: 'Time', kind: 'number', sortable: true, cell: (r) => cellText(r, 'at') },
  {
    id: 'item',
    label: 'Item',
    kind: 'name',
    sortable: true,
    max: ITEM_MAX,
    extra: ITEM_BESIDE,
    cell: (r) => {
      const item = cellText(r, 'item')
      const count = r.cells.count
      const created = cellText(r, 'created')
      const disposition = cellText(r, 'disposition')
      return [
        ...nameCell(item, typeof count === 'number' && count > 1 ? `${String(count)} × ${itemDisplayName(item, count)}` : itemDisplayName(item), disposition === '' ? undefined : disposition),
        ...(created === '' ? [] : [{ text: `→ ${created}`, size: 12, pad: 8 }])
      ]
    }
  },
  { id: 'from', label: 'From', kind: 'place', sortable: true, cell: (r) => cellText(r, 'from') || '-' },
  { id: 'zone', label: 'Zone', kind: 'place', sortable: true, cell: (r) => cellText(r, 'zone') || '-' }
]

// The spacer rows (top/bottom) that reserve the full scroll height so only the visible
// slice of MUI rows is ever mounted — see useWindowedRows.
function PadRow({ height, colSpan }: { height: number; colSpan: number }): JSX.Element | null {
  if (height <= 0) return null
  return (
    <TableRow style={{ height }}>
      <TableCell colSpan={colSpan} sx={{ p: 0, border: 0 }} />
    </TableRow>
  )
}

/** What both tables need from the view to draw a row. */
export interface LootTableContext {
  win: WindowedRows
  knowledgeByKey: Map<string, ItemKnowledge>
  invByKey: Map<string, InventoryRow>
  onSelect: (item: string) => void
  /** the grouped table's order, set by clicking its column headers */
  sort: LootSort
  onSort: (key: LootSortKey) => void
}

/**
 * The two shapes the same loot can take: one row per ITEM (with the reconciled inventory
 * estimate and the top source), or one row per EVENT — the raw ledger, newest first.
 */
export function LootTable({
  groupByItem,
  rows,
  events,
  ctx
}: {
  groupByItem: boolean
  rows: GroupRow[]
  events: KeyedLoot[]
  ctx: LootTableContext
}): JSX.Element {
  if (groupByItem) {
    return (
      <GroupedLootTable
        rows={rows}
        win={ctx.win}
        knowledgeByKey={ctx.knowledgeByKey}
        invByKey={ctx.invByKey}
        onSelect={ctx.onSelect}
        sort={ctx.sort}
        onSort={ctx.onSort}
      />
    )
  }
  return (
    <FlatLootTable
      events={events}
      win={ctx.win}
      knowledgeByKey={ctx.knowledgeByKey}
      onSelect={ctx.onSelect}
    />
  )
}

/** The grouped table's columns, each a sort key; Item takes what the others leave (the fit above).
 *  The inventory header carries its caveat as ONE WORD (JOS-127 + the house tooltip diet): a
 *  popper on a sticky header hangs over the first rows, and every row is a control. */
const GROUPED_COLUMNS: readonly { key: LootSortKey; label: string; right?: boolean }[] = [
  { key: 'item', label: 'Item' },
  { key: 'count', label: 'Times looted', right: true },
  { key: 'inventory', label: 'In inventory (est.)', right: true },
  { key: 'source', label: 'Top source' },
  { key: 'zones', label: 'Zones', right: true },
  { key: 'recent', label: 'Last looted' }
]
const GROUPED_IDS = GROUPED_COLUMNS.map((c) => c.key)
/** The held cell: its chip (lootRows' InventoryEstimate), "~12" or "~12 · since export", or a dash. */
const heldCell = (g: GroupRow, inv: InventoryRow | undefined): FitCell => {
  const { n, since } = estimateOf(g, inv)
  if (n <= 0) return '-'
  return [tag(since > 0 ? `~${String(n)} · since export` : `~${String(n)}`)]
}
/** The grouped table's columns, for its fit; the held cell reads the reconciled counts. */
const groupedFit = (invByKey: Map<string, InventoryRow>): readonly FitColumn<GroupRow>[] => [
  { id: 'item', label: 'Item', kind: 'name', sortable: true, max: ITEM_MAX, extra: ITEM_BESIDE, cell: (g) => nameCell(g.item, itemDisplayName(g.item), g.disposition) },
  { id: 'count', label: 'Times looted', kind: 'number', sortable: true, cell: (g) => (g.invOnly ? '-' : String(g.count)) },
  { id: 'inventory', label: 'In inventory (est.)', kind: 'number', sortable: true, cell: (g) => heldCell(g, invByKey.get(g.countKey)) },
  { id: 'source', label: 'Top source', kind: 'place', sortable: true, cell: (g) => g.topSource ?? '-' },
  { id: 'zones', label: 'Zones', kind: 'number', sortable: true, cell: (g) => String(g.zoneCount || '-') },
  { id: 'recent', label: 'Last looted', kind: 'number', sortable: true, cell: (g) => (g.invOnly ? '-' : formatShortStamp(g.last)) }
]

/** The grouped header: every column sorts on a click, a second click flips it. The row's testid
 *  is the old Sort select's, so a spec that asks "is the grouped order control here" still can. */
function GroupedHead({ sort, onSort }: { sort: LootSort; onSort: (key: LootSortKey) => void }): JSX.Element {
  return (
    <TableHead>
      <TableRow data-testid="loot-sort">
        {GROUPED_COLUMNS.map((c) => (
          <TableCell
            key={c.key}
            align={c.right === true ? 'right' : undefined}
            sortDirection={sort.key === c.key ? sort.dir : false}
          >
            <TableSortLabel
              sx={SORT_ICON_SX}
              active={sort.key === c.key}
              direction={sort.key === c.key ? sort.dir : 'asc'}
              onClick={() => onSort(c.key)}
              data-testid={`loot-sort-${c.key}`}
            >
              {c.label}
            </TableSortLabel>
            <ColumnGrip col={c.key} />
          </TableCell>
        ))}
      </TableRow>
    </TableHead>
  )
}

export function GroupedLootTable({
  rows,
  win,
  knowledgeByKey,
  invByKey,
  onSelect,
  sort,
  onSort
}: {
  rows: GroupRow[]
  win: WindowedRows
  knowledgeByKey: Map<string, ItemKnowledge>
  invByKey: Map<string, InventoryRow>
  onSelect: (item: string) => void
  sort: LootSort
  onSort: (key: LootSortKey) => void
}): JSX.Element {
  const where = useHeldWhere()
  const fitCols = useMemo(() => groupedFit(invByKey), [invByKey])
  const widths = useColumnWidths(TABLE_WIDTH_KEYS.lootGrouped)
  const fit = useColumnFit(fitCols, rows, MUI_TABLE_METRICS, widths.user)
  return (
    <ColumnResizeScope widths={widths} cols={fitCols} ids={GROUPED_IDS} flex="item" fit={fit} testId="loot-grouped">
      <Table size="small" stickyHeader sx={fitTableSx(fit)} data-testid="loot-grouped-table">
        <FitColGroup ids={GROUPED_IDS} fit={fit} flex="item" />
        <GroupedHead sort={sort} onSort={onSort} />
        <TableBody>
          <PadRow height={win.topPad} colSpan={6} />
          {rows.slice(win.start, win.end).map((g) => (
            <GroupedRow
              key={g.key}
              g={g}
              knowledge={knowledgeByKey.get(g.countKey)}
              inv={invByKey.get(g.countKey)}
              where={where}
              onSelect={onSelect}
            />
          ))}
          <PadRow height={win.bottomPad} colSpan={6} />
        </TableBody>
      </Table>
    </ColumnResizeScope>
  )
}

/**
 * THE FLAT LEDGER, SERVED (JOS-484). `FlatLootTable`'s twin, cell for cell.
 *
 * IT IS A SEPARATE COMPONENT RATHER THAN A BRANCH INSIDE THAT ONE, and the reason is the thing this
 * ticket is proving: the two tables must be able to be compared. A shared component taking either
 * shape would have to normalize one into the other somewhere, and wherever that happened would be
 * the renderer deriving a domain row — the exact thing owner ruling 4 forbids and the exact thing an
 * oracle that compares their DOM would then be unable to see. Two components, one header row, one
 * geometry, one `data-testid` — and the only difference between them is where a cell came from.
 *
 * THE HEADER IS DUPLICATED FOR THE SAME REASON and is checked by the same e2e: it is four `<th>`s,
 * and a shared constant would make "the two tables draw the same columns" a fact about this file
 * instead of a fact the spec measured.
 *
 * The windowing is `FlatLootTable`'s exactly — same `ROW_HEIGHT`, same `PadRow` spacers, same fixed
 * layout — so the two modes mount the same rows for the same viewport and a comparison of what is
 * on screen is a comparison of the ledgers rather than of two scroll positions.
 */
export function EngineLootTable({
  rows,
  win,
  knowledgeByKey,
  keyOf,
  onSelect,
  sort
}: {
  rows: readonly Row[]
  win: WindowedRows
  knowledgeByKey: Map<string, ItemKnowledge>
  /** The map key for a served row's knowledge join — the view supplies it, because normalizing an
   *  item NAME is app knowledge (`itemCountKey`) and this file joins rather than derives. */
  keyOf: (row: Row) => string
  onSelect: (item: string) => void
  /** the header's order; the ENGINE sorts by it (the ledger's descriptor), this table only draws */
  sort: ColumnSortState<FlatLootCol>
}): JSX.Element {
  const widths = useColumnWidths(TABLE_WIDTH_KEYS.lootEngine)
  const fit = useColumnFit(ENGINE_FIT, rows, MUI_TABLE_METRICS, widths.user)
  return (
    <ColumnResizeScope widths={widths} cols={ENGINE_FIT} ids={FLAT_IDS} flex="item" fit={fit} testId="loot-engine">
      <Table size="small" stickyHeader sx={fitTableSx(fit)} data-testid="loot-engine-table">
        <FitColGroup ids={FLAT_IDS} fit={fit} flex="item" />
        <TableHead>
          <TableRow>
            <SortHeadCell col="time" state={sort} testid="loot-engine-sort-time">
              Time
            </SortHeadCell>
            <SortHeadCell col="item" state={sort} testid="loot-engine-sort-item">
              Item
            </SortHeadCell>
            <SortHeadCell col="from" state={sort} testid="loot-engine-sort-from">
              From
            </SortHeadCell>
            <SortHeadCell col="zone" state={sort} testid="loot-engine-sort-zone">
              Zone
            </SortHeadCell>
          </TableRow>
        </TableHead>
        <TableBody>
          <PadRow height={win.topPad} colSpan={4} />
          {/* `slice` over the VIEWPORT window, which is the one slice this file has always done and is
              not a domain operation: it selects which of the rows the engine already ordered are
              mounted. Nothing is re-ordered, re-keyed or dropped. The React key is the engine's own
              row key — identity outside the data, exactly as the diff protocol sends it. */}
          {rows.slice(win.start, win.end).map((r) => (
            <EngineFlatRow
              key={r.key}
              cells={r.cells}
              knowledge={knowledgeByKey.get(keyOf(r))}
              onSelect={onSelect}
            />
          ))}
          <PadRow height={win.bottomPad} colSpan={4} />
        </TableBody>
      </Table>
    </ColumnResizeScope>
  )
}

export function FlatLootTable({
  events,
  win,
  knowledgeByKey,
  onSelect
}: {
  events: KeyedLoot[]
  win: WindowedRows
  knowledgeByKey: Map<string, ItemKnowledge>
  onSelect: (item: string) => void
}): JSX.Element {
  const sort = useColumnSort(TABLE_SORT_KEYS.lootFlat, FLAT_LOOT_SORT)
  // The whole ledger is ordered, then the viewport window is cut from it.
  const sorted = useMemo(() => sortFlat(events, sort.sort), [events, sort.sort])
  // Fitted over the events, not the sorted copy: a sort changes no width.
  const widths = useColumnWidths(TABLE_WIDTH_KEYS.lootFlat)
  const fit = useColumnFit(FLAT_FIT, events, MUI_TABLE_METRICS, widths.user)
  return (
    <ColumnResizeScope widths={widths} cols={FLAT_FIT} ids={FLAT_IDS} flex="item" fit={fit} testId="loot-flat">
      <Table size="small" stickyHeader sx={fitTableSx(fit)} data-testid="loot-flat-table">
        <FitColGroup ids={FLAT_IDS} fit={fit} flex="item" />
        <FlatHead sort={sort} />
        <TableBody>
          <PadRow height={win.topPad} colSpan={4} />
          {sorted.slice(win.start, win.end).map((e, i) => (
            <FlatRow
              key={`${e.ts}-${e.item}-${win.start + i}`}
              e={e}
              knowledge={knowledgeByKey.get(e.countKey)}
              onSelect={onSelect}
            />
          ))}
          <PadRow height={win.bottomPad} colSpan={4} />
        </TableBody>
      </Table>
    </ColumnResizeScope>
  )
}
