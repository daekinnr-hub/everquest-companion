// AuctionGraphs — the Auction House tab's four graphs, each titled with the question it answers (owner, 2026-12-16):
// Am I making money? What sells for me? Did I buy below what a merchant pays? Is trade chat still busy? They follow
// the filters above, stand over the list (owner: "move graphs to top"), and fold away. What they draw is shared/auctionGraphs.ts; the plots are AuctionPlots.tsx.

import { type JSX, type ReactNode, memo, useMemo, useState } from 'react'
import { Box, Button, Paper, Stack, Typography } from '@mui/material'
import type { MerchantPrice } from '@shared/auctionHouse'
import { bargainsOf, bestSellers, chatWeeks, moneyDays, offersThisWeek } from '@shared/auctionGraphs'
import { awaySales, coinText, ledgerTotals, signedCoin, type Ledger, type LedgerTotals } from '@shared/auctionLedger'
import type { TradeSource } from '@shared/bazaarSavedSearch'
import { ViewToggle } from '../../components/ViewToggle'
import { useBoolPref } from '../combat/useCombatPrefs'
import { BargainPlot, BusyPlot, MoneyPlot, SellerPlot } from './AuctionPlots'
import { ASK_COLOR, HATCH, MarkIcon, OFFER_COLOR, OWN_COLOR, PLAIN_LINE, TRADE_COLOR } from './auctionMarks'

const HIDDEN_KEY = 'eq.bazaar.graphsHidden'
/** Rows a bar graph opens with; the rest are one press away. */
const TOP = 7

const many = (n: number, one: string): string => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`

interface CardProps {
  title: string
  sub: string
  /** Buttons over the plot. */
  tools?: ReactNode
  legend?: ReactNode
  testId: string
  children: ReactNode
}

function GraphCard({ title, sub, tools, legend, testId, children }: CardProps): JSX.Element {
  return (
    <Paper variant="outlined" sx={{ p: 1.5, minWidth: 0 }} data-testid={testId}>
      <Typography variant="subtitle1" sx={{ fontWeight: 600, lineHeight: 1.3 }}>
        {title}
      </Typography>
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1 }}>
        {sub}
      </Typography>
      {tools !== undefined && (
        <Stack direction="row" spacing={1} sx={{ mb: 1, alignItems: 'center', flexWrap: 'wrap' }} useFlexGap>
          {tools}
        </Stack>
      )}
      {legend !== undefined && (
        <Stack direction="row" spacing={2} sx={{ mb: 0.5, flexWrap: 'wrap' }} useFlexGap>
          {legend}
        </Stack>
      )}
      {children}
    </Paper>
  )
}

function Swatch({ fill, label }: { fill: string; label: string }): JSX.Element {
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
      <Box sx={{ width: 12, height: 12, borderRadius: 0.5, background: fill }} />
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        {label}
      </Typography>
    </Stack>
  )
}

function TopButton({ all, total, onAll }: { all: boolean; total: number; onAll: (all: boolean) => void }): JSX.Element | null {
  if (total <= TOP) return null
  return (
    <Button size="small" onClick={() => onAll(!all)}>
      {all ? `Top ${String(TOP)}` : `All ${total.toLocaleString()}`}
    </Button>
  )
}

const Quiet = ({ children }: { children: string }): JSX.Element => (
  <Typography variant="body2" sx={{ color: 'text.secondary', py: 2 }}>
    {children}
  </Typography>
)

interface GraphProps {
  ledger: Ledger
  totals: LedgerTotals
  today: string
}

function MoneyCard({ ledger, totals, today }: GraphProps): JSX.Element {
  const days = useMemo(() => moneyDays(ledger.rows, today), [ledger, today])
  const net = totals.in - totals.out
  const sub = days.length === 0 ? 'Nothing bought or sold here.' : `${net < 0 ? 'Down' : 'Up'} ${coinText(Math.abs(net))}: ${coinText(totals.in)} in, ${coinText(totals.out)} out. Top: running total. Bottom: each day.`
  return (
    <GraphCard
      title="Am I making money?"
      sub={sub}
      testId="bazaar-graph-money"
      legend={
        <>
          <Swatch fill={OWN_COLOR.sold} label="Sold while playing" />
          <Swatch fill={HATCH} label="Sold while away, on the day you picked it up" />
          <Swatch fill={OWN_COLOR.paid} label="Bought" />
        </>
      }
    >
      {days.length === 0 ? <Quiet>No sales or purchases to draw.</Quiet> : <MoneyPlot days={days} />}
    </GraphCard>
  )
}

function SellerCard({ ledger, totals }: GraphProps): JSX.Element {
  const [by, setBy] = useState<'net' | 'count'>('net')
  const [all, setAll] = useState(false)
  const sellers = useMemo(() => bestSellers(ledger.rows, by), [ledger, by])
  const away = awaySales(ledger)
  const named = totals.sales - (away - ledger.leftOut)
  const missing = away === 0 ? '' : ` ${many(away, 'sale')} made while you were away ${away === 1 ? 'is' : 'are'} not here: the log never names ${away === 1 ? 'it' : 'them'}.`
  return (
    <GraphCard
      title="What sells for me?"
      sub={`${many(named, 'sale')} of ${many(sellers.length, 'item')}.${missing}`}
      testId="bazaar-graph-sellers"
      tools={
        <>
          <ViewToggle
            label="Rank by"
            value={by}
            options={[
              { value: 'net', label: 'By platinum' },
              { value: 'count', label: 'By count' }
            ]}
            onChange={setBy}
          />
          <TopButton all={all} total={sellers.length} onAll={setAll} />
        </>
      }
    >
      {sellers.length === 0 ? <Quiet>No sales with a known item to draw.</Quiet> : <SellerPlot sellers={all ? sellers : sellers.slice(0, TOP)} by={by} />}
    </GraphCard>
  )
}

function BargainCard({ ledger, merchants }: GraphProps & { merchants: readonly MerchantPrice[] }): JSX.Element {
  const [all, setAll] = useState(false)
  const b = useMemo(() => bargainsOf(ledger.rows, merchants), [ledger, merchants])
  const more = b.unknown === 0 ? '' : ` ${b.unknown.toLocaleString()} more ${b.unknown === 1 ? 'has' : 'have'} no merchant price in your log.`
  return (
    <GraphCard
      title="Did I buy below what a merchant pays?"
      sub={b.known === 0 ? 'No purchase here has a merchant price in your log.' : `${b.under.toLocaleString()} of ${many(b.known, 'purchase')} ${b.under === 1 ? 'was' : 'were'} below, ${signedCoin(b.gain)} over ${many(b.count, 'item')}.${more}`}
      testId="bazaar-graph-bargains"
      tools={b.items.length > TOP ? <TopButton all={all} total={b.items.length} onAll={setAll} /> : undefined}
      legend={
        b.known === 0 ? undefined : (
          <>
            <Stack direction="row" spacing={0.25} sx={{ alignItems: 'center' }}>
              <MarkIcon kind="paid" />
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                You paid, on average
              </Typography>
            </Stack>
            <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
              <Box sx={{ width: 3, height: 14, bgcolor: PLAIN_LINE }} />
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                A merchant pays
              </Typography>
            </Stack>
          </>
        )
      }
    >
      {b.known === 0 ? <Quiet>Put an item in a merchant&apos;s sell slot and its price is kept.</Quiet> : <BargainPlot items={all ? b.items : b.items.slice(0, TOP)} />}
    </GraphCard>
  )
}

function BusyCard({ ledger, totals, today }: GraphProps): JSX.Element {
  const weeks = useMemo(() => chatWeeks(ledger.rows, today), [ledger, today])
  return (
    <GraphCard
      title="Is trade chat still busy?"
      sub={`${many(totals.offers, 'offer')} heard, ${offersThisWeek(ledger.rows, today).toLocaleString()} in the last 7 days. One column a week.`}
      testId="bazaar-graph-busy"
      legend={
        <>
          <Swatch fill={ASK_COLOR} label="Selling" />
          <Swatch fill={OFFER_COLOR} label="Buying" />
          <Swatch fill={TRADE_COLOR} label="Trading" />
        </>
      }
    >
      {weeks.length === 0 ? <Quiet>No trade chat offers to draw.</Quiet> : <BusyPlot weeks={weeks} />}
    </GraphCard>
  )
}

interface Props {
  ledger: Ledger
  src: TradeSource
  today: string
  merchants: readonly MerchantPrice[]
}

/** Memoized: typing in the search draws the letter before the graphs follow. */
export const AuctionGraphs = memo(function AuctionGraphs({ ledger, src, today, merchants }: Props): JSX.Element {
  const [hidden, setHidden] = useBoolPref(HIDDEN_KEY, false)
  const totals = useMemo(() => ledgerTotals(ledger.rows), [ledger])
  const of = { ledger, totals, today }
  return (
    <Stack spacing={1} data-testid="bazaar-graphs">
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
        <Typography variant="h6">Graphs</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          They follow the filters above.
        </Typography>
        <Button size="small" onClick={() => setHidden(!hidden)} data-testid="bazaar-graphs-toggle">
          {hidden ? 'Show graphs' : 'Hide graphs'}
        </Button>
      </Stack>
      {!hidden && (
        <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: 'repeat(auto-fit, minmax(min(420px, 100%), 1fr))', alignItems: 'start' }}>
          {src !== 'chat' && <MoneyCard {...of} />}
          {src !== 'chat' && <SellerCard {...of} />}
          {src !== 'chat' && <BargainCard {...of} merchants={merchants} />}
          {src !== 'ah' && <BusyCard {...of} />}
        </Box>
      )}
    </Stack>
  )
})
