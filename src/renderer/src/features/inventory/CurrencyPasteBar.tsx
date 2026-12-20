// inventory/CurrencyPasteBar.tsx — the currency window's picture intake on the Inventory tab, drawn while the Currencies
// place is pressed (moved from the Loot tab's Currencies section, 2026-12-17). The "Paste screenshot" button, Ctrl+V and a
// drop anywhere on the tab, all read as the currency window (loot/useCurrencyPaste.ts), and the line that says what came
// of it (owner, 2026-12-06: "a toast or small message showing 'image received, processing'"). While it is mounted it
// carries `data-paste-owner`, so the app-wide paste and drop (gaps/usePictures.ts) leave the pictures to it; mounted
// only with Currencies pressed, so a paste elsewhere on the tab goes app-wide as before.

import type { JSX } from 'react'
import { Box, Button, Typography } from '@mui/material'
import ContentPasteIcon from '@mui/icons-material/ContentPaste'
import { NEVER_READ_PROMPT } from '@shared/currencyPlace'
import { pasteStateText } from '../loot/currencyReads'
import { useCurrencyPaste } from '../loot/useCurrencyPaste'

/** `never`: no read of the currency window has ever been stored, so the line says how to make the first (owner, 2026-12-17). */
export function CurrencyPasteBar({ never }: { never: boolean }): JSX.Element {
  const { state, pasteClipboard } = useCurrencyPaste()
  const text = pasteStateText(state)
  const bad = state.kind === 'failed' || state.kind === 'none'
  return (
    <Box data-testid="currency-paste-bar" data-paste-owner="currencies" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', flexShrink: 0 }}>
      <Button size="small" variant="outlined" startIcon={<ContentPasteIcon />} onClick={pasteClipboard} disabled={state.kind === 'busy'} data-testid="currency-paste">
        Paste screenshot
      </Button>
      {text === '' ? (
        <Typography variant="body2" data-testid="currency-paste-hint" sx={{ color: never ? 'warning.main' : 'text.secondary' }}>
          {never ? NEVER_READ_PROMPT : 'Take screenshots of your Currencies window and paste them here'}
        </Typography>
      ) : (
        <Typography variant="body2" role="status" sx={{ color: bad ? 'warning.main' : 'text.secondary' }} data-testid="currency-paste-status">
          {text}
        </Typography>
      )}
    </Box>
  )
}
