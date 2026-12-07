// loot/CurrenciesView.tsx — the Loot tab's Currencies section (owner, 2026-12-06): every item of the game's Storage >
// Currencies window, then the tokens and the void mote the inventory export holds, each with its count and where the
// count came from. The rules are shared/currencyWindow.ts; this file gathers the inputs and draws the table.
//
// A MOTE OR FRAGMENT IS NEVER COUNTED FROM THE LOG: spell and gear upgrades spend them without a line (0.1.65 said
// 1,057 Mote of Major Potential, the window said 0). Until a screen read of the currency window has seen a row, it
// says "Unknown", and its hover says how to fill it in.
//
// THE WORDS ARE FEW ON PURPOSE (owner, 2026-12-06: "some of this info is useless, what the heck does looted less handed
// in mean"; "Just say 'All currencies and tokens'"). A row is an item like any other: its icon, the item hover, and a
// click that opens the item's page (the drill-down dialog the Mobs tab's drops open).

import { useMemo, useState, type JSX } from 'react'
import { Box, Button, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import ContentPasteIcon from '@mui/icons-material/ContentPaste'
import type { ProgressionSnap } from '@shared/types'
import { ACQUIRED_HEAD_HINT, ACQUIRED_UNKNOWN_HINT, arrivalMoves, currencyHint, currencyRows, currencySourceText, currencyUse, searchCurrencyRows, type CurrencyRow } from '@shared/currencyWindow'
import { EMPTY_TERM_SEARCH, matchWords, searchWords, type TermSearch } from '@shared/searchTerms'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS, type SortValue } from '@shared/tableSort'
import { ChipTermSearch } from '../../components/ChipTermSearch'
import { ClearFilters } from '../../lib/ClearFilters'
import { useModule } from '../../lib/useModule'
import { itemCountKey } from '../../lib/itemName'
import { formatDateTime } from '../../lib/formatDate'
import { ItemIcon } from '../../lib/ItemIcon'
import { KnownItemTooltip } from '../../lib/KnownItemTooltip'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { Tooltip } from '../../lib/Tooltip'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import { useFilterState } from '../../lib/useViewHistory'
import { useLockoutWeek } from '../bosses/useLockoutWeek'
import { ItemDrillDown } from '../mobs/MobDropRow'
import { useCurrencyInputs } from '../posky/useProgress'
import { useCurrencyReads } from './useCurrencyReads'
import { useCurrencyPaste } from './useCurrencyPaste'
import { pasteStateText, type PasteState } from './currencyReads'
import { withTokenNotes } from '@shared/reincarnationTokens'
import { exportInstant, useTokenStatus } from './useTokenStatus'

type Col = 'name' | 'count' | 'acquired' | 'use' | 'from'
const SPEC: ColumnSortSpec<Col> = { keys: ['name', 'count', 'acquired', 'use', 'from'], initial: null, natural: namesUpNumbersDown<Col>(['name', 'use', 'from']) }

function sortValue(r: CurrencyRow, col: Col): SortValue {
  if (col === 'name') return r.shown
  if (col === 'count') return r.count
  if (col === 'acquired') return r.acquired
  if (col === 'use') return currencyUse(r)
  return currencySourceText(r)
}

/** The rows: 44 of them over the held counts' own currency ledger (progressFolds.heldItemsOf), never a second fold of
 *  the loot ledger, so a progress write costs only this table. */
function useRows(): CurrencyRow[] {
  const { currency: runes, progress } = useCurrencyInputs()
  const reads = useCurrencyReads()
  const prog = useModule<ProgressionSnap>('progression')
  const voidGiven = prog?.voidTs
  // every arrival line (given, placed in your inventory, a parcel, bought with a currency) and every currency a buy
  // spent, per item key (a few hundred rows over months)
  const arrivals = useMemo(() => arrivalMoves(prog, itemCountKey), [prog])
  // the week ticks (once a minute), so a window left open over the Tuesday reset rolls to the new week
  const weekStart = useLockoutWeek(true).week.start
  // the token rows' notes: "Held, so none given this week", "Held: 8 crawls this week wasted" (layout C, 2026-12-06)
  const tokens = useTokenStatus()
  const rows = useMemo(() => {
    const src = progress?.inventorySource
    const exportAt = exportInstant(src)
    return currencyRows(
      {
        screen: reads,
        runes,
        exported: src ? (progress?.inventory ?? {}) : null,
        ...(exportAt === undefined ? {} : { exportAt }),
        voidGiven: voidGiven ?? [],
        weekStart,
        arrivals
      },
      itemCountKey
    )
  }, [runes, progress, reads, voidGiven, weekStart, arrivals])
  return useMemo(() => withTokenNotes(rows, tokens), [rows, tokens])
}

/** Text with its hover, or the text alone when it needs none. */
function Hinted({ text, hint }: { text: string; hint: string | undefined }): JSX.Element {
  if (hint === undefined) return <>{text}</>
  return (
    <Tooltip title={hint}>
      <Box component="span" sx={{ textDecoration: 'underline dotted', textUnderlineOffset: 3 }}>
        {text}
      </Box>
    </Tooltip>
  )
}

function CurrencyLine({ r, onOpen }: { r: CurrencyRow; onOpen: (item: string) => void }): JSX.Element {
  const hint = currencyHint(r)
  const source = currencySourceText(r)
  return (
    <TableRow hover data-testid="currency-row" data-item={r.item} onClick={() => onOpen(r.item)} sx={{ cursor: 'pointer' }}>
      <TableCell>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
          <ItemIcon name={r.item} />
          <Box sx={{ minWidth: 0 }}>
            <KnownItemTooltip name={r.item} clickThrough>
              <Box component="span">{r.shown}</Box>
            </KnownItemTooltip>
            {r.note !== undefined && (
              <Typography variant="caption" component="div" sx={{ color: 'text.secondary' }}>
                {r.note}
              </Typography>
            )}
          </Box>
        </Stack>
      </TableCell>
      <TableCell align="right" data-testid="currency-count">
        {r.count === null ? <Hinted text="Unknown" hint={hint} /> : r.count.toLocaleString('en-US')}
      </TableCell>
      <TableCell align="right" data-testid="currency-acquired">
        {r.acquired === null ? <Hinted text="-" hint={ACQUIRED_UNKNOWN_HINT} /> : r.acquired.toLocaleString('en-US')}
      </TableCell>
      <TableCell sx={{ color: 'text.secondary' }}>{currencyUse(r)}</TableCell>
      <TableCell data-testid="currency-from">
        {source !== '' && <Hinted text={source} hint={hint} />}
        {source !== '' && r.at !== undefined && (
          <Box component="span" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
            {` · ${formatDateTime(r.at)}`}
          </Box>
        )}
      </TableCell>
    </TableRow>
  )
}

function PasteLine({ state, onPaste }: { state: PasteState; onPaste: () => void }): JSX.Element {
  const text = pasteStateText(state)
  const bad = state.kind === 'failed' || state.kind === 'none'
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
      <Button size="small" variant="outlined" startIcon={<ContentPasteIcon />} onClick={onPaste} disabled={state.kind === 'busy'} data-testid="currency-paste">
        Paste screenshot
      </Button>
      {text !== '' && (
        <Typography variant="body2" role="status" sx={{ color: bad ? 'warning.main' : 'text.secondary' }} data-testid="currency-paste-status">
          {text}
        </Typography>
      )}
    </Stack>
  )
}

export default function CurrenciesView({ onOpenLoot }: { onOpenLoot?: (item: string) => void }): JSX.Element {
  const rows = useRows()
  const sort = useColumnSort(TABLE_SORT_KEYS.lootCurrencies, SPEC)
  const [search, setSearch] = useFilterState<TermSearch>('loot', 'currencySearch', EMPTY_TERM_SEARCH)
  const [open, setOpen] = useState<string | null>(null)
  const { state, pasteClipboard } = useCurrencyPaste()
  const match = matchWords(searchWords(search), search.mode)
  const kept = searchCurrencyRows(rows, match)
  const shown = sortByColumn(kept, sort.sort, sortValue, (r) => r.shown)
  return (
    <Stack spacing={1.5} sx={{ minHeight: 0, height: '100%' }} data-testid="currencies-view" data-paste-owner="currencies">
      <Box>
        <Typography variant="subtitle1">All currencies and tokens</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          * Take screenshots of your Currencies window and paste them here
        </Typography>
      </Box>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap>
        <ChipTermSearch label="Search currencies" value={search} onChange={setSearch} testId="currency-search" />
        <ClearFilters view="loot" />
        <PasteLine state={state} onPaste={pasteClipboard} />
      </Stack>
      <Box sx={{ overflow: 'auto', minHeight: 0, flex: 1 }}>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              <SortHeadCell col="name" state={sort}>Name</SortHeadCell>
              <SortHeadCell col="count" state={sort} align="right">Count</SortHeadCell>
              <SortHeadCell col="acquired" state={sort} align="right">
                <Tooltip title={ACQUIRED_HEAD_HINT}>
                  <span>Total acquired</span>
                </Tooltip>
              </SortHeadCell>
              <SortHeadCell col="use" state={sort}>Used for</SortHeadCell>
              <SortHeadCell col="from" state={sort}>From</SortHeadCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {shown.map((r) => (
              <CurrencyLine key={r.item} r={r} onOpen={setOpen} />
            ))}
          </TableBody>
        </Table>
      </Box>
      {open !== null && <ItemDrillDown item={open} onClose={() => setOpen(null)} {...(onOpenLoot === undefined ? {} : { onOpenLoot })} />}
    </Stack>
  )
}
