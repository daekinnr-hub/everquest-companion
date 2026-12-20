// maps/SuccorMinSaveField.tsx — "at least [30] s" beside the "Succor tricks" switch (owner 2026-12-18: "Can they define
// their own cutoff?"): a trick is shown only when it saves at least this many seconds at run speed. One setting for the
// Closest port row and the World map route (travelSuccorTricks.ts), 5 to 600, saved on Enter or leaving the box.

import { useEffect, useState, type JSX } from 'react'
import { Box, InputBase } from '@mui/material'
import { TRICK_MIN_SAVE_RANGE } from '@shared/routeTime'
import { saveSuccorMinSave, useSuccorMinSave } from './travelSuccorTricks'

export function SuccorMinSaveField({ fontSize = 12 }: { fontSize?: number }): JSX.Element {
  const saved = useSuccorMinSave()
  const [text, setText] = useState(String(saved))
  useEffect(() => {
    setText(String(saved))
  }, [saved])
  const commit = (): void => {
    const n = Number(text)
    if (text.trim() === '' || !Number.isFinite(n)) setText(String(saved))
    else saveSuccorMinSave(n)
  }
  return (
    <Box
      component="label"
      title={`Show a succor trick only if it saves at least this many seconds of running (${String(TRICK_MIN_SAVE_RANGE.min)} to ${String(TRICK_MIN_SAVE_RANGE.max)})`}
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, fontSize, color: 'text.secondary', whiteSpace: 'nowrap', flexShrink: 0 }}
    >
      if it saves at least
      <InputBase
        value={text}
        onChange={(e) => {
          setText(e.target.value)
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
        }}
        inputProps={{ inputMode: 'numeric', 'aria-label': 'Minimum seconds a succor trick must save', 'data-testid': 'succor-min-save', min: TRICK_MIN_SAVE_RANGE.min, max: TRICK_MIN_SAVE_RANGE.max }}
        sx={{ width: '3.2em', fontSize, px: 0.5, border: 1, borderColor: 'divider', borderRadius: 1, '& input': { p: 0, textAlign: 'right' } }}
      />
      s
    </Box>
  )
}
