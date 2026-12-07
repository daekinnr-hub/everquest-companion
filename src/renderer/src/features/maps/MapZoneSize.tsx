// maps/MapZoneSize.tsx — the zone's size and how long it takes you to cross it (shared/zoneSize.ts), a small card over
// the map's bottom-left corner. Owner, 2026-12-06: "wow do we know how big each zone is?", then AC1: "Sure (mount
// speed, walk speed, run speed)".

import type { JSX } from 'react'
import { Box, Button, Typography } from '@mui/material'
import { Tooltip } from '../../lib/Tooltip'
import type { MapBounds } from '@shared/maps'
import { crossingTime, MEASURE_HOW, MOVE_MODES, zoneExtent, type MoveMode } from '@shared/zoneSize'
import { useMoveSpeeds } from './useMoveSpeeds'

const LABEL: Record<MoveMode, string> = { walk: 'walk', run: 'run', mount: 'mount' }
const fmt = (n: number): string => Math.round(n).toLocaleString('en-US')

export default function MapZoneSize({ bounds }: { bounds: MapBounds }): JSX.Element | null {
  const { speeds, lastPair, markWalk } = useMoveSpeeds()
  const ext = zoneExtent(bounds)
  if (ext === null) return null
  return (
    <Box
      data-testid="maps-zone-size"
      sx={{ position: 'absolute', left: 8, bottom: 8, zIndex: 2, px: 1, py: 0.5, borderRadius: 1, bgcolor: 'rgba(16,18,22,0.85)', border: '1px solid', borderColor: 'divider' }}
    >
      <Tooltip title="The zone map's drawn extent, west to east by north to south. The zone line can sit a little past the last drawn line.">
        <Typography variant="caption" sx={{ display: 'block' }}>
          {fmt(ext.width)} × {fmt(ext.length)} units
        </Typography>
      </Tooltip>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        <span>about, across the long side:</span>
        {MOVE_MODES.map((mode) => {
          const s = speeds[mode]
          const t = crossingTime(ext.long, s?.ups)
          return (
            <Tooltip key={mode} title={s === undefined ? MEASURE_HOW[mode] : `${s.ups.toFixed(1)} units a second, measured from your /loc lines`}>
              <span data-testid={`maps-zone-size-${mode}`}>
                {LABEL[mode]} {t ?? '-'}
              </span>
            </Tooltip>
          )
        })}
      </Typography>
      {markWalk !== null && lastPair !== null && (
        <Tooltip title="Your last two /loc lines in this zone. The log cannot tell walking from a stop-start run, so say so when it was walked.">
          <Button size="small" onClick={markWalk} data-testid="maps-zone-size-mark-walk" sx={{ p: 0, minWidth: 0, fontSize: 11 }}>
            Last /loc pair {lastPair.ups.toFixed(1)}/s: that was walking
          </Button>
        </Tooltip>
      )}
    </Box>
  )
}
