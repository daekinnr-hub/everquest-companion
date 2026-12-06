// loot/CurrenciesView.tsx — the Loot tab's Currencies section (owner, 2026-12-06): every item of the game's Storage >
// Currencies window, then the tokens and the void mote the inventory export holds, each with its count and where the
// count came from. The rules are shared/currencyWindow.ts; this file only gathers the inputs and draws the table.
//
// A MOTE OR FRAGMENT IS NEVER COUNTED FROM THE LOG: spell and gear upgrades spend them without a line (0.1.65 said
// 1,057 Mote of Major Potential, the window said 0). Until a screen read of the currency window has seen a row, it
// says "unknown".

import { useMemo, type JSX } from 'react'
import { Box, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import type { ProgressionSnap } from '@shared/types'
import { currencyRows, type CurrencyRow, type CurrencySource } from '@shared/currencyWindow'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS, type SortValue } from '@shared/tableSort'
import { useModule } from '../../lib/useModule'
import { itemCountKey } from '../../lib/itemName'
import { formatDateTime } from '../../lib/formatDate'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'
import { useLockoutWeek } from '../bosses/useLockoutWeek'
import { useCurrencyInputs } from '../posky/useProgress'
import { useCurrencyReads } from './useCurrencyReads'

type Col = 'name' | 'count' | 'from' | 'when'
const SPEC: ColumnSortSpec<Col> = { keys: ['name', 'count', 'from', 'when'], initial: null, natural: namesUpNumbersDown<Col>(['name', 'from']) }

const FROM: Record<CurrencySource, string> = {
  screen: 'Screen read',
  ledger: 'Log: looted less handed in',
  export: 'Inventory export',
  estimate: 'Export + log (estimate)',
  unknown: 'Unknown'
}

/** What an unknown row asks for. */
function unknownHint(r: CurrencyRow): string {
  return r.group === 'token' ? 'Run /outputfile inventory with the bank open' : 'Snapshot or paste the currency window to read it'
}

function sortValue(r: CurrencyRow, col: Col): SortValue {
  if (col === 'name') return r.shown
  if (col === 'count') return r.count
  if (col === 'from') return FROM[r.source]
  return r.at
}

/** The rows: 44 of them over the held counts' own currency ledger (progressFolds.heldItemsOf), never a second fold of
 *  the loot ledger, so a progress write costs only this table. */
function useRows(): CurrencyRow[] {
  const { currency: runes, progress } = useCurrencyInputs()
  const reads = useCurrencyReads()
  const prog = useModule<ProgressionSnap>('progression')
  const voidGiven = prog?.voidTs
  // the week ticks (once a minute), so a window left open over the Tuesday reset rolls to the new week
  const weekStart = useLockoutWeek(true).week.start
  return useMemo(() => {
    const src = progress?.inventorySource
    const exportAt = src?.generatedAt ?? (src ? Date.parse(src.loadedAt) : undefined)
    return currencyRows(
      {
        screen: reads,
        runes,
        exported: src ? (progress?.inventory ?? {}) : null,
        ...(exportAt === undefined || Number.isNaN(exportAt) ? {} : { exportAt }),
        voidGiven: voidGiven ?? [],
        weekStart
      },
      itemCountKey
    )
  }, [runes, progress, reads, voidGiven, weekStart])
}

function CurrencyLine({ r }: { r: CurrencyRow }): JSX.Element {
  return (
    <TableRow data-testid="currency-row" data-item={r.item}>
      <TableCell>
        {r.shown}
        {r.note !== undefined && (
          <Typography variant="caption" component="div" sx={{ color: 'text.secondary' }}>
            {r.note}
          </Typography>
        )}
      </TableCell>
      <TableCell align="right" data-testid="currency-count">
        {r.count === null ? '?' : r.count.toLocaleString('en-US')}
      </TableCell>
      <TableCell>{r.source === 'unknown' ? `Unknown: ${unknownHint(r)}` : FROM[r.source]}</TableCell>
      <TableCell sx={{ whiteSpace: 'nowrap' }}>{r.at === undefined ? '' : formatDateTime(r.at)}</TableCell>
    </TableRow>
  )
}

export default function CurrenciesView(): JSX.Element {
  const rows = useRows()
  const sort = useColumnSort(TABLE_SORT_KEYS.lootCurrencies, SPEC)
  const shown = sortByColumn(rows, sort.sort, sortValue, (r) => r.shown)
  return (
    <Stack spacing={1.5} sx={{ minHeight: 0, height: '100%' }} data-testid="currencies-view">
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        Everything in the game&apos;s Storage &gt; Currencies window, then the tokens your inventory export holds. Motes
        and fragments are spent on spell and gear upgrades without a log line, so the app shows them only from a screen
        read of that window: open it, then press the camera on the Events overlay, or snip it and paste it here. A read
        updates only the rows it saw. Wind Runes count from the log.
      </Typography>
      <Box sx={{ overflow: 'auto', minHeight: 0, flex: 1 }}>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              <SortHeadCell col="name" state={sort}>Name</SortHeadCell>
              <SortHeadCell col="count" state={sort} align="right">Count</SortHeadCell>
              <SortHeadCell col="from" state={sort}>From</SortHeadCell>
              <SortHeadCell col="when" state={sort}>When</SortHeadCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {shown.map((r) => (
              <CurrencyLine key={r.item} r={r} />
            ))}
          </TableBody>
        </Table>
      </Box>
    </Stack>
  )
}
