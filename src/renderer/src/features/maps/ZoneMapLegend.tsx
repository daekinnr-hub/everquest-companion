// maps/ZoneMapLegend.tsx — the zone map's icon legend (MapLegend.tsx): the marks the app puts over the drawn map,
// those on it now. The map file's own labels keep their author's colours, so they are one row, not a colour key
// (the toolbar's Legend button draws the file's).

import { useMemo, type JSX } from 'react'
import { useTheme } from '@mui/material'
import type { MapBounds, MapPoint, ZoneShort } from '@shared/maps'
import { mobKey } from '@shared/mobKey'
import { VoidlingGlyph } from '../../lib/VoidlingGlyph'
import { MapLegend, type LegendRow } from './MapLegend'
import { diamondStyle, ringStyle, teardropStyle } from './mapPinChrome'
import type { LayerMask } from './mapGeometry'
import { TRACK_COLOR } from './mapTrack'
import type { TimerPin } from './respawnPins'
import type { PaneOverlay } from './useMapPane'
import { useVoidlingsByStem } from './useVoidlings'
import { SuccorGlyph, useSuccorOnMap } from './MapSuccorMark'

/** Which marks are on the map now. */
export interface ZoneMarks {
  mobs: boolean
  wished: boolean
  crawled: boolean
  links: boolean
  labels: boolean
  tracked: boolean
  timers: boolean
  loc: boolean
}

export interface ZoneMarksInput {
  points: readonly MapPoint[]
  layers: LayerMask
  linkFor: (display: string) => ZoneShort | null
  pane: PaneOverlay | null
  tracked: boolean
  timers: readonly TimerPin[]
  loc: boolean
}

/** Read off what the layers are handed, once per change of it: a pan or a zoom reads nothing. */
export function useZoneMarks({ points, layers, linkFor, pane, tracked, timers, loc }: ZoneMarksInput): ZoneMarks {
  const text = useMemo(() => {
    const shown = points.map((p) => layers[p.layer] && p.layer !== 2 ? (linkFor(p.display) === null ? 'label' : 'link') : 'off')
    return { labels: shown.includes('label'), links: shown.includes('link') }
  }, [points, layers, linkFor])
  const [pins, wishes, crawled] = [pane?.pins, pane?.wishes, pane?.crawled]
  const mobs = useMemo(() => {
    let [wished, killed] = [false, false]
    for (const { row } of pins ?? []) {
      wished ||= wishes?.has(row.id) === true
      killed ||= crawled?.has(mobKey(row.name)) === true
    }
    return { mobs: (pins?.length ?? 0) > 0, wished, crawled: killed }
  }, [pins, wishes, crawled])
  return { ...text, ...mobs, tracked, timers: timers.some((t) => t.pins.length > 0), loc }
}

export function ZoneMapLegend({ zone, bounds, marks }: { zone: ZoneShort; bounds: MapBounds; marks: ZoneMarks }): JSX.Element | null {
  const { palette } = useTheme()
  const voidling = useVoidlingsByStem().get(zone)?.loc !== undefined
  const succor = useSuccorOnMap(zone, bounds) !== null
  const { mobs, wished, crawled, links, labels, tracked, timers, loc } = marks
  const rows = useMemo<LegendRow[]>(() => {
    const row = (on: boolean, key: string, icon: JSX.Element, text: string): LegendRow[] => (on ? [{ key, icon, text }] : [])
    return [
      ...row(mobs, 'mob', <span style={teardropStyle(palette.warning.main)} />, 'Named mob (wiki spot)'),
      ...row(wished, 'wished', <span style={teardropStyle(palette.success.main)} />, 'Drops something on your wish list'),
      ...row(crawled, 'crawled', <span style={{ ...teardropStyle(palette.warning.main), opacity: 0.3 }} />, 'Killed this visit'),
      ...row(timers, 'timer', <span style={diamondStyle(palette.error.main)} />, 'Respawn timer'),
      ...row(tracked, 'tracked', <span style={ringStyle(TRACK_COLOR, 15)} />, 'On your track list'),
      ...row(loc, 'loc', <span style={{ color: palette.info.main, fontSize: 20, lineHeight: '20px' }}>⌖</span>, 'Your last /loc'),
      ...row(voidling, 'voidling', <VoidlingGlyph size={18} />, 'Raid voidling'),
      ...row(succor, 'succor', <SuccorGlyph />, 'Succor point: Pick Difficulty, Succor and Evacuate put you here (wiki)'),
      ...row(labels, 'label', <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#d7a24a', boxShadow: '0 0 0 1px rgba(255,255,255,0.92)' }} />, 'Map label, hover for its name'),
      ...row(links, 'link', <span style={{ color: 'rgb(255,0,0)', fontSize: 11, fontWeight: 700 }}>to…</span>, 'Zone line, click to open that map')
    ]
  }, [palette, mobs, wished, crawled, links, labels, tracked, timers, loc, voidling, succor])
  return <MapLegend map="zone" rows={rows} sx={{ bottom: 8, right: 8, maxWidth: 230, maxHeight: 'calc(100% - 16px)' }} />
}
