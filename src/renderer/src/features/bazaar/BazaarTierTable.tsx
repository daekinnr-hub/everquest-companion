// BazaarTierTable — a combined item's tiers (shared/bazaarTiers.ts): what each was actually asked
// and offered at beside the estimate the combined +0 price gives it, so the guess can be checked
// against the tiers that were priced and read for the ones that were not.

import { type JSX } from 'react'
import { Box, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import { coinText } from '@shared/auctionLedger'
import { formatPlat, type CombinedTiers, type TierLine } from '@shared/bazaar'
import { namesUpNumbersDown, sortByColumn, TABLE_SORT_KEYS, type SortValue } from '@shared/tableSort'
import { SortHeadCell } from '../../lib/SortHeadCell'
import { useColumnSort, type ColumnSortSpec } from '../../lib/useTableSort'

type TierCol = 'tier' | 'asking' | 'offered' | 'offers' | 'sold' | 'paid' | 'estimate'
// The tiers start in their own order, lowest first: the Tier column ascending.
const SORT: ColumnSortSpec<TierCol> = { keys: ['tier', 'asking', 'offered', 'offers', 'sold', 'paid', 'estimate'], initial: { key: 'tier', dir: 'asc' }, natural: namesUpNumbersDown<TierCol>(['tier']) }
const value = (t: TierLine, k: TierCol): SortValue => t[k]

const own = (pp: number | null | undefined): string => (pp == null ? '-' : coinText(pp))

export default function BazaarTierTable({ c }: { c: CombinedTiers }): JSX.Element {
  const sort = useColumnSort(TABLE_SORT_KEYS.bazaarTiers, SORT)
  const tiers = sortByColumn(c.tiers, sort.sort, value, (t) => t.tier)
  return (
    <Box data-testid="bazaar-tiers">
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        Every tier read as +{c.at}: each tier adds about {Math.round((c.rate - 1) * 100)}% for this item
      </Typography>
      <Table size="small" sx={{ maxWidth: 720 }}>
        <TableHead>
          <TableRow>
            <SortHeadCell col="tier" state={sort} testid="bazaar-tiers-sort-tier">
              Tier
            </SortHeadCell>
            <SortHeadCell col="asking" state={sort} align="right" testid="bazaar-tiers-sort-asking">
              Asking
            </SortHeadCell>
            <SortHeadCell col="offered" state={sort} align="right" testid="bazaar-tiers-sort-offered">
              Offered
            </SortHeadCell>
            <SortHeadCell col="offers" state={sort} align="right" testid="bazaar-tiers-sort-offers">
              Offers
            </SortHeadCell>
            <SortHeadCell col="sold" state={sort} align="right" testid="bazaar-tiers-sort-sold">
              You sold
            </SortHeadCell>
            <SortHeadCell col="paid" state={sort} align="right" testid="bazaar-tiers-sort-paid">
              You paid
            </SortHeadCell>
            <SortHeadCell col="estimate" state={sort} align="right" testid="bazaar-tiers-sort-estimate">
              Estimate
            </SortHeadCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {tiers.map((t) => (
            <TableRow key={t.tier}>
              <TableCell>+{t.tier}</TableCell>
              <TableCell align="right">{formatPlat(t.asking)}</TableCell>
              <TableCell align="right">{formatPlat(t.offered)}</TableCell>
              <TableCell align="right">{t.offers}</TableCell>
              <TableCell align="right">{own(t.sold)}</TableCell>
              <TableCell align="right">{own(t.paid)}</TableCell>
              <TableCell align="right" sx={{ color: 'text.secondary' }}>
                {formatPlat(t.estimate)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  )
}
