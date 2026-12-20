// ViewToggle — one of a few ways to look at the same list, joined like the Quests tab's [Graph | List]: the picked
// one stays pressed. Both choices are named, so neither reads as a filter that is off (owner, 2026-12-16;
// AGENTS.md "UI conventions", WHICH CONTROL). An on/off filter is `FilterChip.tsx`.

import type { JSX } from 'react'
import { ToggleButton, ToggleButtonGroup } from '@mui/material'

export interface ViewChoiceOption<T extends string> {
  value: T
  label: string
  title?: string
  testId?: string
  /** It cannot be picked now; its `title` says why. */
  disabled?: boolean
}

export interface ViewToggleProps<T extends string> {
  label: string
  /** the picked one; null for none (a toggle with `onNone`) */
  value: T | null
  options: readonly ViewChoiceOption<T>[]
  onChange: (v: T) => void
  /** Pressing the picked one lets it go. Absent, one is always picked. */
  onNone?: () => void
  testId?: string
  /** Labels a player typed: drawn as written, not in the buttons' capitals. */
  asWritten?: boolean
}

export function ViewToggle<T extends string>({ label, value, options, onChange, onNone, testId, asWritten = false }: ViewToggleProps<T>): JSX.Element {
  return (
    <ToggleButtonGroup exclusive size="small" value={value} onChange={(_e, v: T | null) => (v === null ? onNone?.() : onChange(v))} aria-label={label} data-testid={testId} sx={{ flexWrap: 'wrap' }}>
      {options.map((o) => (
        <ToggleButton key={o.value} value={o.value} disabled={o.disabled} title={o.title} data-testid={o.testId} sx={{ whiteSpace: 'nowrap', ...(asWritten ? { textTransform: 'none' } : {}) }}>
          {o.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  )
}
