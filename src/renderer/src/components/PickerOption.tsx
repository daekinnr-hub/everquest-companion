// PickerOption — one tickable line of a chip's menu: the Gear tab's Columns and Filters pickers
// (features/gear/GearPickers.tsx) and every tab's Era menu (components/EraFilterChip.tsx).

import type { JSX } from 'react'
import { Checkbox, MenuItem, Stack, Typography } from '@mui/material'

export function PickerOption({ testId, checked, label, note, disabled, onClick }: { testId: string; checked: boolean; label: string; note?: string; disabled?: boolean; onClick: () => void }): JSX.Element {
  return (
    <MenuItem data-testid={testId} data-checked={checked ? 'true' : undefined} disabled={disabled} onClick={onClick}>
      <Checkbox size="small" checked={checked} disabled={disabled} tabIndex={-1} disableRipple sx={{ p: 0.25, mr: 1 }} />
      <Stack>
        <Typography variant="body2">{label}</Typography>
        {note !== undefined && <Typography variant="caption" sx={{ color: 'text.secondary' }}>{note}</Typography>}
      </Stack>
    </MenuItem>
  )
}
