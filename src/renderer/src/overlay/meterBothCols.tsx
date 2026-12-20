// meterBothCols: the damage overlay's Both columns (owner, 2026-12-13, looking at the overlay: "BOTH
// IS UGLY AND DUPLICATED? seems it has the same info twice"). In Both a row's right end is three
// right-aligned columns, FIGHT · ACTIVE · TOTAL, with no unit words; one header line above the rows
// names them. An active figure that rounds to the fight figure is dimmed and kept in place
// (`lib/formatRate.bothCells`, the rule the Combat tab's twin, features/combat/BothCols.tsx, draws too).
//
// Widths are minimums in `ch` of the ROW's font, so the header's cells sit at the bars' 11 px and
// only the words inside them are small; that is what keeps the header over the numbers.
//
// MUI-FREE ON PURPOSE, like every file in this bundle (meterBars.tsx says why).

import type { CSSProperties, JSX, ReactNode } from 'react'
import { BOTH_HEADS, BOTH_SAME_OPACITY, formatNum, formatRate, rowBothCells, type BothCell } from '../lib/formatRate'

/** The space between columns: the bars' own gap between name and figures. */
const GAP = 6

function colStyle(ch: number): CSSProperties {
  return { display: 'inline-block', minWidth: `${ch}ch`, textAlign: 'right' }
}

/** One row's figures as columns (`bothCells` / `rowBothCells`). */
export function BothCols({ cells }: { cells: BothCell[] }): JSX.Element {
  return (
    <span data-testid="overlay-both-cols" style={{ display: 'inline-flex', gap: GAP, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
      {cells.map((c, i) => (
        <span key={i} style={c.dim ? { ...colStyle(c.ch), opacity: BOTH_SAME_OPACITY } : colStyle(c.ch)}>
          {c.text ?? ''}
        </span>
      ))}
    </span>
  )
}

/** A source or pet row's right end: `747 dps · 7.5k` in Fight and Active, the three columns in Both. */
export function rateTotal(r: { dps: number; activeDps?: number; total: number }): ReactNode {
  const cells = rowBothCells(r)
  return cells ? <BothCols cells={cells} /> : `${formatRate(r.dps)} · ${formatNum(r.total)}`
}

/** The header line over the columns, in the crumb's small-caps caption look (`ALL 1.2k dps`).
 *  `padding` is the right inset of the rows it heads (a bar's, or a total box's). */
export function BothHead({ padding = '0 6px' }: { padding?: string }): JSX.Element {
  return (
    <div
      data-testid="overlay-both-head"
      style={{ display: 'flex', justifyContent: 'flex-end', gap: GAP, padding, fontSize: 11, lineHeight: 1, marginBottom: 2 }}
    >
      {BOTH_HEADS.map((h) => (
        <span key={h.label} style={colStyle(h.ch)}>
          <span style={{ fontSize: 8, letterSpacing: 0.5, textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)', whiteSpace: 'nowrap' }}>
            {h.label}
          </span>
        </span>
      ))}
    </div>
  )
}
