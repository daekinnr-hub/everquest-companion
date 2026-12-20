// FilterChip — THE ONE ON/OFF FILTER of every list (owner, 2026-12-16: "some pages have buttons for filters, some
// have toggles ... we need to conform"; requirements/ui-consistency.md; AGENTS.md "UI conventions", WHICH CONTROL).
// A pressable chip: filled when on, outlined when off, `aria-pressed` for a screen reader and a spec.
//
// It is for what narrows or widens a list, and for an on/off extra on that list ("Merge zone versions"). One of
// several views is `ViewToggle.tsx` or a select; a setting that takes effect and stays is a Switch.
//
// The hover is a native `title`, never a popper: the Loot and Plane of Sky toolbars mount none (JOS-127, JOS-143).

import type { JSX, ReactElement, ReactNode } from 'react'
import { Box, Chip, Stack } from '@mui/material'

export interface FilterChipProps {
  label: string
  on: boolean
  onChange: (on: boolean) => void
  /** How many rows it is about, after the label: "Show done (12)"; null while they are being counted. */
  count?: number | null
  /** One clause: what it does, or, disabled, why it cannot be used. */
  title?: string
  disabled?: boolean
  testId?: string
  icon?: ReactElement
}

export function FilterChip({ label, on, onChange, count, title, disabled = false, testId, icon }: FilterChipProps): JSX.Element {
  const chip = (
    <Chip
      size="small"
      label={count === undefined ? label : `${label} (${count === null ? '…' : count.toLocaleString()})`}
      variant={on ? 'filled' : 'outlined'}
      color={on ? 'secondary' : 'default'}
      onClick={() => onChange(!on)}
      disabled={disabled}
      title={disabled ? undefined : title}
      aria-pressed={on}
      data-on={on ? 'true' : 'false'}
      data-testid={testId}
      {...(icon === undefined ? {} : { icon })}
    />
  )
  if (!disabled) return chip
  // a disabled chip takes no pointer events: the wrapper carries the reason
  return (
    <Box component="span" title={title} sx={{ display: 'inline-flex', maxWidth: '100%' }}>
      {chip}
    </Box>
  )
}

/** Chips that belong together, closer to each other than the toolbar's other controls; wraps. */
export function FilterChips({ children, label = 'Filters' }: { children: ReactNode; label?: string }): JSX.Element {
  return (
    <Stack direction="row" spacing={0.75} useFlexGap role="group" aria-label={label} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
      {children}
    </Stack>
  )
}
