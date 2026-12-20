// maps/MapZoneSize.tsx — the zone's size and how long it takes to cross it (shared/zoneSize.ts), a small card over
// the map's bottom-left corner. Owner, 2026-12-06: "wow do we know how big each zone is?", AC1: "Sure (mount
// speed, walk speed, run speed)", then fixed tiers: "maybe just WALK / RUN / SoW / Mount level 1 / Mount level 4",
// "no button though". No controls: the tiers (the game's own Velocity, read in game), a "more" fold, and the player's
// own fastest /loc pair.

import { useState, type JSX } from 'react'
import { Box, Typography } from '@mui/material'
import { Tooltip } from '../../lib/Tooltip'
import type { MapBounds } from '@shared/maps'
import { crossingTime, fastestMeasured, MORE_TIERS, SHORT_TIERS, zoneExtent, type SpeedTier } from '@shared/zoneSize'
import { useMoveSpeeds } from './useMoveSpeeds'

const fmt = (n: number): string => Math.round(n).toLocaleString('en-US')

function Tier({ tier, long }: { tier: SpeedTier; long: number }): JSX.Element {
  const t = tier.ups === null ? null : crossingTime(long, tier.ups)
  return (
    <Tooltip title={tier.basis}>
      <span data-testid={`maps-zone-size-${tier.key}`}>
        {tier.label} {t === null ? '-' : `${tier.approx ? '~' : ''}${t}`}
      </span>
    </Tooltip>
  )
}

export default function MapZoneSize({ bounds }: { bounds: MapBounds }): JSX.Element | null {
  const { speeds } = useMoveSpeeds()
  const [more, setMore] = useState(false)
  const ext = zoneExtent(bounds)
  if (ext === null) return null
  const mine = fastestMeasured(speeds)
  const row = { display: 'flex', gap: 1, flexWrap: 'wrap' } as const
  return (
    // zIndex 3, the legend's: above the raised zone-line labels (2), which took its "more" click once the sidebar grew
    // by its pictures' width and the map narrowed (2026-12-16).
    <Box
      data-testid="maps-zone-size"
      sx={{ position: 'absolute', left: 8, bottom: 8, zIndex: 3, px: 1, py: 0.5, borderRadius: 1, bgcolor: 'rgba(16,18,22,0.85)', border: '1px solid', borderColor: 'divider' }}
    >
      <Tooltip title="The zone map's drawn extent, west to east by north to south. The zone line can sit a little past the last drawn line, so the times are about, across the long side.">
        <Typography variant="caption" sx={{ display: 'block' }}>
          {fmt(ext.width)} × {fmt(ext.length)} units · about, across:
        </Typography>
      </Tooltip>
      <Typography variant="caption" color="text.secondary" component="div" sx={row}>
        {SHORT_TIERS.map((t) => <Tier key={t.key} tier={t} long={ext.long} />)}
        <span
          role="button"
          tabIndex={0}
          data-testid="maps-zone-size-more"
          onClick={() => { setMore((m) => !m) }}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setMore((m) => !m) }}
          style={{ cursor: 'pointer', textDecoration: 'underline dotted' }}
        >
          {more ? 'less' : 'more'}
        </span>
      </Typography>
      {more && (
        <Typography variant="caption" color="text.secondary" component="div" sx={row}>
          {MORE_TIERS.map((t) => <Tier key={t.key} tier={t} long={ext.long} />)}
        </Typography>
      )}
      {mine !== null && (
        <Tooltip title="Your own fastest pair of /loc lines in one zone (run or mounted), from your log.">
          <Typography variant="caption" color="text.secondary" component="div" data-testid="maps-zone-size-mine">
            You, measured: {mine.ups.toFixed(0)}/s, {crossingTime(ext.long, mine.ups)}
          </Typography>
        </Tooltip>
      )}
    </Box>
  )
}
