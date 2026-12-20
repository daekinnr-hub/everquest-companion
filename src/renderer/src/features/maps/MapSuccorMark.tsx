// maps/MapSuccorMark.tsx — the zone map's succor point (fork issue #42, eekwon, 2026-12-18: "it would be very helpful
// if the maps had the Succor points on the maps, so that we can pick difficulty and instantly port across maps"): a
// mark and a "Succor" label at the spot the wiki's zone page states (shared/succor.ts), where Pick Difficulty, Succor
// and Evacuate put you. Its hover says what it is, the wiki's words, the /loc and the page. A point outside the drawn
// map is not drawn (a wiki typo would float off the map). Takes no pointer events but its own.

import { useMemo, type JSX } from 'react'
import { Box } from '@mui/material'
import type { MapBounds, ZoneShort } from '@shared/maps'
import { succorPointOf, succorSpot, succorWhere, type SuccorPoint } from '@shared/succor'
import { Tooltip } from '../../lib/Tooltip'
import { HALO, pinTextStyle } from './mapPinChrome'
import type { MapViewport } from './useMapViewport'

/** The mark's colour: cyan, apart from the mobs' amber, the timers' red and the voidling's rose. */
export const SUCCOR_COLOR = '#26c6da'
const GLYPH_PX = 14

/** The succor mark, drawn on the map and in the icon legend (ZoneMapLegend.tsx). */
export function SuccorGlyph({ size = GLYPH_PX }: { size?: number }): JSX.Element {
  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        border: `2px solid ${SUCCOR_COLOR}`,
        background: 'rgba(0,0,0,0.55)',
        color: SUCCOR_COLOR,
        font: `700 ${String(size - 5)}px/1 inherit`,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxSizing: 'border-box',
        textShadow: HALO
      }}
    >
      S
    </span>
  )
}

/** The hover: what the point is, the wiki's words, the /loc and where it is written. */
export function succorTitle(p: SuccorPoint): string {
  const where = succorWhere(p)
  return `Succor point${where === '' ? '' : `, ${where}`}: Pick Difficulty, Succor and Evacuate put you here. /loc ${p.loc.slice(0, 2).join(', ')} (the wiki's ${p.page} page).`
}

/** Is the point inside the map's drawing (with a little room for a spot on the edge)? */
export function succorOnMap(p: SuccorPoint, b: MapBounds): boolean {
  const s = succorSpot(p)
  const pad = 0.05 * Math.max(b.maxX - b.minX, b.maxY - b.minY)
  return s.x >= b.minX - pad && s.x <= b.maxX + pad && s.y >= b.minY - pad && s.y <= b.maxY + pad
}

/** The zone's succor point on its map, or null when the wiki states none here (or one off the map). */
export function useSuccorOnMap(zone: ZoneShort, bounds: MapBounds): SuccorPoint | null {
  return useMemo(() => {
    const p = succorPointOf(zone)
    return p !== undefined && succorOnMap(p, bounds) ? p : null
  }, [zone, bounds])
}

export function MapSuccorMark({ zone, bounds, vp }: { zone: ZoneShort; bounds: MapBounds; vp: MapViewport }): JSX.Element | null {
  const point = useSuccorOnMap(zone, bounds)
  if (point === null) return null
  const s = succorSpot(point)
  const at = vp.toScreen(s.x, s.y)
  return (
    <Tooltip title={succorTitle(point)}>
      <Box data-testid="maps-succor" sx={{ position: 'absolute', left: at.px, top: at.py, transform: `translate(-${String(GLYPH_PX / 2)}px, -50%)`, zIndex: 2, display: 'flex', alignItems: 'center', gap: 0.5, cursor: 'help' }}>
        <SuccorGlyph />
        <span style={pinTextStyle(SUCCOR_COLOR, 11)}>Succor</span>
      </Box>
    </Tooltip>
  )
}
