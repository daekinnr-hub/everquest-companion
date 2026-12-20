// LevelRange — a minimum and a maximum level, each optional: the one level range of the filters (the Quests tab, the
// Spells to share tab's list and its offers). A typed level is handed on once typing pauses (DraftNumberField.tsx).

import type { JSX } from 'react'
import { Stack, Typography } from '@mui/material'
import DraftNumberField from './DraftNumberField'

export interface Levels {
  min: number | null
  max: number | null
}

const LEVEL_MAX = 99

/** A typed level, 99 at most; anything that is not one means no limit. */
const levelOf = (text: string): number | null => {
  const n = Number.parseInt(text, 10)
  return Number.isFinite(n) && n > 0 ? Math.min(n, LEVEL_MAX) : null
}

/** The minimum is over the maximum: nothing can match. */
export const levelsReversed = ({ min, max }: Levels): boolean => min !== null && max !== null && min > max

/** The boxes' test ids are `<testId>-min` and `<testId>-max`. */
export function LevelRange({ value, onChange, testId }: { value: Levels; onChange: (next: Levels) => void; testId: string }): JSX.Element {
  const box = (key: keyof Levels, label: string): JSX.Element => (
    <DraftNumberField<number | null>
      size="small"
      label={label}
      value={value[key]}
      parse={levelOf}
      onCommit={(level) => onChange({ ...value, [key]: level })}
      error={levelsReversed(value)}
      slotProps={{ htmlInput: { min: 1, max: LEVEL_MAX, 'data-testid': `${testId}-${key}` } }}
      sx={{ flex: 1 }}
    />
  )
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', flex: '0 1 220px' }}>
      {box('min', 'Min lvl')}
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        -
      </Typography>
      {box('max', 'Max lvl')}
    </Stack>
  )
}
