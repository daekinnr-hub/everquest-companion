// lib/useColumnFit.ts: the React side of `columnFit.ts`. Measures in the app's own font (the theme's
// family, through the canvas in `textWidth.ts`) and works the widths out once per change of the rows, the
// columns or the user's dragged widths, never on a scroll or a hover.

import { useMemo } from 'react'
import { useTheme } from '@mui/material'
import { fitColumns, MUI_TABLE_METRICS, type FitColumn, type FitMetrics, type FitRows, type FitWidths, type Measure } from './columnFit'
import { textWidth } from './textWidth'

/** A measure in the theme's font family. */
export function useMeasure(): Measure {
  const family = useTheme().typography.fontFamily ?? 'sans-serif'
  return useMemo(() => (text: string, size: number, weight: number) => textWidth(text, `${String(weight)} ${String(size)}px ${family}`), [family])
}

/**
 * The columns' widths over `rows` (see `columnFit.ts` for the rule). `cols` and `metrics` should keep one
 * identity (a module constant or a memo): they are what the answer is memoised on, with the rows.
 */
export function useColumnFit<R>(
  cols: readonly FitColumn<R>[],
  rows: FitRows<R>,
  metrics: FitMetrics = MUI_TABLE_METRICS,
  user: Readonly<Record<string, number>> | null = null
): FitWidths {
  const measure = useMeasure()
  return useMemo(() => fitColumns(cols, rows, measure, { metrics, user }), [cols, rows, measure, metrics, user])
}
