// GapEraPick — the era banner Copy wiki page writes, beside the button, with a Classic / Kunark choice
// (owner, 2026-12-10, War-Hardened Legplates: "this is kunark era why did you give me classic"). The
// caption says what the era stands on (shared/wikiPageEra.ts): a zone plainly, a guess or nothing in the
// warning colour. A click on the other era keeps the player's pick for this row (gapEdits.ts `era`), which
// Copy and Publish then write; a click on the shown one keeps a guess as his, or drops his pick.

import { type JSX, useMemo } from 'react'
import { Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import type { GapRow } from '@shared/gaps'
import { eraPickWords, type PageEra, type PageEraPick } from '@shared/wikiPageEra'
import { Tooltip } from '../../lib/Tooltip'
import { saveGapEdit } from './gapEditsStore'

const ERAS: readonly [PageEra, string][] = [
  ['classic', 'Classic'],
  ['kunark', 'Kunark']
]

export function GapEraPick({ row, pageEra }: { row: GapRow; pageEra: (row: GapRow) => PageEraPick | undefined }): JSX.Element | null {
  const pick = useMemo(() => pageEra(row), [pageEra, row])
  if (pick === undefined) return null
  const chosen = row.edit?.era
  const shown = chosen ?? pick.era
  const words = eraPickWords(pick, chosen)
  // The shown era clicked again: a pick is dropped, the app's own is kept as the player's.
  const save = (next: PageEra | null): void => saveGapEdit(row, { ...row.edit, era: next ?? (chosen === undefined ? shown : undefined) })
  return (
    <Tooltip title={words.tip}>
      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', flexShrink: 0 }} data-testid="gaps-era-pick">
        <ToggleButtonGroup exclusive size="small" value={shown} onChange={(_e, next: PageEra | null) => save(next)} aria-label="Era banner">
          {ERAS.map(([era, label]) => (
            <ToggleButton key={era} value={era} sx={{ textTransform: 'none', py: 0, px: 1 }} data-testid={`gaps-era-${era}`}>
              {label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Typography variant="caption" sx={{ color: words.warn ? 'warning.main' : 'text.secondary', whiteSpace: 'nowrap' }} data-testid="gaps-era-caption">
          {words.caption}
        </Typography>
      </Stack>
    </Tooltip>
  )
}
