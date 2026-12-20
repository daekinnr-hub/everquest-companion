// inventory/CountChips.tsx — a row of press-one filter buttons, each with its count: where an item is
// (Everything you carry, the Inventory tab) and what it is for (the Inventory tab). Out of character/CarryAll.tsx
// on 2026-12-16. A pressed button pressed again lets go, so nobody has to find the first one to undo a click.

import type { JSX } from 'react'
import { FilterChip, FilterChips } from '../../components/FilterChip'

export interface CountChip {
  id: string
  label: string
  /** null while it is being worked out */
  count: number | null
  title?: string
}

export function CountChips({
  chips,
  value,
  onPick,
  testId,
  label,
  all
}: {
  chips: readonly CountChip[]
  /** the pressed button's id, or null for none */
  value: string | null
  onPick: (id: string | null) => void
  /** each button's test id is `<testId>-<id>` */
  testId: string
  /** what the row filters by, for a screen reader */
  label: string
  /** a first button that stands for "no filter" (its id is `all`) */
  all?: Omit<CountChip, 'id'>
}): JSX.Element {
  return (
    <FilterChips label={label}>
      {all !== undefined && <FilterChip label={all.label} count={all.count} title={all.title} on={value === null} testId={`${testId}-all`} onChange={() => onPick(null)} />}
      {chips.map((c) => (
        <FilterChip key={c.id} label={c.label} count={c.count} title={c.title} on={value === c.id} testId={`${testId}-${c.id}`} onChange={(on) => onPick(on ? c.id : null)} />
      ))}
    </FilterChips>
  )
}
