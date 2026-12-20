// factions/FactionQuickWins.tsx — the "Quick wins" strip (owner, 2026-12-07, the remake): the factions closest to
// their next rung or to max with a known repeatable way, from the live standings (factionBestWays.ts `quickWins`).
// A click finds that faction's row in the table and opens it. Nothing when there is no win to show.

import { type JSX } from 'react'
import { Box, Paper, Stack, Typography } from '@mui/material'
import { wayCost, type QuickWin } from './factionBestWays'

export default function FactionQuickWins({ wins, onOpen }: { wins: readonly QuickWin[]; onOpen: (id: number, name: string) => void }): JSX.Element | null {
  if (wins.length === 0) return null
  return (
    <Paper variant="outlined" sx={{ px: 1.5, py: 1, mb: 1 }} data-testid="factions-quick-wins">
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'baseline', mb: 0.75 }}>
        <Typography variant="subtitle2" component="h2">
          Quick wins
        </Typography>
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          Closest to the next rung or to max. Click one to open it.
        </Typography>
      </Stack>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 1 }}>
        {wins.map((w) => (
          <Paper
            key={w.row.id}
            variant="outlined"
            role="button"
            tabIndex={0}
            data-testid="factions-quick-win"
            data-faction={w.row.name}
            onClick={() => onOpen(w.row.id, w.row.name)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onOpen(w.row.id, w.row.name)
              }
            }}
            sx={{ px: 1.25, py: 0.75, cursor: 'pointer', '&:hover': { borderColor: 'primary.main' } }}
          >
            <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
              {w.row.name}
            </Typography>
            <Typography variant="caption" component="div" noWrap title={`${w.way.name}, ${wayCost(w.way, w.repeats)}`}>
              <Box component="span" sx={{ color: 'warning.main' }}>
                {w.gap.toLocaleString('en-US')} {w.target}
              </Box>
              <Box component="span" sx={{ color: 'text.secondary' }}>
                {' '}
                · {w.way.name}, {wayCost(w.way, w.repeats)}
              </Box>
            </Typography>
          </Paper>
        ))}
      </Box>
    </Paper>
  )
}
