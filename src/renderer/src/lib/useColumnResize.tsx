// lib/useColumnResize.tsx: THE DRAGGED COLUMN WIDTHS OF A FITTED TABLE, the React half of `columnResize.ts` (owner,
// 2026-12-17: "allow users to adjust column widths if they want to"). Three pieces:
//
// - `useColumnWidths(key)`: the table's stored map (one localStorage key per table, `TABLE_WIDTH_KEYS`), through the
//   app's live pref store (`useRawPref`): two readers of one key stay in step (the Inventory's table and its Columns
//   picker's "Reset column widths"), and it survives a restart. Hand its `user` to `useColumnFit`.
// - `<ColumnResizeScope>` around the `<Table>`: the columns, the flex one and the fit, for the grips below it.
// - `<ColumnGrip col>` inside each header cell (`SortHeadCell` draws its own when its `col` is one of the scope's
//   columns): the shared grip (ColumnResizeGrip.tsx) wired to the map. The flex column's header also carries the
//   small "Reset column widths" button while anything is stored, unless the table has a Columns picker that says it.

import { createContext, useCallback, useContext, useMemo, type JSX, type ReactNode } from 'react'
import { IconButton } from '@mui/material'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import { useRawPref } from '../features/combat/useCombatPrefs'
import { MUI_TABLE_METRICS, userBounds, type ColumnBounds, type FitColumn, type FitMetrics, type FitWidths } from './columnFit'
import { gripTarget, resetColumn, resizeColumn, sanitizeUserWidths, type ResizeTable, type UserWidths } from './columnResize'
import { ColumnResizeGrip } from './ColumnResizeGrip'
import { useMeasure } from './useColumnFit'

/** The words of the reset, in a Columns picker and on the header button alike. */
export const RESET_WIDTHS_LABEL = 'Reset column widths'

export interface ColumnWidths {
  /** the dragged widths, `null` while nothing is stored (the table is its fit, exactly) */
  user: UserWidths | null
  set: (next: UserWidths | null) => void
  /** anything stored */
  resized: boolean
  /** every column back to its fit */
  resetAll: () => void
}

function parse(raw: string | null): unknown {
  if (raw === null || raw === '') return null
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return null
  }
}

/** A table's stored widths, under its own key (`TABLE_WIDTH_KEYS`). */
export function useColumnWidths(key: string): ColumnWidths {
  const [raw, setRaw] = useRawPref(key)
  const user = useMemo(() => sanitizeUserWidths(parse(raw)), [raw])
  // Written on every drag tick, as the Gear table's: a tiny object, and the width you see is the width stored. A write
  // that fails (storage denied, quota) leaves the table as it was.
  const set = useCallback(
    (next: UserWidths | null) => {
      try {
        setRaw(next === null ? null : JSON.stringify(next))
      } catch {
        // not remembered; nothing else to do
      }
    },
    [setRaw]
  )
  return useMemo(() => ({ user, set, resized: user !== null, resetAll: () => set(null) }), [user, set])
}

interface Scope {
  table: ResizeTable
  labels: Readonly<Record<string, string>>
  widths: ColumnWidths
  /** the flex column's header carries the reset button (no Columns picker to hold it) */
  resetInHead: boolean
  testId: string
}

const ScopeContext = createContext<Scope | null>(null)

export interface ColumnResizeScopeProps<R> {
  widths: ColumnWidths
  /** the table's columns, as fitted */
  cols: readonly FitColumn<R>[]
  /** the drawn columns in draw order (the `FitColGroup`'s ids) */
  ids: readonly string[]
  flex?: string
  /** the drawn fit: the flex column's edge stops at its width there */
  fit: FitWidths
  metrics?: FitMetrics
  /** the table has a Columns picker that offers "Reset column widths": no button in the header */
  resetInMenu?: boolean
  /** the grips' test ids: `<testId>-resize`, the header reset `<testId>-reset-widths` */
  testId: string
  children: ReactNode
}

/** The grips' context around one fitted table. */
export function ColumnResizeScope<R>({ widths, cols, ids, flex, fit, metrics = MUI_TABLE_METRICS, resetInMenu = false, testId, children }: ColumnResizeScopeProps<R>): JSX.Element {
  const measure = useMeasure()
  const bounds = useMemo(() => {
    const out: Record<string, ColumnBounds> = {}
    for (const c of cols) out[c.id] = userBounds(c, measure, metrics)
    return out
  }, [cols, measure, metrics])
  const labels = useMemo(() => Object.fromEntries(cols.map((c) => [c.id, c.label])), [cols])
  const flexMin = flex === undefined ? 0 : (fit.widths[flex] ?? 0)
  const scope = useMemo<Scope>(
    () => ({ table: { ids, flex, bounds, flexMin }, labels, widths, resetInHead: !resetInMenu, testId }),
    [ids, flex, bounds, flexMin, labels, widths, resetInMenu, testId]
  )
  return <ScopeContext.Provider value={scope}>{children}</ScopeContext.Provider>
}

/** Every grip's column and its header cell's drawn width, in the grip's header row. */
function drawnWidths(grip: HTMLElement): Record<string, number> {
  const out: Record<string, number> = {}
  for (const g of grip.closest('tr')?.querySelectorAll('[data-resize-col]') ?? []) {
    const id = g.getAttribute('data-resize-col')
    const th = g.parentElement
    if (id !== null && th !== null) out[id] = th.getBoundingClientRect().width
  }
  return out
}

/** The header's reset button: on the flex column's header, while any width is stored. */
function ResetWidthsButton({ scope }: { scope: Scope }): JSX.Element {
  return (
    <IconButton
      size="small"
      title={RESET_WIDTHS_LABEL}
      aria-label={RESET_WIDTHS_LABEL}
      data-testid={`${scope.testId}-reset-widths`}
      onClick={(e) => {
        e.stopPropagation()
        scope.widths.resetAll()
      }}
      sx={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', p: '2px', zIndex: 1 }}
    >
      <RestartAltIcon sx={{ fontSize: 16 }} />
    </IconButton>
  )
}

/** A header cell's grip (and, on the flex column, the reset); nothing outside a scope or for a column it does not draw. */
export function ColumnGrip({ col }: { col: string }): JSX.Element | null {
  const scope = useContext(ScopeContext)
  if (scope?.table.ids.includes(col) !== true) return null
  const { table, widths } = scope
  const reset = col === table.flex && scope.resetInHead && widths.resized ? <ResetWidthsButton scope={scope} /> : null
  if (gripTarget(table, col) === null) return reset
  const user = widths.user
  return (
    <>
      {reset}
      <ColumnResizeGrip
        col={col}
        label={scope.labels[col] ?? col}
        testId={`${scope.testId}-resize`}
        onDragStart={(grip) => {
          const start = drawnWidths(grip)
          return (dx) => widths.set(resizeColumn(user, table, { id: col, dx, start }))
        }}
        onStep={(grip, dx) => widths.set(resizeColumn(user, table, { id: col, dx, start: drawnWidths(grip) }))}
        onDoubleClick={() => widths.set(resetColumn(user, table, col))}
        onReset={() => widths.set(resetColumn(user, table, col))}
      />
    </>
  )
}
