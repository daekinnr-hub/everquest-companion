// AuctionTiles — what the filters add up to: platinum in, out and net, and how many trade chat offers were heard.
// The offers stand apart on purpose: what somebody asked in chat is never counted as money.

import type { JSX } from 'react'
import { Box, Stack, Typography } from '@mui/material'
import { awaySales, coinText, ledgerTotals, NAME_AWAY_SALES, signedCoin, type Ledger } from '@shared/auctionLedger'
import type { TradeSource } from '@shared/bazaarSavedSearch'
import { StatTile } from '../../lib/StatTile'

const many = (n: number, one: string): string => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`

export function AuctionTiles({ ledger, src }: { ledger: Ledger; src: TradeSource }): JSX.Element {
  const t = ledgerTotals(ledger.rows)
  const net = t.in - t.out
  const away = src === 'chat' ? 0 : awaySales(ledger)
  return (
    <Stack spacing={0.75}>
      <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' }} data-testid="bazaar-tiles">
        {src !== 'chat' && (
          <>
            <StatTile label="In" value={signedCoin(t.in)} accent="success.main" sub={`${many(t.sales, 'sale')}, after ${coinText(t.commission)} went to the 5%`} testId="bazaar-tile-in" valueTestId="bazaar-in" minWidth={0} />
            <StatTile label="Out" value={signedCoin(-t.out)} accent="error.main" sub={`${many(t.purchases, 'purchase')}, ${many(t.bought, 'item')}`} testId="bazaar-tile-out" valueTestId="bazaar-out" minWidth={0} />
            <StatTile label="Net" value={signedCoin(net)} accent={net < 0 ? 'error.main' : 'success.main'} sub="sales less purchases" testId="bazaar-tile-net" valueTestId="bazaar-net" minWidth={0} />
          </>
        )}
        {src !== 'ah' && <StatTile label="Trade chat offers" value={t.offers.toLocaleString()} accent="info.main" sub="asking prices, never counted as money" testId="bazaar-tile-offers" valueTestId="bazaar-offers-count" minWidth={0} />}
      </Box>
      {ledger.leftOut > 0 && (
        <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="bazaar-left-out">
          {many(ledger.leftOut, 'sale')} made while you were away, {coinText(ledger.leftOutNet)}, {ledger.leftOut === 1 ? 'is' : 'are'} left out: the log does not name {ledger.leftOut === 1 ? 'its item' : 'their items'}, so an item filter cannot keep{' '}
          {ledger.leftOut === 1 ? 'it' : 'them'}.
        </Typography>
      )}
      {away > 0 && (
        <Typography variant="caption" sx={{ color: 'text.secondary' }} data-testid="bazaar-name-away">
          {many(away, 'sale')} made while you were away {away === 1 ? 'has' : 'have'} no item name. To name such sales: {NAME_AWAY_SALES}
        </Typography>
      )}
    </Stack>
  )
}
