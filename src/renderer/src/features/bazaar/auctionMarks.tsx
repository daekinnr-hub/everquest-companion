// auctionMarks — the colours and point shapes every Auction House chart shares. Chat asks are gold circles, chat offers
// blue triangles (the Bazaar's own two colours), the player's sales green diamonds, his purchases red squares: shape
// and colour both say which, so no pair rests on colour alone. Checked with the dataviz validator, all pairs, on the
// paper surface (color blind separation 10.0, normal 17.0; 2026-12-16).

import type { JSX } from 'react'
import { Box } from '@mui/material'

export const ASK_COLOR = '#b8860b'
export const OFFER_COLOR = '#2f86d6'
export const OWN_COLOR = { sold: '#29a37a', paid: '#c43131' } as const
export const SURFACE = '#171a21'
export const GRID = '#2a2f3a'
export const AXIS_TEXT = 'rgba(255,255,255,0.6)'
export const BASELINE = '#59607a'
/** Offers to trade, and a line between two prices. */
export const TRADE_COLOR = '#a8b0c6'
/** Sold while away, as a legend's swatch; the bars draw the same stripes. */
export const HATCH = 'repeating-linear-gradient(45deg, #29a37a 0 3px, #1a4a3b 3px 6px)'
/** What a merchant pays, and a running total: neither side's colour. */
export const PLAIN_LINE = '#e9eaf2'

export type MarkKind = 'ask' | 'offer' | 'sold' | 'paid'

export function Mark({ kind, x, y, r = 5, edge = 2 }: { kind: MarkKind; x: number; y: number; r?: number; edge?: number }): JSX.Element {
  const line = { stroke: SURFACE, strokeWidth: edge }
  if (kind === 'ask') return <circle cx={x} cy={y} r={r} fill={ASK_COLOR} {...line} />
  if (kind === 'offer') return <path d={`M${x} ${y - r - 1}l${r + 1} ${2 * r}h${-2 * r - 2}z`} fill={OFFER_COLOR} {...line} />
  if (kind === 'sold') return <path d={`M${x} ${y - r - 2}l${r + 2} ${r + 2}l${-r - 2} ${r + 2}l${-r - 2} ${-r - 2}z`} fill={OWN_COLOR.sold} {...line} />
  return <rect x={x - r} y={y - r} width={2 * r} height={2 * r} fill={OWN_COLOR.paid} {...line} />
}

/** The same shape beside a word, for a legend or a table's row. */
export function MarkIcon({ kind }: { kind: MarkKind }): JSX.Element {
  return (
    <Box component="svg" aria-hidden sx={{ width: 16, height: 16, flexShrink: 0 }}>
      <Mark kind={kind} x={8} y={8} r={4} edge={0} />
    </Box>
  )
}
