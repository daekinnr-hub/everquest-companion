// maps/MiniMapFooter.tsx — the line under a minimap (maps/MapMiniMap.tsx): "Show on map ›", then whose spawns and
// their locs as the app's /waypoint copy (CopyLoc), each with the share of spawns the page states. The Faction
// Planner's card (owner 2026-12-07) and the mob page (owner 2026-12-16) draw the same line; with no loc to list the
// host's `note` says why ("no location on the wiki page").

import type { JSX } from 'react'
import { Box, Stack, Typography } from '@mui/material'
import type { MobEntry } from '@shared/types'
import { CopyLoc } from '../../components/CopyLoc'
import { CellLink } from '../../lib/CellLink'
import { MINIMAP_W } from './MapMiniMap'

const small = { fontSize: 12, color: 'text.secondary' } as const
/** Locs listed under the map; a mob with more spawns says how many more. */
const MAX_LOCS = 3

export interface MiniMapFooterProps {
  /** the catalog row whose stated spawns are listed; absent or with no loc, `note` is said instead */
  entry?: MobEntry | undefined
  /** what comes before the locs: "goblin warlord", "Joogl Honeybugger (turn-in)", "2 spawn points" */
  lead: string
  /** said when there is no loc to list */
  note?: string | undefined
  /** "Show on map ›": the Maps tab at this pin or zone; absent, no link */
  onShow?: (() => void) | undefined
  /** the link's hover */
  showTitle?: string
}

export function MiniMapFooter({ entry, lead, note, onShow, showTitle = 'Opens the Maps tab on this pin.' }: MiniMapFooterProps): JSX.Element {
  const locs = entry?.loc ?? []
  const zone = entry?.zones?.[0]
  return (
    <Stack direction="row" useFlexGap sx={{ mt: 0.75, columnGap: 1, rowGap: 0.25, alignItems: 'baseline', flexWrap: 'wrap', maxWidth: MINIMAP_W }}>
      {onShow !== undefined && (
        <Box component="span" sx={{ fontSize: 13 }} data-testid="minimap-show" title={showTitle}>
          <CellLink text="Show on map ›" onOpen={onShow} />
        </Box>
      )}
      {locs.length > 0 && entry !== undefined ? (
        <Typography component="span" sx={small} data-testid="minimap-loc">
          {`${lead} · loc `}
          {locs.slice(0, MAX_LOCS).map((l, i) => (
            <span key={`${String(l.ns)},${String(l.ew)}`}>
              {i > 0 && ' · '}
              <CopyLoc loc={l} mob={entry.name} {...(zone === undefined ? {} : { zone })} />
              {l.pct !== undefined && ` (${String(l.pct)}% of spawns)`}
            </span>
          ))}
          {locs.length > MAX_LOCS && ` (+${String(locs.length - MAX_LOCS)} more)`}
        </Typography>
      ) : (
        note !== undefined && (
          <Typography component="span" sx={small} data-testid="minimap-note">
            {note}
          </Typography>
        )
      )}
    </Stack>
  )
}
