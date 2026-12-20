// AuctionItemList — By item: one row per item and tier (or per item, with All tiers as one), the player's own prices
// and trade chat's side by side, every column sortable. Windowed the Loot ledger's way: a scroll box, and only the
// rows in view mounted.

import { type JSX, useMemo, useRef } from 'react'
import { Box, Table, TableBody, TableCell, TableHead, TableRow, TableSortLabel } from '@mui/material'
import { itemTierKey } from '@shared/itemStats'
import { rowWatchChip, type BazaarWatchlist } from '@shared/bazaarWatch'
import type { BazaarItem, BazaarSort, BazaarSortKey } from '@shared/bazaar'
import type { TradeSource } from '@shared/bazaarSavedSearch'
import { useWindowedRows } from '../../lib/useWindowedRows'
import { BazaarItemRow, BazaarPadRow, ROW_HEIGHT, SPARK_DAYS } from './BazaarItemRow'
import type { ItemFacts } from './useItemFacts'

interface Column {
  key: BazaarSortKey
  label: string
  right: boolean
  /** Drawn only while this side is read. */
  side?: 'ah' | 'chat'
}

/** The list's columns, each sortable; numbers sort biggest first on the first click. */
const COLUMNS: readonly Column[] = [
  { key: 'item', label: 'Item', right: false },
  { key: 'src', label: 'Type', right: false },
  { key: 'trend', label: `Last ${String(SPARK_DAYS)} days`, right: false },
  { key: 'sold', label: 'You sold', right: true, side: 'ah' },
  { key: 'paid', label: 'You paid', right: true, side: 'ah' },
  { key: 'merchant', label: 'Merchant pays', right: true, side: 'ah' },
  { key: 'asking', label: 'Asking', right: true, side: 'chat' },
  { key: 'askingAvg', label: 'Avg 7\u00a0days', right: true, side: 'chat' },
  { key: 'askingPredicted', label: 'Predicted', right: true, side: 'chat' },
  { key: 'move', label: 'Change', right: true, side: 'chat' },
  { key: 'offered', label: 'Offered', right: true, side: 'chat' },
  { key: 'offers', label: 'Offers', right: true, side: 'chat' },
  { key: 'volume', label: 'Traded 30d', right: true },
  { key: 'lastDay', label: 'Last seen', right: true }
]

/** The words sort A to Z first; everything else biggest or newest first. */
const WORDS: readonly BazaarSortKey[] = ['item', 'src']

/** Tight side padding and two-line heads, so both sides' columns fit the default window; the item stays in view when they do not. */
const LIST_TABLE_SX = {
  '& th': { lineHeight: 1.2, verticalAlign: 'bottom' },
  '& th:not(:first-of-type), & td:not(:first-of-type)': { px: 0.5 },
  '& th:first-of-type, & td:first-of-type': { pr: 0.5, pl: 1, position: 'sticky', left: 0, bgcolor: 'background.default' },
  '& th:first-of-type': { zIndex: 3 },
  '& td:first-of-type': { zIndex: 1 },
  // Fourteen heads: the arrow takes room only on the one that has it.
  '& .MuiTableSortLabel-icon': { mx: 0, fontSize: 14 },
  '& .MuiTableSortLabel-root:not(.Mui-active) .MuiTableSortLabel-icon': { display: 'none' }
} as const

export interface AuctionItemListProps {
  items: readonly BazaarItem[]
  sort: BazaarSort
  onSort: (s: BazaarSort) => void
  src: TradeSource
  today: string
  picked: string | null
  wished: ReadonlySet<string>
  watch: BazaarWatchlist
  factsOf: (name: string) => ItemFacts | undefined
  onPick: (key: string) => void
  /** What stands where the rows would when there are none. */
  empty: JSX.Element
}

export default function AuctionItemList({ items, sort, onSort, src, today, picked, wished, watch, factsOf, onPick, empty }: AuctionItemListProps): JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null)
  const win = useWindowedRows({ count: items.length, rowHeight: ROW_HEIGHT, scrollRef })
  const columns = useMemo(() => COLUMNS.filter((c) => c.side === undefined || src === 'both' || c.side === src), [src])
  if (items.length === 0) return empty
  return (
    <Box ref={scrollRef} sx={{ overflow: 'auto', maxHeight: 'max(320px, calc(100vh - 140px))', overscrollBehavior: 'contain' }} data-testid="bazaar-scroll">
      <Table size="small" stickyHeader sx={LIST_TABLE_SX}>
        <TableHead>
          <TableRow>
            {columns.map((c) => {
              const on = sort.key === c.key
              return (
                <TableCell key={c.key} align={c.right ? 'right' : 'left'} sortDirection={on ? (sort.desc ? 'desc' : 'asc') : false}>
                  <TableSortLabel active={on} direction={on && !sort.desc ? 'asc' : 'desc'} onClick={() => onSort({ key: c.key, desc: on ? !sort.desc : !WORDS.includes(c.key) })} data-testid={`bazaar-sort-${c.key}`}>
                    {c.label}
                  </TableSortLabel>
                </TableCell>
              )
            })}
          </TableRow>
        </TableHead>
        <TableBody>
          <BazaarPadRow height={win.topPad} columns={columns.length} />
          {items.slice(win.start, win.end).map((i) => (
            <BazaarItemRow
              key={i.key}
              item={i}
              endDay={today}
              own={src !== 'chat'}
              chat={src !== 'ah'}
              picked={i.key === picked}
              iconId={factsOf(i.item)?.iconId}
              wished={wished.has(itemTierKey(i.item))}
              chip={rowWatchChip(watch, i.item, i.combined !== undefined ? null : i.tier)}
              onPick={onPick}
            />
          ))}
          <BazaarPadRow height={win.bottomPad} columns={columns.length} />
        </TableBody>
      </Table>
    </Box>
  )
}
