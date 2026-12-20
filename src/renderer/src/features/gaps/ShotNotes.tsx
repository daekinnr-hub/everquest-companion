// ShotNotes — what an item row's kept reading asks of the player, short (owner, 2026-12-13, on Tunic of
// Wrath +4's seven orange chips: "this is overwhelming and not helpful. what is it trying to tell me
// with all that orange text?"). A +N window is ONE line with its two buttons; a filled exaltation slot
// one line each; the per-stat ranges and the long forms under Details; any other check (a misread
// number) stays a chip (PasteZone `CheckChips`). The folding is shared/shotChecks.ts.

import { type JSX, useState } from 'react'
import { Box, Button, Stack } from '@mui/material'
import { shotNotes } from '@shared/shotChecks'
import type { ItemPageShot } from '@shared/wikiPage'
import { CheckChips, Line } from './PasteZone'
import { setItemShot, type StoredShot } from './itemShotsStore'

/** Keep (or forget) an item's reading. */
const keep = (name: string, shot: ItemPageShot | null): void => setItemShot(name, shot)

/**
 * The +N window's buttons (owner, 2026-10-21, D3; 2026-10-25): the upgrade rules' +0 numbers, `?`
 * where they do not take back to one value, or the box as the player corrected it.
 */
function TierButtons({ name, kept }: { name: string; kept: StoredShot }): JSX.Element {
  const atBase = (statsblock: string | undefined): void => keep(name, { ...kept, statsblock, tier: undefined, baseStatsblock: undefined })
  const base = kept.baseStatsblock
  return (
    <>
      {base !== undefined && (
        <Button size="small" onClick={() => atBase(base)} data-testid="gaps-shot-estimate">
          Use the +0 stats
        </Button>
      )}
      <Button size="small" onClick={() => atBase(kept.statsblock)} data-testid="gaps-shot-at-base">
        The box is +0 now
      </Button>
    </>
  )
}

/** Details: the long forms, shown on a click (the tooltip diet, AGENTS.md: no paragraph on a hover). */
function DetailsToggle({ open, onToggle }: { open: boolean; onToggle: () => void }): JSX.Element {
  return (
    <Button size="small" onClick={onToggle} data-testid="gaps-shot-details">
      {open ? 'Hide details' : 'Details'}
    </Button>
  )
}

export default function ShotNotes({ name, kept, checks }: { name: string; kept: StoredShot | undefined; checks: readonly string[] }): JSX.Element | null {
  const [open, setOpen] = useState(false)
  const view = shotNotes(kept, checks)
  if (view.tier === undefined && view.exalts.length === 0 && view.rest.length === 0) return null
  const toggle = view.details.length === 0 ? null : <DetailsToggle open={open} onToggle={() => setOpen((o) => !o)} />
  return (
    <Stack spacing={0.25} data-testid="gaps-shot-notes">
      {view.tier !== undefined && kept !== undefined && (
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap data-testid="gaps-shot-tier">
          <Line warn={view.tier.warn}>{view.tier.line}</Line>
          {view.tier.pending && <TierButtons name={name} kept={kept} />}
          {toggle}
        </Stack>
      )}
      {view.exalts.map(({ line, ok }, i) => (
        <Stack key={line} direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }} useFlexGap data-testid="gaps-shot-exalt">
          <Line warn={!ok}>{line}</Line>
          {view.tier === undefined && i === 0 && toggle}
        </Stack>
      ))}
      {open && (
        <Box sx={{ pl: 1.5, borderLeft: 2, borderColor: 'divider' }} data-testid="gaps-shot-details-list">
          {view.details.map((d) => (
            <Line key={d}>{d}</Line>
          ))}
        </Box>
      )}
      <CheckChips checks={view.rest} />
    </Stack>
  )
}
