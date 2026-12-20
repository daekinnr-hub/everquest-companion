// maps/ZoneSwapLine.tsx — "Loadout swap: yes" (owner, 2026-12-12), under the key a zone needs: one line,
// shared by the Maps tab's travel row and the World map's zone panel, like ZoneKeyLine.tsx. A zone nobody
// has tried draws nothing (shared/zoneLoadoutSwap.ts says where each answer comes from).

import type { JSX } from 'react'
import { Box } from '@mui/material'
import { loadoutSwapAt } from '@shared/zoneLoadoutSwap'

const HINT = 'Where the game lets you change your class loadout: cities and a few safe zones. From the wiki and player reports.'

export function ZoneSwapLine({ stem, fontSize = 13 }: { stem: string | null | undefined; fontSize?: number | string }): JSX.Element | null {
  const can = loadoutSwapAt(stem)
  if (can === null) return null
  return (
    <Box data-testid="zone-swap" data-can={can ? 'yes' : 'no'} title={HINT} sx={{ fontSize, color: 'text.secondary' }}>
      Loadout swap: <Box component="span" sx={{ fontWeight: 600, color: 'text.primary' }}>{can ? 'yes' : 'no'}</Box>
    </Box>
  )
}
