// useLedger — the Auction House tab's ledger in two steps, as useAuctionItems does the list: every line of
// both sources built and ordered once per snapshot and kept across visits, then picked per filter.

import { useMemo } from 'react'
import { ledgerLines, ledgerOf, type Ledger, type LedgerLine, type LedgerQuery } from '@shared/auctionLedger'
import { kept, type Kept } from '../../lib/kept'
import { characterEpoch } from '../../lib/characterEpoch'
import type { TradeSnaps } from './useAuctionItems'

const linesSlot: Kept<LedgerLine[]> = { last: null }

export function keptLedgerLines({ chat, ah }: TradeSnaps): LedgerLine[] {
  return kept(linesSlot, [chat, ah, characterEpoch()], () => ledgerLines(ah, chat))
}

export function useLedger(lines: readonly LedgerLine[], q: LedgerQuery): Ledger {
  const { src, dir, days, today, minPrice, text, asksItem, itemKept } = q
  return useMemo(
    () => ledgerOf(lines, { src, dir, days, today, minPrice, text, asksItem, ...(itemKept === undefined ? {} : { itemKept }) }),
    [lines, src, dir, days, today, minPrice, text, asksItem, itemKept]
  )
}
