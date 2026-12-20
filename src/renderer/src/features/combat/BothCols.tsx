// The Combat tab's Both columns (owner, 2026-12-13: Both was "ugly and duplicated", `747 dps · 747
// active` on every row). In Both a row's right end is three right-aligned columns, FIGHT · ACTIVE ·
// TOTAL, with no unit words, under one header line; an active figure that rounds to the fight figure
// is dimmed and kept in place (`lib/formatRate.bothCells`). The overlay draws the same columns in
// plain React (overlay/meterBothCols.tsx): keep the two in step.
//
// Widths are minimums in `ch` of the row's caption font, so the header's cells are caption-sized and
// only the words inside them are small; that is what keeps the header over the numbers.

import type { ReactNode } from 'react'
import { Box, Typography } from '@mui/material'
import { BOTH_HEADS, BOTH_SAME_OPACITY, formatNum, formatRate, rowBothCells, type BothCell } from '../../lib/formatRate'
import type { MeterPanel } from './petRows'

/** One row's figures as columns (`bothCells` / `rowBothCells`). */
export function BothCols({ cells }: { cells: BothCell[] }): React.JSX.Element {
  return (
    <Box component="span" data-testid="meter-both-cols" sx={{ display: 'inline-flex', gap: 0.75, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
      {cells.map((c, i) => (
        <Box component="span" key={i} sx={{ display: 'inline-block', minWidth: `${c.ch}ch`, textAlign: 'right', opacity: c.dim ? BOTH_SAME_OPACITY : 1 }}>
          {c.text ?? ''}
        </Box>
      ))}
    </Box>
  )
}

/** A source or pet row's figures: `rate · total` (or `total · rate`, `totalFirst`) in Fight and
 *  Active, the three columns in Both. */
export function rateTotal(r: { dps: number; activeDps?: number; total: number }, totalFirst = false): ReactNode {
  const cells = rowBothCells(r)
  if (cells) return <BothCols cells={cells} />
  return totalFirst ? `${formatNum(r.total)} · ${formatRate(r.dps)}` : `${formatRate(r.dps)} · ${formatNum(r.total)}`
}

/** Whether the panel's rows carry Both's two rates: every row of a Both panel does, and a drill's
 *  subject does (`withDpsMode` runs before the builder). */
export function panelBoth(panel: MeterPanel): boolean {
  return panel.level === 1 ? panel.sources.some((s) => s.activeDps !== undefined) : panel.subject.activeDps !== undefined
}

/** The header line over the columns, inset as a bar's figures and a total box's are (6 px). */
export function BothHead(): React.JSX.Element {
  return (
    <Typography
      variant="caption"
      component="div"
      data-testid="meter-both-head"
      sx={{ display: 'flex', justifyContent: 'flex-end', gap: 0.75, px: 0.75, lineHeight: 1.2, mb: '2px' }}
    >
      {BOTH_HEADS.map((h) => (
        <Box component="span" key={h.label} sx={{ display: 'inline-block', minWidth: `${h.ch}ch`, textAlign: 'right' }}>
          <Box component="span" sx={{ fontSize: 9, letterSpacing: 0.5, textTransform: 'uppercase', color: 'text.secondary', whiteSpace: 'nowrap' }}>
            {h.label}
          </Box>
        </Box>
      ))}
    </Typography>
  )
}
