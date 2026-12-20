// inventory/currencyColumns.tsx — THE CURRENCIES PLACE'S CELLS AND COLUMNS on the Inventory tab (owner, 2026-12-17: "maybe
// loot currencies should move to inventory and incorporated into that ?"). A currency row draws in the table's own
// columns: its name with the icon and the item hover, and beside it the row's note (the void motes' raid week, a token's
// "Held: ..."), or the never-read prompt; its count says where it came from on hover (a screen read, the export, the
// log, Unknown), or "Not read" while no read of the currency window exists. The two facts only a currency has, "Total
// acquired" and "From", are columns of the Columns picker, off by default, empty on every other row. A column a currency
// has nothing for (a price, a mark) draws an empty cell. The words are shared/currencyPlace.ts.

import type { JSX } from 'react'
import { Box, TableCell } from '@mui/material'
import { ACQUIRED_AT_LEAST_HINT, ACQUIRED_HEAD_HINT, ACQUIRED_UNKNOWN_HINT, currencyHint, currencyUse } from '@shared/currencyWindow'
import { asksForRead, currencyAcquired, currencyCount, currencyFrom, currencyNote, currencySortValue, NEVER_READ_PROMPT } from '@shared/currencyPlace'
import type { SortValue } from '@shared/tableSort'
import { CarryNameCell, type CarryColumn } from './CarryTable'
import { HELD_COLUMN_LABEL, HELD_COLUMNS, heldSortValue, type HeldCol, type HeldColumn, type JudgedItem } from './heldItems'
import { isCurrency } from './useCurrencyItems'
import { WhereTip } from './WhereTip'
import { ItemUseTags } from './ItemUseTags'
import { currencyUseCell } from './usedForCell'
import { exportTime } from './useHeldWhere'

/** The columns only a currency fills, offered after the item columns. */
export const CURRENCY_COLUMNS = ['acquired', 'from'] as const
export type CurrencyColumn = (typeof CURRENCY_COLUMNS)[number]

/** Every column the picker offers. */
export const INVENTORY_COLUMNS: readonly (HeldColumn | CurrencyColumn)[] = [...HELD_COLUMNS, ...CURRENCY_COLUMNS]
export type InventoryColumn = HeldColumn | CurrencyColumn
/** Every column the table can have. */
export type InventoryCol = HeldCol | CurrencyColumn

const CURRENCY_LABEL: Readonly<Record<CurrencyColumn, string>> = { acquired: 'Total acquired', from: 'From' }

export const inventoryColumnLabel = (c: InventoryCol): string => (c === 'acquired' || c === 'from' ? CURRENCY_LABEL[c] : HELD_COLUMN_LABEL[c])

export const isCurrencyColumn = (c: InventoryColumn): c is CurrencyColumn => (CURRENCY_COLUMNS as readonly string[]).includes(c)

/** The stored choice, or null when none is stored or nothing in it is a column. */
export function readInventoryColumns(raw: string | null): InventoryColumn[] | null {
  try {
    const v: unknown = JSON.parse(raw ?? 'null')
    return Array.isArray(v) ? INVENTORY_COLUMNS.filter((c) => v.includes(c)) : null
  } catch {
    return null
  }
}

/** What a column sorts by: a currency row's own count, total and source; every other cell as before. */
export function inventorySortValue(it: JudgedItem, col: InventoryCol): SortValue {
  if (col === 'acquired' || col === 'from') return isCurrency(it) ? currencySortValue(it.currency, col) : undefined
  if (col === 'count' && isCurrency(it)) return currencySortValue(it.currency, 'count')
  return heldSortValue(it, col)
}

/** "Dec 6, 8:12 PM", as the Where hovers say an export's time. */
const time = exportTime

/** The columns a currency row draws in; every other column is an empty cell on it. */
const CURRENCY_DRAWS: ReadonlySet<string> = new Set(['name', 'use', 'where', 'count', 'era', 'drops', 'flags', 'acquired', 'from'])

const DOTTED = { textDecoration: 'underline dotted', textUnderlineOffset: 3 } as const

/** The name, and the row's note or the never-read prompt beside it, smaller. */
function CurrencyName({ it, never }: { it: JudgedItem; never: boolean }): JSX.Element {
  const r = isCurrency(it) ? it.currency : null
  const note = r === null ? undefined : currencyNote(r, never)
  if (note === undefined) return <CarryNameCell shown={it.name} item={it.item} />
  const ask = r !== null && asksForRead(r, never)
  return (
    <CarryNameCell shown={it.name} item={it.item}>
      <Box component="span" title={ask ? NEVER_READ_PROMPT : note} data-testid="currency-note" sx={{ ml: 1, fontSize: 12, color: ask ? 'warning.main' : 'text.secondary' }}>
        {note}
      </Box>
    </CarryNameCell>
  )
}

/** The count, its source and time on hover; a token the export holds says where its copies are (owner, 2026-12-07: "can
 *  we say on hover where they are please?"). */
function CurrencyCount({ it, never }: { it: JudgedItem; never: boolean }): JSX.Element | null {
  if (!isCurrency(it)) return null
  const r = it.currency
  const c = currencyCount(r, never, time)
  const text =
    r.count !== null && r.source === 'export' ? (
      <WhereTip name={r.item}>
        <span>{c.text}</span>
      </WhereTip>
    ) : (
      <Box component="span" title={c.hint} sx={c.hint === undefined ? undefined : DOTTED}>
        {c.text}
      </Box>
    )
  return (
    <TableCell align="right" data-testid="currency-count" data-item={r.item} sx={{ fontSize: 13, ...(asksForRead(r, never) ? { color: 'warning.main' } : {}) }}>
      {text}
    </TableCell>
  )
}

/** A currency's tags, its own words on hover (`currencyUseCell`). */
function CurrencyUse({ it }: { it: JudgedItem }): JSX.Element {
  const cell = currencyUseCell(it.uses, isCurrency(it) ? currencyUse(it.currency) : '')
  return (
    <TableCell data-testid="inventory-use" title={cell.title}>
      <ItemUseTags it={it} />
    </TableCell>
  )
}

/** "Total acquired": every one the log shows coming in, all time; a dash where no line tells. */
const ACQUIRED: CarryColumn<JudgedItem, InventoryCol> = {
  id: 'acquired',
  label: CURRENCY_LABEL.acquired,
  title: ACQUIRED_HEAD_HINT,
  kind: 'number',
  sortable: true,
  size: 13,
  align: 'right',
  cell: (it) => (isCurrency(it) ? currencyAcquired(it.currency) : ''),
  draw: (it) => {
    const r = isCurrency(it) ? it.currency : null
    const hint = r === null ? undefined : r.acquired === null ? ACQUIRED_UNKNOWN_HINT : r.acquiredAtLeast === true ? ACQUIRED_AT_LEAST_HINT : undefined
    return (
      <TableCell align="right" data-testid="currency-acquired" sx={{ fontSize: 13, color: 'text.secondary' }}>
        {r !== null && (
          <Box component="span" title={hint} sx={hint === undefined ? undefined : DOTTED}>
            {currencyAcquired(r)}
          </Box>
        )}
      </TableCell>
    )
  }
}

/** "From": where the count came from and when (a screen read, the export, your log, an estimate). */
const FROM: CarryColumn<JudgedItem, InventoryCol> = {
  id: 'from',
  label: CURRENCY_LABEL.from,
  kind: 'text',
  sortable: true,
  size: 13,
  cover: 0.9,
  cell: (it) => (isCurrency(it) ? currencyFrom(it.currency, time) : ''),
  draw: (it) => {
    const r = isCurrency(it) ? it.currency : null
    const text = r === null ? '' : currencyFrom(r, time)
    const hint = r === null ? undefined : currencyHint(r)
    return (
      <TableCell data-testid="currency-from" title={hint ?? (text || undefined)} sx={{ fontSize: 13, color: 'text.secondary' }}>
        {text}
      </TableCell>
    )
  }
}

/**
 * The table's columns with the currency rows drawn in them, and the chosen currency columns before the last one (the
 * marks). The count cell measures a currency row by its own words; the name is measured without its note, which the name column (the
 * one that takes the width the others leave) shows as far as it has room, with the whole on hover.
 */
export function withCurrencyCells(base: readonly CarryColumn<JudgedItem, HeldCol>[], chosen: readonly CurrencyColumn[], never: boolean): CarryColumn<JudgedItem, InventoryCol>[] {
  const wrap = (c: CarryColumn<JudgedItem, HeldCol>): CarryColumn<JudgedItem, InventoryCol> => {
    const cell = c.cell
    if (c.id === 'name') {
      return {
        ...c,
        draw: (it) => (isCurrency(it) ? <CurrencyName it={it} never={never} /> : c.draw(it))
      }
    }
    if (c.id === 'count') {
      return {
        ...c,
        cell: (it) => (isCurrency(it) ? currencyCount(it.currency, never, time).text : (cell?.(it) ?? '')),
        draw: (it) => (isCurrency(it) ? <CurrencyCount it={it} never={never} /> : c.draw(it))
      }
    }
    if (c.id === 'use') {
      // the tags its page gives it, never cut, and the currency's own words (Spell and gear upgrades, Plane of Sky tests)
      // in the hover (owner, 2026-12-17: "things are cut off", the cell read "PoSky Plane ..."). The column's own measure
      // (`tagPieces`) takes the tags alone; a currency with no tag is its words (its other use), drawn as any item's.
      return {
        ...c,
        draw: (it) => (isCurrency(it) && it.uses.length > 0 && currencyUse(it.currency) !== '' ? <CurrencyUse it={it} /> : c.draw(it))
      }
    }
    if (CURRENCY_DRAWS.has(c.id)) return c
    return { ...c, ...(cell === undefined ? {} : { cell: (it: JudgedItem) => (isCurrency(it) ? '' : cell(it)) }), draw: (it) => (isCurrency(it) ? <TableCell /> : c.draw(it)) }
  }
  const cols = base.map(wrap)
  const extra = chosen.map((c) => (c === 'acquired' ? ACQUIRED : FROM))
  const last = cols.length - 1
  return last < 0 ? extra : [...cols.slice(0, last), ...extra, cols[last]]
}
