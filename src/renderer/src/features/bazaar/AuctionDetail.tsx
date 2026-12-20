// AuctionDetail — the picked item: what the player got and paid for it, what trade chat asks and offers, and what a
// merchant pays, each now, over the week and predicted; its watch; its price by day and by time of day; and who is
// offering it. Under By item it folds to a slim bar, as the Bazaar's panel did; over the ledger it closes.

import { type JSX, type ReactNode, memo } from 'react'
import { Box, Button, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material'
import { coinText, signedCoin, type LedgerLine } from '@shared/auctionLedger'
import { askingRange, itemVerdict, ownPriceText, ownTotals, weekAverage } from '@shared/auctionItems'
import { formatPlat, isOwn, offersIn, type BazaarItem, type OwnTrade } from '@shared/bazaar'
import type { TradeSource } from '@shared/bazaarSavedSearch'
import AuctionItemLines from './AuctionItemLines'
import { MarkIcon, type MarkKind } from './auctionMarks'
import { dayText } from './auctionText'
import { BazaarChart } from './BazaarChart'
import { HiddenDetail, HideDetailButton } from './BazaarDetailToggle'
import { BazaarHoursChart } from './BazaarHoursChart'
import { ItemName, nameOf } from './BazaarItemCells'
import { Move } from './BazaarMove'
import BazaarTierTable from './BazaarTierTable'
import BazaarWatchPanel from './BazaarWatchPanel'

const PRICE_HEADS = ['Price for one', 'Now', '7-day average', 'Predicted today']

interface PriceLine {
  mark?: MarkKind
  label: string
  now: string
  week?: string
  predicted?: string
  move?: number | null
}

function PriceRow({ p }: { p: PriceLine }): JSX.Element {
  return (
    <TableRow>
      <TableCell>
        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', whiteSpace: 'nowrap' }}>
          {p.mark === undefined ? <Box sx={{ width: 16 }} /> : <MarkIcon kind={p.mark} />}
          <span>{p.label}</span>
        </Stack>
      </TableCell>
      <TableCell align="right" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
        {p.now} {p.move !== undefined && <Move f={p.move} />}
      </TableCell>
      <TableCell align="right">{p.week ?? ''}</TableCell>
      <TableCell align="right">{p.predicted ?? ''}</TableCell>
    </TableRow>
  )
}

const exact = (pp: number | null | undefined): string => (pp == null ? '-' : coinText(pp))

/** The player's own prices first, then trade chat's, then the merchant's. */
function Prices({ item, src, today }: { item: BazaarItem; src: TradeSource; today: string }): JSX.Element {
  const own = item.own
  const week = (trades: readonly OwnTrade[] | undefined): string => exact(weekAverage(trades ?? [], today))
  const last = (trades: readonly OwnTrade[] | undefined): string => (trades?.[0] === undefined ? '-' : ownPriceText(trades[0]))
  return (
    <Table size="small" sx={{ flex: '3 1 440px', width: 'auto', '& th, & td': { px: 1 } }} data-testid="bazaar-prices">
      <TableHead>
        <TableRow>
          {PRICE_HEADS.map((h, i) => (
            <TableCell key={h} align={i === 0 ? 'left' : 'right'}>
              {h}
            </TableCell>
          ))}
        </TableRow>
      </TableHead>
      <TableBody>
        {src !== 'chat' && <PriceRow p={{ mark: 'sold', label: 'You sold', now: last(own?.sold), week: week(own?.sold), predicted: '-' }} />}
        {src !== 'chat' && <PriceRow p={{ mark: 'paid', label: 'You paid', now: last(own?.paid), week: week(own?.paid), predicted: '-' }} />}
        {src !== 'ah' && <PriceRow p={{ mark: 'ask', label: 'Asking (selling)', now: formatPlat(item.asking), week: formatPlat(item.askingAvg), predicted: formatPlat(item.askingPredicted), move: item.askingMove }} />}
        {src !== 'ah' && <PriceRow p={{ mark: 'offer', label: 'Offered (buying)', now: formatPlat(item.offered), week: formatPlat(item.offeredAvg), predicted: formatPlat(item.offeredPredicted) }} />}
        {src !== 'chat' && <PriceRow p={{ label: 'A merchant pays', now: exact(own?.merchant) }} />}
      </TableBody>
    </Table>
  )
}

function Fact({ label, value, children }: { label: string; value: string; children?: ReactNode }): JSX.Element {
  return (
    <Box>
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        {label}
      </Typography>
      <Typography variant="h6" sx={{ lineHeight: 1.2 }}>
        {value}
      </Typography>
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        {children}
      </Typography>
    </Box>
  )
}

function ChatFacts({ item }: { item: BazaarItem }): JSX.Element {
  const range = askingRange(item)
  return (
    <>
      <Fact label="Asking range" value={range === null ? '-' : `${formatPlat(range[0])} to ${formatPlat(range[1])}`} />
      <Fact label="Offers heard" value={String(offersIn(item))}>
        {offersIn(item) > 0 && `${item.sellOffers} selling, ${item.buyOffers} buying${item.trades > 0 ? `, ${item.trades} trade` : ''}`}
      </Fact>
    </>
  )
}

function OwnFacts({ item }: { item: BazaarItem }): JSX.Element {
  const t = ownTotals(item.own)
  return (
    <>
      <Fact label="You sold" value={t.sold.toLocaleString()}>
        {t.sold > 0 && signedCoin(t.soldNet)}
      </Fact>
      <Fact label="You bought" value={t.bought.toLocaleString()}>
        {t.bought > 0 && signedCoin(-t.boughtFor)}
      </Fact>
    </>
  )
}

function Facts({ item, src }: { item: BazaarItem; src: TradeSource }): JSX.Element {
  return (
    <Box sx={{ flex: '2 1 300px', display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 2, rowGap: 1, alignContent: 'start' }}>
      {src !== 'ah' && <ChatFacts item={item} />}
      {src !== 'chat' && <OwnFacts item={item} />}
    </Box>
  )
}

/** Last seen, and what a combined entry's prices stand for. */
function underName(item: BazaarItem): string {
  const c = item.combined
  const tiers = c === undefined ? '' : `all tiers, priced as +${String(c.at)}${c.atSeen || item.points.length === 0 ? '' : ` (an estimate: nobody listed +${String(c.at)})`} · `
  return `${tiers}last seen ${dayText(item.lastDay)}`
}

export interface AuctionDetailProps {
  item: BazaarItem
  src: TradeSource
  today: string
  /** The newest day trade chat was heard, where its predictions are read. */
  chatDay: string | null
  /** The Filters panel's switch, which the time-of-day chart honours too. */
  ignoreOutliers: boolean
  /** The item's own ledger lines, oldest first. */
  lines: readonly LedgerLine[]
  /** Sales made while away in the days shown: they have no item, so none can be drawn here. */
  awaySales: number
  onOpenLoot: (item: string) => void
  /** Folded to a bar, under By item; over the ledger the panel closes instead. */
  fold?: { hidden: boolean; setHidden: (hidden: boolean) => void }
  onClose: () => void
}

function Notes({ item }: { item: BazaarItem }): JSX.Element | null {
  if (item.points.length === 0) return null
  return (
    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
      Predicted: a trend through the last ten priced days, newer and busier days counting more, kept within half to double the recent median.
      {item.outliers > 0 && ` ${String(item.outliers)} price${item.outliers === 1 ? '' : 's'} more than four times away from the usual one ${item.outliers === 1 ? 'is' : 'are'} left out.`}
    </Typography>
  )
}

/** Memoized: a keystroke in the search must not redraw two charts and the offers. */
export const AuctionDetail = memo(function AuctionDetail(p: AuctionDetailProps): JSX.Element {
  const { item, src, fold } = p
  if (fold?.hidden === true) return <HiddenDetail name={nameOf(item)} onShow={() => fold.setHidden(false)} />
  const says = itemVerdict(item)
  return (
    <Paper variant="outlined" sx={{ p: 2 }} data-testid="bazaar-detail">
      <Stack spacing={1.5}>
        <Stack direction="row" sx={{ alignItems: 'baseline', flexWrap: 'wrap' }} spacing={1.5} useFlexGap>
          <Typography variant="h6" component="div">
            <ItemName item={item} bold onOpenLoot={p.onOpenLoot} />
          </Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {underName(item)}
          </Typography>
          {fold === undefined ? (
            <Button size="small" onClick={p.onClose} sx={{ ml: 'auto' }} data-testid="bazaar-close-detail">
              Close
            </Button>
          ) : (
            <HideDetailButton onHide={() => fold.setHidden(true)} />
          )}
        </Stack>
        {says !== '' && (
          <Typography variant="body2" data-testid="bazaar-verdict">
            {says}
          </Typography>
        )}
        <Stack direction="row" spacing={3} sx={{ flexWrap: 'wrap', alignItems: 'flex-start' }} useFlexGap>
          <Prices item={item} src={src} today={p.today} />
          <Facts item={item} src={src} />
        </Stack>
        {item.combined !== undefined && <BazaarTierTable c={item.combined} />}
        <BazaarWatchPanel item={item} />
        <Stack direction="row" spacing={3} sx={{ flexWrap: 'wrap', alignItems: 'flex-start' }} useFlexGap>
          <Box sx={{ flex: '2 1 400px', minWidth: 0 }}>
            <BazaarChart item={item} endDay={p.chatDay} />
          </Box>
          <Box sx={{ flex: '1 1 320px', minWidth: 0 }}>
            <BazaarHoursChart item={item} ignoreOutliers={p.ignoreOutliers} />
          </Box>
        </Stack>
        {p.awaySales > 0 && (
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {p.awaySales.toLocaleString()} sale{p.awaySales === 1 ? '' : 's'} made while you were away {p.awaySales === 1 ? 'has' : 'have'} no item in the log, so {p.awaySales === 1 ? 'it is' : 'they are'} not here.
          </Typography>
        )}
        {/* Keyed by the item: a Who pick belongs to the item it was made on (review, 2026-10-13). */}
        <AuctionItemLines key={item.key} lines={p.lines} quotes={item.quotes} title={isOwn(item) ? 'Who is offering, and your own trades' : 'Who is offering'} scale={item.combined} />
        <Notes item={item} />
      </Stack>
    </Paper>
  )
})
