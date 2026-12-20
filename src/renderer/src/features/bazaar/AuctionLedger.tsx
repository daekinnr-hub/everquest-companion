// AuctionLedger — the Auction House tab's one ledger: the player's sales, purchases and take-downs and every trade chat
// offer in one table (owner, 2026-12-16), newest first unless a header says otherwise. The lines and their order are
// shared/auctionLedger.ts; this only draws them, windowed, with the app's shared header rule.
//
// IN A NARROW WINDOW it folds to six columns that fit: the time stands under the day, the count after the name, who it
// was under it, and the type over the direction, so the item and the money stay on screen (measured at 900 px,
// 2026-12-16).
//
// The running total is drawn only while the lines stand in time order with nobody picked out: in any other order the
// figures beside each other would not add up.

import { type JSX, type ReactNode, memo, useMemo, useRef } from 'react'
import { Autocomplete, Box, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material'
import { AWAY_SALE, PARCELS_NOTE, DEFAULT_LEDGER_SORT, LEDGER_SRC_LABEL, coinText, firstLedgerSortDir, ledgerBy, ledgerPeople, sortLedger, type Ledger, type LedgerRow, type LedgerSortKey } from '@shared/auctionLedger'
import { formatPlat } from '@shared/bazaar'
import type { TradeSource } from '@shared/bazaarSavedSearch'
import { TABLE_SORT_KEYS } from '@shared/tableSort'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { useElementWidth } from '../../lib/useElementWidth'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import { useWindowedRows } from '../../lib/useWindowedRows'
import { DirText, Money, SourceTag } from './AuctionCells'
import { dayText, whenText } from './auctionText'
import { ItemIcon, PickName } from './BazaarItemCells'
import type { ItemFacts } from './useItemFacts'

/** Every row is this tall, the chat line under the name included: what lets the list be windowed. */
const ROW_HEIGHT = 46

// The key is the old Offers list's, so the order a player left that list in is the ledger's.
const SORT: ColumnSortSpec<LedgerSortKey> = { keys: ['when', 'item', 'count', 'src', 'dir', 'price', 'net', 'who'], initial: DEFAULT_LEDGER_SORT, natural: firstLedgerSortDir }

type ColumnKey = LedgerSortKey | 'balance'
const COLUMNS: readonly { key: ColumnKey; label: string; right?: true }[] = [
  { key: 'when', label: 'When' },
  { key: 'item', label: 'Item' },
  { key: 'count', label: 'Count', right: true },
  { key: 'src', label: 'Type' },
  { key: 'dir', label: 'Direction' },
  { key: 'price', label: 'Each', right: true },
  { key: 'net', label: 'Total', right: true },
  { key: 'balance', label: 'Running total', right: true },
  { key: 'who', label: 'Who' }
]

/** Columns trade chat alone has nothing for. */
const MONEY: readonly ColumnKey[] = ['count', 'net', 'balance']

const TABLE_SX = {
  tableLayout: 'fixed',
  minWidth: 560,
  '& th, & td': { px: 0.75, overflow: 'hidden', textOverflow: 'ellipsis' },
  '& th': { lineHeight: 1.2, verticalAlign: 'bottom' },
  '& td': { py: 0.25, whiteSpace: 'nowrap' },
  '& .MuiTableSortLabel-icon': { mx: 0, fontSize: 14 }
} as const

/** Under this the table folds (the file's header). */
const NARROW = 840
/** Columns the folded table says inside another. */
const FOLDED: readonly ColumnKey[] = ['count', 'src', 'who']

const WIDTH: Record<ColumnKey, number | undefined> = { when: 100, item: undefined, count: 66, src: 108, dir: 104, price: 92, net: 88, balance: 84, who: 92, msg: undefined }
const WIDTH_FOLDED: Partial<typeof WIDTH> = { when: 64, dir: 112, price: 84, net: 80, balance: 80 }

/** A short cell's words, which every width draws whole (the e2e spec's guard finds them by this id). */
const Whole = ({ children }: { children: ReactNode }): JSX.Element => <span data-testid="bazaar-ledger-cell">{children}</span>

/** Platinum for one: exact for his own, in italics when worked out from the money; as chat writes it for an offer. */
function Each({ r }: { r: LedgerRow }): JSX.Element | null {
  return r.dir === 'down' ? null : <Whole>{priceOf(r)}</Whole>
}

function priceOf(r: LedgerRow): JSX.Element {
  if (r.price === null) return <Box component="span" sx={{ color: 'text.disabled' }}>{r.src === 'chat' ? 'no price' : '?'}</Box>
  if (r.src === 'ah') return r.away ? <i title="Worked out from what you got, for the whole listing: the log does not say how many it held">{coinText(r.price)}</i> : <>{coinText(r.price)}</>
  return (
    <>
      <Box component="span" sx={{ color: 'text.secondary' }}>
        {r.dir === 'buy' ? 'offers' : 'asks'}
      </Box>{' '}
      {formatPlat(r.price)}
    </>
  )
}

/** The line under a name: what was said in chat, and in the folded table who it was; a trade the Parcels window named. */
function underName(r: LedgerRow, narrow: boolean): string | null {
  if (r.parcels !== undefined) return PARCELS_NOTE[r.parcels]
  if (!narrow || r.who === null) return r.msg
  return r.msg === null ? `from ${r.who}` : `${r.who}: ${r.msg}`
}

function ItemCell({ r, iconId, narrow, onPick }: Omit<RowProps, 'shown'>): JSX.Element {
  const under = underName(r, narrow)
  if (r.item === null) return <Box component="i" sx={{ color: 'text.secondary', pl: narrow ? 0 : 3.5, ...(narrow ? { display: 'block', whiteSpace: 'normal', lineHeight: 1.3 } : {}) }}>{AWAY_SALE}</Box>
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', minWidth: 0 }}>
      <ItemIcon iconId={iconId} />
      <Box sx={{ minWidth: 0 }}>
        {/* A long name is cut before the count, never over it. */}
        <Stack direction="row" spacing={0.5}>
          <PickName item={r.item} tier={r.tier} onPick={onPick} />
          {narrow && (r.count ?? 1) > 1 && <span>x{r.count}</span>}
        </Stack>
        {under !== null && (
          <Typography variant="caption" component="div" noWrap title={under} sx={{ color: 'text.secondary', lineHeight: 1.3 }}>
            {under}
          </Typography>
        )}
      </Box>
    </Stack>
  )
}

/** The day and the time; under each other in the folded table. */
function When({ r, narrow }: { r: LedgerRow; narrow: boolean }): JSX.Element {
  if (!narrow) return <>{whenText(r.day, r.at)}</>
  return (
    <>
      {dayText(r.day)}
      <br />
      {r.at.slice(0, 5)}
    </>
  )
}

interface RowProps {
  r: LedgerRow
  iconId: number | undefined
  shown: ReadonlySet<ColumnKey>
  narrow: boolean
  onPick: (item: string, tier: number) => void
}

/** Memoized: a tab redraw that changes no line redraws no row. */
const LedgerTableRow = memo(function LedgerTableRow({ r, iconId, shown, narrow, onPick }: RowProps): JSX.Element {
  return (
    <TableRow hover sx={{ height: ROW_HEIGHT }} data-testid="bazaar-ledger-row" data-dir={r.dir}>
      <TableCell sx={{ color: 'text.secondary' }} title={r.away ? 'When you picked the money up' : undefined}>
        <Whole>
          <When r={r} narrow={narrow} />
        </Whole>
      </TableCell>
      <TableCell>
        <ItemCell r={r} iconId={iconId} narrow={narrow} onPick={onPick} />
      </TableCell>
      {shown.has('count') && <TableCell align="right">{r.count ?? ''}</TableCell>}
      {shown.has('src') && (
        <TableCell>
          <SourceTag src={r.src} />
        </TableCell>
      )}
      <TableCell>
        {narrow && (
          <Typography variant="caption" component="div" sx={{ color: 'text.secondary', lineHeight: 1.3 }}>
            {LEDGER_SRC_LABEL[r.src]}
          </Typography>
        )}
        <Whole>
          <DirText dir={r.dir} />
        </Whole>
      </TableCell>
      <TableCell align="right"><Each r={r} /></TableCell>
      {shown.has('net') && <TableCell align="right">{r.net !== null && <Whole><Money pp={r.net} bold /></Whole>}</TableCell>}
      {shown.has('balance') && <TableCell align="right">{r.balance !== null && <Whole>{coinText(r.balance)}</Whole>}</TableCell>}
      {shown.has('who') && <TableCell title={r.who ?? undefined}>{r.who ?? ''}</TableCell>}
    </TableRow>
  )
})

/** The room of the rows not mounted. It spans the columns drawn and no more: one too many is a column of its own in a fixed table. */
function Pad({ height, columns }: { height: number; columns: number }): JSX.Element | null {
  return height <= 0 ? null : (
    <TableRow style={{ height }}>
      <TableCell colSpan={columns} sx={{ p: 0, border: 0 }} />
    </TableRow>
  )
}

interface Props {
  ledger: Ledger
  src: TradeSource
  who: string | null
  onWho: (who: string | null) => void
  factsOf: (name: string) => ItemFacts | undefined
  onPick: (item: string, tier: number) => void
  /** What stands where the rows would when there are none. */
  empty: JSX.Element
}

export default function AuctionLedger({ ledger, src, who, onWho, factsOf, onPick, empty }: Props): JSX.Element {
  const sort = useColumnSort(TABLE_SORT_KEYS.bazaarOffers, SORT)
  const order = sort.sort ?? DEFAULT_LEDGER_SORT
  const people = useMemo(() => ledgerPeople(ledger.rows), [ledger])
  // Someone the filters no longer list is nobody to narrow to; the pick stands for when they do again.
  const one = who !== null && people.includes(who) ? who : null
  const rows = useMemo(() => sortLedger(ledgerBy(ledger.rows, one), order), [ledger, one, order])
  const timed = order.key === 'when' && one === null
  const boxRef = useRef<HTMLDivElement>(null)
  const width = useElementWidth(boxRef)
  const narrow = width > 0 && width < NARROW
  const columns = useMemo(
    () => COLUMNS.filter((c) => (src === 'chat' ? !MONEY.includes(c.key) : c.key !== 'balance' || timed)).filter((c) => !narrow || !FOLDED.includes(c.key)),
    [src, timed, narrow]
  )
  const widths = narrow ? { ...WIDTH, ...WIDTH_FOLDED } : WIDTH
  const shown = useMemo(() => new Set(columns.map((c) => c.key)), [columns])
  const scrollRef = useRef<HTMLDivElement>(null)
  const win = useWindowedRows({ count: rows.length, rowHeight: ROW_HEIGHT, scrollRef })
  return (
    <Stack spacing={1} ref={boxRef} data-testid="bazaar-ledger">
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
        <Autocomplete size="small" options={people} value={one} onChange={(_e, v) => onWho(v)} sx={{ width: 200 }} renderInput={(params) => <TextField {...params} label="Who" placeholder="Everyone" />} data-testid="bazaar-ledger-who" />
        <Typography variant="body2" sx={{ color: 'text.secondary' }} data-testid="bazaar-ledger-count">
          {rows.length.toLocaleString()} {rows.length === 1 ? 'row' : 'rows'}
        </Typography>
      </Stack>
      {rows.length === 0 ? (
        empty
      ) : (
        <Box ref={scrollRef} sx={{ overflow: 'auto', maxHeight: 'max(320px, calc(100vh - 220px))', overscrollBehavior: 'contain' }} data-testid="bazaar-ledger-scroll">
          <Table size="small" stickyHeader sx={TABLE_SX}>
            <TableHead>
              <TableRow>
                {columns.map((c) =>
                  c.key === 'balance' ? (
                    <TableCell key={c.key} align="right" sx={{ width: widths.balance }}>
                      {c.label}
                    </TableCell>
                  ) : (
                    <SortHeadCell key={c.key} col={c.key} state={sort} align={c.right === true ? 'right' : 'left'} sx={{ width: widths[c.key] }} testid={`bazaar-ledger-sort-${c.key}`}>
                      {c.key === 'dir' && narrow ? 'Type and direction' : c.label}
                    </SortHeadCell>
                  )
                )}
              </TableRow>
            </TableHead>
            <TableBody>
              <Pad height={win.topPad} columns={columns.length} />
              {rows.slice(win.start, win.end).map((r) => (
                <LedgerTableRow key={r.id} r={r} iconId={r.item === null ? undefined : factsOf(r.item)?.iconId} shown={shown} narrow={narrow} onPick={onPick} />
              ))}
              <Pad height={win.bottomPad} columns={columns.length} />
            </TableBody>
          </Table>
        </Box>
      )}
      {src !== 'chat' && rows.length > 0 && (
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          Sale totals are what reached you, after the 5%. <i>Slanted</i> prices are worked out from the money, for the whole listing. Trade chat lines are only asks and offers, so they have no total.
        </Typography>
      )}
    </Stack>
  )
}
