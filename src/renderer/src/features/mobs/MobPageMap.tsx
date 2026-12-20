// mobs/MobPageMap.tsx — the mob page's minimap (owner, 2026-12-16, on Arch Inspector Nibi`zi's page: "can we show
// that widget we already have, the mini map, and the location of this mob?").
//
// NOTHING NEW IS DRAWN. It is the Faction Planner's minimap (maps/MapMiniMap.tsx) with the planner's footer
// (maps/MiniMapFooter.tsx), fed the spot `mapFocus.mobMapSpot` names: the pins are the mob's Maps sidebar row's, the
// ones the Zone map draws, and the line under it is that row's own note ("2 spawn points", "no location on the wiki
// page", "position stated, but the page lists 3 zones", MapMobPaneRow `rowNote`). A mob with no pin still gets its
// zone's map, said so, and "Show on map ›" opens the zone; a click on the map opens it too.
//
// LAZY. MobPage loads this module (and the map canvas with it) only when the page has a zone to draw, and the zone's
// geometry arrives through the Maps tab's own loader once it mounts (`useMapData`).

import type { JSX } from 'react'
import { Box } from '@mui/material'
import type { MobEntry } from '@shared/types'
import MapMiniMap from '../maps/MapMiniMap'
import { MiniMapFooter } from '../maps/MiniMapFooter'
import { rowNote } from '../maps/MapMobPaneRow'
import type { MobMapSpot } from '../maps/mapFocus'
import { zoneLabel } from '../maps/zoneOptions'

/** The line before the locs, or the reason there are none, from the sidebar row's own note. */
export function spotWords(spot: MobMapSpot): { lead: string; note: string } {
  const row = spot.row
  if (row === undefined) return { lead: '', note: 'no location on the wiki page' }
  const said = rowNote(row)
  const n = row.pins.length
  return { lead: n > 1 ? `${String(n)} spawn points` : '1 spawn point', note: said ?? 'no location on the wiki page' }
}

export default function MobPageMap({
  spot,
  entry,
  onShow
}: {
  spot: MobMapSpot
  entry: MobEntry | undefined
  /** the Maps tab at this pin (or the zone, with no pin); absent, no link and no click */
  onShow?: (() => void) | undefined
}): JSX.Element {
  const pins = spot.row?.pins ?? []
  const { lead, note } = spotWords(spot)
  const footer = (
    <MiniMapFooter
      entry={pins.length > 0 ? entry : undefined}
      lead={lead}
      note={note}
      onShow={onShow}
      showTitle={spot.focus === null ? 'Opens the Maps tab on this zone.' : 'Opens the Maps tab on this pin.'}
    />
  )
  return (
    <Box data-testid="mob-page-map" sx={{ '&:not(:empty)': { mb: 1.5 } }}>
      <MapMiniMap
        zone={spot.zone}
        pins={pins}
        title={`Where · ${zoneLabel(spot.zone)}`}
        footer={footer}
        showEmpty
        {...(onShow === undefined ? {} : { onOpen: onShow })}
      />
    </Box>
  )
}
