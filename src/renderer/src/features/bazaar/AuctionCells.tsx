// AuctionCells — the small pieces the ledger, the By item list and the picked item's panel all draw: which side a
// line is from, what it did, and the player's own money.

import type { JSX } from 'react'
import { Box, Chip } from '@mui/material'
import { LEDGER_DIR_LABEL, LEDGER_SRC_LABEL, signedCoin, type LedgerSource } from '@shared/auctionLedger'
import type { TradeDir } from '@shared/bazaar'
import { ASK_COLOR, OFFER_COLOR, OWN_COLOR } from './auctionMarks'

const SHORT: Record<LedgerSource, string> = { ah: 'AH', chat: 'Chat' }

/** `Auction House` or `Trade chat`; `short` for the list, where both can stand on one row. */
export function SourceTag({ src, short = false }: { src: LedgerSource; short?: boolean }): JSX.Element {
  return <Chip size="small" variant="outlined" color={src === 'ah' ? 'primary' : 'info'} label={short ? SHORT[src] : LEDGER_SRC_LABEL[src]} title={short ? LEDGER_SRC_LABEL[src] : undefined} sx={{ height: 20, fontSize: 11 }} />
}

const SIGN: Partial<Record<TradeDir, string>> = { sold: '+ ', bought: '- ' }
const DIR_COLOR: Partial<Record<TradeDir, string>> = { sold: OWN_COLOR.sold, bought: OWN_COLOR.paid, sell: ASK_COLOR, buy: OFFER_COLOR }

/** What a line did: a dot in its chart colour, its sign when it is money, its word. */
export function DirText({ dir }: { dir: TradeDir }): JSX.Element {
  return (
    <Box component="span" sx={{ whiteSpace: 'nowrap' }}>
      <Box component="span" sx={{ display: 'inline-block', width: 8, height: 8, mr: 0.75, borderRadius: '50%', bgcolor: DIR_COLOR[dir] ?? 'text.disabled' }} />
      {SIGN[dir]}
      {LEDGER_DIR_LABEL[dir]}
    </Box>
  )
}

/** Money in or out, signed; the app's good and bad colours, so the colorblind look follows. */
export function Money({ pp, bold = false }: { pp: number; bold?: boolean }): JSX.Element {
  return (
    <Box component="span" sx={{ color: pp < 0 ? 'error.main' : 'success.main', fontWeight: bold ? 600 : 400 }}>
      {signedCoin(pp)}
    </Box>
  )
}
