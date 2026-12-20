// maps/MapMiniMap.tsx — a SMALL FIXED MAP of one zone with pins on it: no pan, no zoom, no drag (the
// Faction Planner's card, owner 2026-12-07 "do it" on the minimap mockup; style B with A's floor dots).
//
// NOTHING HERE PARSES OR DRAWS A MAP OF ITS OWN. The zone arrives through the Maps tab's own loader
// (`useMapData`, under the same pack prefs), its lines through the Maps tab's canvas (`MapCanvas`) fed a
// fixed whole-zone view (`fit`, as the Map pins overlay does), its zone-line labels through the Maps
// tab's label layer, its floors through the Maps tab's own bands (`mapFloorBands`), and every pin
// through `project`, the one seam every mark on a map goes through.
//
// FLOORS. A zone with one band is just the map. With more, every floor is drawn and one is bright (the
// canvas's own dimming of out-of-band walls, the Maps tab's floor slice), and a column of dots, lowest at
// the bottom, changes which: a ring marks the pin's floor, the filled dot the bright one. It opens on the
// pin's floor, which is GUESSED (`pinBand`: a wiki loc has no height) and said to be a guess, so the dots
// are how a wrong guess is put right. "Level N of M" is the Maps tab stepper's own wording.
//
// NO MAP, NO BOX. Until the zone's map has loaded, when this machine has no map file for it (the e2e
// harness has none), or with no pins, it renders nothing at all: no empty frame. A host that says why there is no pin
// (the mob page: "no location on the wiki page", owner 2026-12-16) asks for the bare zone with `showEmpty`.
//
// A CLICK OPENS THE FULL MAP when the host routes one (`onOpen`, the mob page): the frame is the button, the floor
// dots keep their own click.

import { useMemo, useState, type JSX, type ReactNode } from 'react'
import { Box, Typography } from '@mui/material'
import type { MapPackPrefs, ZoneShort } from '@shared/maps'
import { MapCanvas } from './MapCanvas'
import { MapPointsLayer } from './MapPointsLayer'
import { DEFAULT_LAYERS, fit, project, viewRect } from './mapGeometry'
import { bandLabel, bandRange, commonBand, mapFloorBands, pinBand, type FloorBand } from './floorSlice'
import { connectionPoints } from './labelLayout'
import { onActivateKey } from './mapPinChrome'
import { loadPackPrefs, useMapData } from './useMapData'

/** The drawing's size in CSS pixels: the mockup's, fixed, so a fit is computed once per zone. */
export const MINIMAP_W = 316
export const MINIMAP_H = 268
const SIZE = { w: MINIMAP_W, h: MINIMAP_H }

/** One spot on the minimap, in MAP coordinates (`mobPins` / `mapFromLoc`). */
export interface MiniMapPin {
  x: number
  y: number
  /** stated height, when the source gives one: it decides the pin's floor outright */
  z?: number
}

export interface MapMiniMapProps {
  zone: ZoneShort
  pins: readonly MiniMapPin[]
  /** drawn above the map ("Where · Clan Runnyeye") */
  title: ReactNode
  /** drawn under the map ("Show on map ›" and the loc) */
  footer?: ReactNode
  /** draw the zone even with no pins (the footer says why); default: no pins, no box */
  showEmpty?: boolean
  /** a click on the map opens the full one (the Maps tab); absent, the map is a picture */
  onOpen?: () => void
}

const small = { fontSize: 12, color: 'text.secondary' } as const

/** The pulsing pin: the theme's warning tone, the wiki pins' own (MapMobPins.tsx); still under reduced motion. */
function Pin({ at }: { at: { px: number; py: number } }): JSX.Element {
  const dot = { position: 'absolute', left: -5, top: -5, width: 10, height: 10, borderRadius: '50%' } as const
  return (
    <Box data-testid="minimap-pin" sx={{ position: 'absolute', left: at.px, top: at.py, width: 0, height: 0, pointerEvents: 'none', zIndex: 3 }}>
      <Box
        sx={{
          ...dot,
          border: 2,
          borderColor: 'warning.main',
          animation: 'eqcMiniPulse 1.6s ease-out infinite',
          '@keyframes eqcMiniPulse': { from: { transform: 'scale(1)', opacity: 0.9 }, to: { transform: 'scale(3.6)', opacity: 0 } },
          '@media (prefers-reduced-motion: reduce)': { animation: 'none', opacity: 0 }
        }}
      />
      <Box sx={{ ...dot, bgcolor: 'warning.main', boxShadow: '0 0 0 2px rgba(0,0,0,0.85)' }} />
    </Box>
  )
}

/** The floor dots, lowest at the bottom: the filled one is bright, a ring marks the pin's floor. */
function FloorDots({ bands, floor, pinFloor, onFloor }: { bands: readonly FloorBand[]; floor: number; pinFloor: number; onFloor: (f: number) => void }): JSX.Element {
  return (
    // a dot's click changes the floor, never opens the full map (the frame's `onOpen`)
    <Box data-testid="minimap-floors" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} sx={{ position: 'absolute', right: 8, bottom: 8, display: 'flex', flexDirection: 'column-reverse', gap: '5px', zIndex: 4 }}>
      {bands.map((b, i) => (
        <Box
          key={`${String(b.lo)}:${String(b.hi)}`}
          component="span"
          role="button"
          tabIndex={0}
          data-testid="minimap-floor"
          data-on={i === floor ? 'true' : undefined}
          data-pin={i === pinFloor ? 'true' : undefined}
          title={`Level ${String(i + 1)} of ${String(bands.length)}: elevation ${bandLabel(b)}${i === pinFloor ? " (the pin's)" : ''}`}
          onClick={() => onFloor(i)}
          onKeyDown={onActivateKey(() => onFloor(i))}
          sx={{
            display: 'block',
            width: 9,
            height: 9,
            borderRadius: '50%',
            cursor: 'pointer',
            border: 1,
            borderColor: i === pinFloor ? 'warning.main' : 'text.disabled',
            bgcolor: i === floor ? (i === pinFloor ? 'warning.main' : 'text.disabled') : 'transparent',
            '&:focus-visible': { outline: '1px solid', outlineColor: 'primary.main' }
          }}
        />
      ))}
    </Box>
  )
}

/** The pin's floor, said as a guess when it is one (`pinBand`). */
function FloorNote({ pinFloor, stated }: { pinFloor: number; stated: boolean }): JSX.Element {
  const n = String(pinFloor + 1)
  return (
    <Typography sx={{ ...small, mt: 0.5, maxWidth: MINIMAP_W }} data-testid="minimap-floor-note">
      {stated
        ? `The pin's level is its stated height's (level ${n}). The dots show the others.`
        : `The pin's level (${n}, ringed) is a guess from the walls around it: the loc has no height. Click a dot for another level.`}
    </Typography>
  )
}

/** One zone's map, its floors and the pins' floor, for a fixed whole-zone view; null until this zone's map is in. */
function useMiniMap(zone: ZoneShort, pins: readonly MiniMapPin[]) {
  const [prefs] = useState<MapPackPrefs>(loadPackPrefs)
  const { data: loaded } = useMapData(zone, prefs)
  // the loader keeps the previous zone's map while the next one loads: never draw pins on another zone
  const data = loaded?.zone === zone ? loaded : null
  const bands = useMemo(() => (data ? mapFloorBands(data) : []), [data])
  // -1: one floor (or none), nothing to slice
  const pinFloor = useMemo(
    () => (data && bands.length > 1 ? commonBand(pins.map((p) => pinBand(data.lines, bands, p, { layers: DEFAULT_LAYERS }))) : -1),
    [data, bands, pins]
  )
  // ONE fixed whole-zone view: nothing here moves it
  const vp = useMemo(() => {
    if (!data) return null
    const view = fit(data.bounds, SIZE)
    return { view, size: SIZE, rect: viewRect(view, SIZE), toScreen: (x: number, y: number) => project(view, SIZE, { x, y }) }
  }, [data])
  // the zone lines only ("to East Commonlands"): every label at this size would bury the walls
  const links = useMemo(() => (data ? connectionPoints(data.points) : []), [data])
  return { data, bands, pinFloor, vp, links }
}

const FRAME = { position: 'relative', width: MINIMAP_W, height: MINIMAP_H, bgcolor: 'background.default', border: 1, borderColor: 'divider', borderRadius: 1, overflow: 'hidden' } as const
const LEVEL_CHIP = { position: 'absolute', right: 6, top: 6, zIndex: 4, px: 0.75, py: 0.25, fontSize: 11, bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 1 } as const

/** The frame, and with `onOpen` the button that opens the full map (a click, Enter or Space). */
function frameProps(onOpen: (() => void) | undefined) {
  if (onOpen === undefined) return { sx: FRAME }
  return {
    sx: { ...FRAME, cursor: 'pointer', '&:focus-visible': { outline: '1px solid', outlineColor: 'primary.main' } },
    role: 'button',
    tabIndex: 0,
    title: 'Open the full map',
    'data-testid': 'minimap-open',
    onClick: onOpen,
    onKeyDown: onActivateKey(onOpen)
  }
}

export default function MapMiniMap({ zone, pins, title, footer, showEmpty = false, onOpen }: MapMiniMapProps): JSX.Element | null {
  const { data, bands, pinFloor, vp, links } = useMiniMap(zone, pins)
  const [picked, setPicked] = useState<number | null>(null)
  const floor = pinFloor >= 0 && picked !== null && picked < bands.length ? picked : pinFloor
  const zBand = useMemo(() => (floor >= 0 ? bandRange(bands, floor) : null), [bands, floor])
  if (!data || !vp || (pins.length === 0 && !showEmpty)) return null
  return (
    <Box data-testid="minimap" data-zone={zone} data-floors={bands.length}>
      <Typography sx={{ fontSize: 13, fontWeight: 600, mb: 0.75 }}>{title}</Typography>
      <Box {...frameProps(onOpen)}>
        <MapCanvas lines={data.lines} vp={vp} layers={DEFAULT_LAYERS} zBand={zBand} />
        <MapPointsLayer points={links} vp={vp} layers={DEFAULT_LAYERS} bands={bands} floor={floor >= 0 ? floor : null} />
        {pins.map((p, i) => (
          <Pin key={`${String(i)}:${String(p.x)},${String(p.y)}`} at={vp.toScreen(p.x, p.y)} />
        ))}
        {floor >= 0 && (
          <>
            <Box sx={LEVEL_CHIP} data-testid="minimap-level">
              Level {floor + 1} of {bands.length}
            </Box>
            <FloorDots bands={bands} floor={floor} pinFloor={pinFloor} onFloor={setPicked} />
          </>
        )}
      </Box>
      {footer}
      {pinFloor >= 0 && <FloorNote pinFloor={pinFloor} stated={pins.some((p) => p.z !== undefined)} />}
    </Box>
  )
}
