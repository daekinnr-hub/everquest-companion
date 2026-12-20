// maps/MapVoidlingMark.tsx — the zone map's voidling (owner, 2026-12-08): a pin at the `/loc` your log read beside
// it when there is one, else a badge over the map's top-left corner, "Voidling here (seen <date>)". Both hover the
// spot's summary (shared/voidlings.ts `voidlingSummary`: when, the loc, what it opens, the wiki's words). The same
// spots as the World map's V and the Voidlings list (`useVoidlingsByStem`). Takes no pointer events but its own.

import { useMemo, type JSX } from 'react'
import { Box, Typography } from '@mui/material'
import type { ZoneShort } from '@shared/maps'
import { voidlingDay, voidlingSummary } from '@shared/voidlings'
import { Tooltip } from '../../lib/Tooltip'
import { VoidlingGlyph } from '../../lib/VoidlingGlyph'
import type { JumpTarget } from './crossZone'
import { mapFromLoc } from './mapGeometry'
import { onActivateKey } from './mapPinChrome'
import type { MapViewport } from './useMapViewport'
import { useVoidlingsByStem } from './useVoidlings'

const PIN_PX = 22
/** How far the badge's jump zooms in from the whole zone: less than the search's 6, so the way there stays on the map. */
const GO_ZOOM = 2.5

export function MapVoidlingMark({ zone, vp, onJump }: { zone: ZoneShort; vp: MapViewport; onJump: (to: JumpTarget) => void }): JSX.Element | null {
  const spot = useVoidlingsByStem().get(zone)
  const { toScreen } = vp
  const on = useMemo(() => (spot?.loc === undefined ? null : mapFromLoc({ ns: spot.loc[0], ew: spot.loc[1], z: spot.loc[2] })), [spot])
  const at = on === null ? null : toScreen(on.x, on.y)
  if (spot === undefined) return null
  // With a /loc, the badge takes you to it (owner, 2026-12-12: "should go to it on the map and zoom in slightly").
  const go = on === null ? undefined : (): void => onJump({ zone, at: { x: on.x, y: on.y }, zoom: GO_ZOOM })
  const title = `${voidlingSummary(spot)}${go === undefined ? '' : ' · click to go to it'}`
  const words = spot.lastTs !== undefined ? `Voidling here (seen ${voidlingDay(spot.lastTs)})` : spot.seedLast !== '' ? `Voidling here (the app's maintainer, ${spot.seedLast})` : 'Voidling here (wiki)'
  return (
    <>
      <Tooltip title={title}>
        <Box data-testid="maps-voidling-badge" role={go === undefined ? undefined : 'button'} tabIndex={go === undefined ? undefined : 0} onClick={go} onKeyDown={onActivateKey(go)} sx={{ position: 'absolute', left: 8, top: 8, zIndex: 2, display: 'flex', alignItems: 'center', gap: 0.5, px: 0.75, py: 0.25, borderRadius: 1, bgcolor: 'background.paper', border: '1px solid #e05a6b', cursor: go === undefined ? 'help' : 'pointer' }}>
          <VoidlingGlyph size={18} />
          <Typography variant="caption" sx={{ fontWeight: 700 }}>
            {words}
          </Typography>
        </Box>
      </Tooltip>
      {at !== null && (
        <Tooltip title={title}>
          <Box data-testid="maps-voidling-pin" sx={{ position: 'absolute', left: at.px, top: at.py, transform: 'translate(-50%, -50%)', zIndex: 2, cursor: 'help', filter: 'drop-shadow(0 0 2px #000)' }}>
            <VoidlingGlyph size={PIN_PX} />
          </Box>
        </Tooltip>
      )}
    </>
  )
}
