// lib/FitColGroup.tsx: a table's fitted column widths (`columnFit.ts`) stated where a fixed-layout table
// reads them, a `<colgroup>`. The table takes `fitTableSx(fit)`: fixed layout, the pane's width, and the
// columns' sum as its floor, so a narrower pane scrolls the table sideways in its own box (the box around
// it is `overflow: auto`) and never squeezes a column under its content.

import type { JSX } from 'react'
import { tableCellClasses } from '@mui/material'
import type { FitWidths } from './columnFit'

/**
 * One `<col>` per id, in draw order. The `flex` column states no width: it takes what the others leave,
 * and the table's floor keeps that at least its own fit.
 */
export function FitColGroup({ ids, fit, flex }: { ids: readonly string[]; fit: FitWidths; flex?: string }): JSX.Element {
  return (
    <colgroup>
      {ids.map((id) => (
        <col key={id} data-col={id} style={id === flex ? undefined : { width: fit.widths[id] }} />
      ))}
    </colgroup>
  )
}

/**
 * A cell that states its own side padding (an indented group row) carries this attribute, and the table's padding
 * below leaves it alone.
 */
export const OWN_PAD = 'data-own-pad'

/**
 * The table's own style under fitted columns (see the file header), with the cell padding `MUI_TABLE_METRICS` measures
 * with: 8 px a side in the body, 4 in the header.
 */
export function fitTableSx(fit: FitWidths): Record<string, unknown> {
  return {
    tableLayout: 'fixed',
    width: '100%',
    minWidth: fit.total,
    [`& tbody td:not([${OWN_PAD}])`]: { paddingLeft: '8px', paddingRight: '8px' },
    [`& thead th:not([${OWN_PAD}])`]: { paddingLeft: '4px', paddingRight: '4px' },
    // The column grip (useColumnResize.tsx) sits at a header's right edge: a sticky header anchors it already, a
    // table without one needs its header cells to.
    [`& thead th:not(.${tableCellClasses.stickyHeader})`]: { position: 'relative' }
  }
}
