// maps/MapLegend.tsx — THE ICON LEGEND ON A MAP (owner, 2026-12-12: "we need an icon legend on the MAP"): a small
// box over the map, a mark and its meaning a line, that folds to its title. The World map (world/WorldLegend.tsx)
// and the zone map (ZoneMapLegend.tsx) fill it, each with the marks drawn right now and no others, and each mark
// drawn by the layer's own code, so the key cannot show an icon the map does not.
//
// Open until folded, and remembered per map. Not the toolbar's "Legend" button: that is the map file's own colour key.

import type { JSX, ReactNode } from 'react'
import { Box, Typography, type SxProps, type Theme } from '@mui/material'
import ExpandLessIcon from '@mui/icons-material/ExpandLess'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import { useRawPref } from '../combat/useCombatPrefs'
import { onActivateKey } from './mapPinChrome'

export interface LegendRow {
  key: string
  icon: ReactNode
  text: string
}

export interface MapLegendProps {
  /** which map's fold to remember */
  map: 'world' | 'zone'
  rows: readonly LegendRow[]
  /** a light ground (the World map's Parchment and Ink) */
  light?: boolean
  /** where the box sits */
  sx: SxProps<Theme>
}

const DARK = { bgcolor: 'rgba(16,18,22,0.85)', color: 'text.primary', borderColor: 'divider' } as const
const LIGHT = { bgcolor: 'rgba(247,240,224,0.92)', color: '#3b2e1e', borderColor: 'rgba(90,61,16,0.4)' } as const

export function MapLegend({ map, rows, light = false, sx }: MapLegendProps): JSX.Element | null {
  const [folded, setFolded] = useRawPref(`eq.maps.legendFolded.${map}`)
  if (rows.length === 0) return null
  const open = folded !== '1'
  const toggle = (): void => setFolded(open ? '1' : null)
  const Arrow = open ? ExpandMoreIcon : ExpandLessIcon
  return (
    // A press on the box is not a press on the map: no drag, no waypoint copy.
    <Box
      data-testid={`${map}-legend`}
      data-world-ui
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      sx={[{ position: 'absolute', zIndex: 3, px: 1, py: 0.25, borderRadius: 1, border: '1px solid', cursor: 'default', overflowY: 'auto' }, light ? LIGHT : DARK, ...(Array.isArray(sx) ? (sx as readonly SxProps<Theme>[]) : [sx])] as SxProps<Theme>}
    >
      <Box role="button" tabIndex={0} aria-expanded={open} data-testid={`${map}-legend-toggle`} onClick={toggle} onKeyDown={onActivateKey(toggle)} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, cursor: 'pointer' }}>
        <Typography variant="caption" sx={{ fontWeight: 700, flexGrow: 1 }}>Icon legend</Typography>
        <Arrow sx={{ fontSize: 16 }} />
      </Box>
      {open &&
        rows.map((r) => (
          <Box key={r.key} data-testid={`${map}-legend-row`} data-row={r.key} sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
            <Box aria-hidden sx={{ width: 30, height: 20, flexShrink: 0, display: 'grid', placeItems: 'center' }}>{r.icon}</Box>
            <Typography variant="caption" sx={{ lineHeight: 1.25 }}>{r.text}</Typography>
          </Box>
        ))}
    </Box>
  )
}
