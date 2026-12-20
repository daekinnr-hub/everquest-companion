// The sidebar's STATE — its query, its filtered lists, and which row is selected.
//
// IT LIVES ABOVE THE PANE, not inside it, and that is the whole reason this file exists: the
// pane LISTS the mobs and the surface PINS them, and both must be showing the same set. Typing
// "sarnak" has to narrow the map and the list together, so the filtered rows are derived exactly
// once, here, and handed to both. A pane that owned its own query would need a callback back up
// to the surface, and the two would be one render out of step forever.
//
// EVERYTHING IS DERIVED FROM THE DATA, NEVER FROM THE QUERY. `mobRows` walks the 7,866-row
// catalog and `labelRows` walks the map's points; both are memoized on the zone / the points, so
// a keystroke re-filters an array that already exists. The catalog scan is the expensive half and
// it runs once per zone (MEASURED precedent: the same join costs ~3ms on the Mobs tab).
//
// THE SELECTION IS A ROW ID, not a coordinate. Ids survive re-filtering (the ring stays on the
// row you clicked while you keep typing) and they are cleared when the map changes, because a
// mob id means nothing in another zone.

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { MapData, MapPackPrefs, MapPoint, MapSearchHit, ZoneShort } from '@shared/maps'
import { metVersion } from '@shared/metInLog'
import type { MobEntry } from '@shared/types'
import { useMetVersion } from '../../lib/useMetInLog'
import { MOB_CATALOG } from '../mobs/mobSearch'
import { useWishlist } from '../wishlist/useWishlist'
import { CROSS_ZONE_LIMIT, crossZoneRows, type CrossZoneRow } from './crossZone'
import { loadPaneOpen, loadPaneView, savePaneOpen, savePaneView, useMapsEra, type PaneView } from './useMapData'
import type { MapViewport } from './useMapViewport'
import { useZoneTrack, type ZoneTrack } from './useZoneTrack'
import { useCrawlMode, type CrawlMode } from './useCrawlMode'
import { namedOnlyRows, placeMobRows } from '@shared/zonePlace'
import { useMobPlaces } from '../../lib/mobPlaces'
import { useNamedOnly, usePlaceMode, type ZonePlace } from './zonePlace'
import type { PinnedCard } from './MapMobCard'
import { paneHiddenCounts, useHideUnnamed, type PaneHiddenCounts } from './paneHidden'
import type { PlaceMode } from '@shared/zonePlace'
import type { MobPlaces } from '@shared/mobPlace'
import {
  filterPaneRows,
  labelRows,
  paneCounts,
  paneHiddenRows,
  paneMobRows,
  paneGestures,
  pinsForRows,
  wishedDrops,
  type LabelPaneRow,
  type MapPaneRow,
  type MobPaneRow,
  type PaneCounts,
  type PaneGate,
  type PaneSelection,
  type PlacedPin
} from './mobPins'

export interface MapPaneArgs {
  /** The LONG zone name to join the catalog on. `null` ⇒ no zone is open. */
  zoneName: string | null
  /** The map's own label points — `MapData.points`, already parsed by main. */
  points: readonly MapPoint[]
  /** The committed mob catalog. */
  catalog: MobEntry[]
  /** Identity of the loaded map. A change clears the selection. */
  mapId: string
  /** Centre the viewport on a map coordinate — `vp.centerOn`, curried by the caller. */
  onCenter: (x: number, y: number) => void
  /** The sidebar's view: on "Loot here" or "Drops by mob" the box searches the loot, so the mobs (and their pins) are not filtered. */
  view?: PaneView
}

export interface MapPaneState {
  query: string
  setQuery: (q: string) => void
  /** The mobs currently listed AND pinned. */
  mobs: MobPaneRow[]
  /** Every mob row of the zone, unfiltered (Loot here names its mobs from these). */
  allMobs: MobPaneRow[]
  /** The Raid / Normal choice's verdicts for the rows (zonePlace.tsx), read by the rows through `ZonePlaceContext`. */
  place: ZonePlace
  labels: LabelPaneRow[]
  counts: PaneCounts
  /** The pins the surface draws — computed HERE so the list and the map share one walk. */
  pins: PlacedPin[]
  /** The drawn set hit `MAX_PINS`. Stated in the pane rather than silently trimmed. */
  pinsCapped: boolean
  /** Row id → the wish-list drops that mob carries. Derived once, read by pane rows AND pins. */
  wishes: ReadonlyMap<string, readonly string[]>
  selectedId: string | null
  /** Where the selected row is, in map coordinates — the ring's position. */
  selectedAt: { x: number; y: number } | null
  /** The PANE ROW's click: ring the row and centre the map on it (mobPins.ts `paneGestures`). */
  select: (row: MapPaneRow, at?: { x: number; y: number }) => void
  /** The PIN's click: ring it where it stands, no centring — `at` is the SPECIFIC pin under the
   *  cursor, so a row with several spawn points rings that one. */
  mark: (row: MapPaneRow, at?: { x: number; y: number }) => void
}

export function useMapPane({ zoneName, points, catalog, mapId, onCenter, view = 'mobs' }: MapPaneArgs): MapPaneState {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<PaneSelection | null>(null)
  // The box echoes every keystroke; only the filtering waits for the paint to settle.
  const q = useDeferredValue(query)

  // The wish-list keys come FIRST because the row walk reads them: a wished common is listed
  // (mobRows' exemption), so the catalog scan re-runs on a wish edit as well as a zone change.
  // That is the same 3ms join, on an event that is a click, not a keystroke. The era switch and
  // the log's evidence (`met`) re-run it too: a mob out of era is not listed (mobRows), and one
  // the player met is back once the evidence arrives.
  const wishlist = useWishlist().list
  const wishedKeys = useMemo(() => new Set(wishlist.entries.map((e) => e.itemKey)), [wishlist.entries])
  const eraOnly = useMapsEra()
  // "Hide unnamed" (paneHidden.ts): off, the "a"/"an" commons are listed and pinned too.
  const hideUnnamed = useHideUnnamed()
  const gate = useMemo<PaneGate>(() => ({ wished: wishedKeys, era: eraOnly, commons: !hideUnnamed }), [wishedKeys, eraOnly, hideUnnamed])
  // The subscription (lib/useMetInLog): this view re-renders when the log meets more.
  useMetVersion()
  const met = metVersion()
  const allMobs = useMemo<MobPaneRow[]>(
    () => (zoneName == null ? [] : paneMobRows(zoneName, catalog, gate)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `met` keys the era verdicts mobRows reads through mobOutOfEra
    [zoneName, catalog, gate, met]
  )
  // The wish-list join — walks the zone's rows, not the catalog, so an edit re-derives cheaply.
  // Only the listed rows are walked, so a wished drop pins only through an in-era mob.
  const wishes = useMemo(() => {
    const m = new Map<string, readonly string[]>()
    if (wishedKeys.size > 0)
      for (const row of allMobs) {
        const hits = wishedDrops(row.entry, wishedKeys)
        if (hits.length > 0) m.set(row.id, hits)
      }
    return m
  }, [allMobs, wishedKeys])
  const allLabels = useMemo<LabelPaneRow[]>(() => labelRows(points), [points])
  // The Raid / Normal choice (shared/zonePlace.ts): the list and its pins show the view's mobs only.
  const mode = usePlaceMode()
  const placesOf = useMobPlaces()
  const placed = useMemo(() => placeMobRows(allMobs, mode, (name) => placesOf(name).places), [allMobs, mode, placesOf])
  // Named only (zonePlace.tsx): common mobs off the list and the map; a wish-list dropper stays.
  const namedOnly = useNamedOnly()
  const named = useMemo(() => (namedOnly ? namedOnlyRows(placed.rows, (name) => placesOf(name).places, new Set(wishes.keys())) : { rows: placed.rows, hidden: 0 }), [namedOnly, placed, placesOf, wishes])
  const paneHidden = usePaneHidden({ zoneName, catalog, gate, met }, { mode, namedOnly, placesOf, query: view === 'mobs' ? q : '' })
  const place = useMemo<ZonePlace>(() => ({ mode, unplaced: placed.unplaced, raidData: placed.raidData, hidden: placed.hidden, namedHidden: named.hidden, paneHidden }), [mode, placed, named.hidden, paneHidden])
  const mobs = useMemo(() => (view !== 'mobs' ? named.rows : filterPaneRows(named.rows, q)), [named, q, view])
  const labels = useMemo(() => filterPaneRows(allLabels, q), [allLabels, q])
  const counts = useMemo(() => paneCounts(allMobs, allLabels), [allMobs, allLabels])
  const drawn = useMemo(() => pinsForRows(mobs), [mobs])

  // A row id from another zone would ring a coordinate that is no longer on this map.
  useEffect(() => {
    setSelected(null)
  }, [mapId])

  // The two clicks that select (mobPins.ts carries the why): a row centres, a pin does not.
  const { select, mark } = useMemo(() => paneGestures(setSelected, onCenter), [onCenter])

  return {
    query,
    setQuery,
    mobs,
    allMobs,
    place,
    labels,
    counts,
    pins: drawn.pins,
    pinsCapped: drawn.capped,
    wishes,
    selectedId: selected?.id ?? null,
    selectedAt: selected ? { x: selected.x, y: selected.y } : null,
    select,
    mark
  }
}

/**
 * What the mob list's own rules keep off it (paneHidden.ts), counted on the rows the Raid / Normal view, Named only and
 * the search box would show: the "N hidden: <reason> · Show" lines under its heading. Walks the zone once more only
 * when the zone, the gate or the log's evidence move; the narrowing is cheap.
 */
function usePaneHidden(
  zone: { zoneName: string | null; catalog: MobEntry[]; gate: PaneGate; met: number },
  narrow: { mode: PlaceMode; namedOnly: boolean; placesOf: (name: string) => MobPlaces; query: string }
): PaneHiddenCounts {
  const { zoneName, catalog, gate, met } = zone
  const rows = useMemo(
    () => (zoneName == null ? { commons: [], notOut: [], releases: [] } : paneHiddenRows(zoneName, catalog, gate)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `met` keys the era verdicts, as `allMobs` above
    [zoneName, catalog, gate, met]
  )
  const { mode, namedOnly, placesOf, query } = narrow
  const wished = gate.wished
  return useMemo(() => {
    const places = (name: string): MobPlaces['places'] => placesOf(name).places
    const narrowed = (r: MobPaneRow[]): MobPaneRow[] => {
      const placed = placeMobRows(r, mode, places).rows
      if (!namedOnly) return placed
      const keep = new Set(placed.filter((x) => wished !== undefined && wishedDrops(x.entry, wished).length > 0).map((x) => x.id))
      return namedOnlyRows(placed, places, keep).rows
    }
    return paneHiddenCounts(rows, narrowed, query)
  }, [rows, mode, namedOnly, placesOf, query, wished])
}

// ---- the SOMEWHERE ELSE half ---------------------------------------------------------------

/** Module-level empty so a query that asks nothing hands the pane a STABLE reference. */
const NO_HITS: MapSearchHit[] = []

/** Module-level empty for the same reason, on the merged side. */
const NO_ROWS: CrossZoneRow[] = []

/**
 * The MAP CORPUS half of the third section: label text in every installed pack.
 *
 * This is the capability the toolbar's `All zones` scope carried, moved into the one filter box —
 * "which zone is Ambassador D`Vinn in?" is a question the corpus makes answerable and nothing
 * else in the app answers. It is a SECTION rather than a mode because the two other sections are
 * scoped to the map on screen: one query, three answers, each labelled with where it came from.
 *
 * It carries the viewer's pack prefs for the same reason the old in-zone search did — the corpus
 * index is built once under DEFAULT prefs and ignores them, but `maps:search` takes one field and
 * the caller has no business deciding which half reads it.
 *
 * The zone ON SCREEN is NOT filtered here: `crossZoneRows` drops it from both halves at once, so
 * the exclusion is stated in one place and a zone change re-derives rather than re-fetching.
 */
export function useCorpusHits(args: { query: string; prefs: MapPackPrefs }): MapSearchHit[] {
  const { query } = args
  const [hits, setHits] = useState<MapSearchHit[]>(NO_HITS)
  // The pref FIELDS, not the object — useMapData.ts's rule: a caller that rebuilds `prefs` every
  // render must not be able to re-query on every render.
  const { geometry, labels } = args.prefs

  useEffect(() => {
    if (query.length === 0) {
      setHits(NO_HITS)
      return
    }
    let cancelled = false
    void window.eq
      .searchMapPoints(query, {
        limit: CROSS_ZONE_LIMIT,
        prefs: {
          ...(geometry == null ? {} : { geometry }),
          ...(labels == null ? {} : { labels })
        }
      })
      .then((res) => {
        if (!cancelled) setHits(res)
      })
      .catch(() => {
        if (!cancelled) setHits(NO_HITS)
      })
    return () => {
      cancelled = true
    }
  }, [query, geometry, labels])

  return hits
}

/**
 * THE THIRD SECTION, whole: the map corpus and the wiki's bestiary, ranked into one list (JOS-135).
 *
 * The bestiary half is a FLAT SCAN in the renderer over the committed catalog (crossZone.ts carries
 * the measurement), so it costs no IPC and answers while the map-corpus promise is still in flight;
 * the merge simply re-runs when it lands. The installed stems come from the pack listing so a row
 * can say "no map installed for this zone" instead of taking you to an empty picker.
 */
export function useCrossZoneRows(args: {
  query: string
  hits: readonly MapSearchHit[]
  here: ZoneShort | null
  zones: readonly ZoneShort[]
}): CrossZoneRow[] {
  const { query, hits, here, zones } = args
  const installed = useMemo(() => new Set(zones), [zones])
  // Each row carries its mob's era verdict, which the player's own log can overrule.
  const met = useMetVersion()
  const era = useMapsEra()
  return useMemo(() => {
    void met
    if (query.length === 0) return NO_ROWS
    return crossZoneRows({ query, catalog: MOB_CATALOG, hits, here, installed, era })
  }, [query, hits, here, installed, met, era])
}

// ---- the view's whole pane wiring, in one call ------------------------------------------

/** Scale bump when centring from a FITTED view — fitted, a spawn point is a couple of pixels. */
const JUMP_ZOOM = 6

/** Module-level so "no map loaded" is a STABLE reference: a fresh `[]` per render would
 *  re-derive the label rows on every render of the view. */
const NO_POINTS: readonly MapPoint[] = []

export interface ZonePaneState extends MapPaneState {
  /** Is the sidebar on screen? ON by default, remembered in `eq.maps.pane`. */
  open: boolean
  setOpen: (open: boolean) => void
  /**
   * Open the sidebar for THIS VISIT without remembering it: an arrival that asks for a mob's pin
   * (mapFocus.ts) needs the pins on screen, and they draw only while the sidebar is open. The
   * stored choice (`eq.maps.pane`) is left as the user set it, so the next visit opens as before.
   */
  reveal: () => void
  /** Matches in every OTHER zone - map labels and wiki mobs alike. Empty until the box has text. */
  hits: CrossZoneRow[]
  /** The track list for this map (map-waypoints). */
  track: ZoneTrack
  /** Centre the map on a position, zooming in from a fitted view (a tracked row's click). */
  center: (x: number, y: number) => void
  /** Crawl mode: its switch, and the mobs killed this visit that the rows and pins dim. */
  crawl: CrawlMode
  /** The sidebar's view, the mob list or Loot here (remembered, `eq.maps.paneView`). */
  view: PaneView
  setView: (view: PaneView) => void
  /** The mob card pinned open (MapMobCard.tsx), one at a time; a row's click or a pin's opens it, a zone change closes it. */
  card: PinnedCard | null
  openCard: (card: PinnedCard) => void
  closeCard: () => void
}

/** The pinned mob card's state: one card, closed when the map changes (a row of another zone means nothing here). */
function usePinnedCard(mapId: string): Pick<ZonePaneState, 'card' | 'openCard' | 'closeCard'> {
  const [card, setCard] = useState<PinnedCard | null>(null)
  const closeCard = useCallback(() => {
    setCard(null)
  }, [])
  useEffect(() => {
    setCard(null)
  }, [mapId])
  return { card, openCard: setCard, closeCard }
}

/**
 * Everything MapsView needs to render the sidebar and its pins: the persisted open flag, the pane
 * state wired to the viewport's `centerOn`, and the cross-zone hits for the same query.
 *
 * It lives here rather than inline in the view for the reason the whole module does — the pane
 * and the surface must read ONE derivation — and because the view is at the repo's complexity
 * ceiling and this is a self-contained slice of it.
 */
export function useZonePane(args: {
  vp: MapViewport
  /** The map on screen, or null while none is loaded. */
  data: MapData | null
  /** The LONG zone name to join the catalog on, or null when nothing is open. */
  zoneName: string | null
  /** The viewer's per-layer pack preference, carried into the cross-zone search. */
  prefs: MapPackPrefs
  /** Every stem an installed pack provides — so a cross-zone row knows whether it has a map. */
  zones: readonly ZoneShort[]
}): ZonePaneState {
  const { vp, data, zoneName, prefs, zones } = args
  const [open, setOpenState] = useState<boolean>(loadPaneOpen)
  const setOpen = useCallback((next: boolean) => {
    setOpenState(next)
    savePaneOpen(next)
  }, [])
  const reveal = useCallback(() => {
    setOpenState(true)
  }, [])
  const [paneView, setViewState] = useState<PaneView>(loadPaneView)
  const setView = useCallback((next: PaneView) => {
    setViewState(next)
    savePaneView(next)
  }, [])

  const { centerOn, zoomedIn, view } = vp
  // The view read through a ref, so `onCenter` (and the pane's `select` built on it) keeps one
  // identity while the map pans and zooms, and the memoized sidebar does not redraw every frame.
  const viewNow = useRef({ zoomedIn, scale: view.scale })
  viewNow.current = { zoomedIn, scale: view.scale }
  const onCenter = useCallback(
    (x: number, y: number) => {
      // The same rule the label search's jump uses: centring from a fitted view also zooms in;
      // an already-zoomed view keeps the scale the user chose.
      const v = viewNow.current
      centerOn(x, y, v.zoomedIn ? undefined : v.scale * JUMP_ZOOM)
    },
    [centerOn]
  )

  const pane = useMapPane({
    zoneName,
    points: data?.points ?? NO_POINTS,
    catalog: MOB_CATALOG,
    mapId: data?.zone ?? '',
    onCenter,
    view: paneView
  })
  // The box echoes every keystroke; only what reaches the IPC and the catalog scan waits for the
  // paint to settle.
  // On Loot here the box searches the loot, not every map: no cross-zone search runs.
  const query = useDeferredValue(paneView !== 'mobs' ? '' : pane.query).trim()
  const hits = useCrossZoneRows({
    query,
    hits: useCorpusHits({ query, prefs }),
    here: data?.zone ?? null,
    zones
  })
  const track = useZoneTrack(data)
  const crawl = useCrawlMode(data?.zone ?? null)
  const card = usePinnedCard(data?.zone ?? '')
  return { ...pane, open, setOpen, reveal, hits, track, center: onCenter, crawl, view: paneView, setView, ...card }
}

/** What the surface needs from the pane: the pins, the selection, the wish-list join, and the
 *  `mark` a clicked pin routes through (MapMobPins.tsx) — the no-centre half of the selection,
 *  because the pin is already under the cursor. Null ⇒ draw nothing. */
export interface PaneOverlay {
  pins: readonly PlacedPin[]
  selectedId: string | null
  selectedAt: { x: number; y: number } | null
  wishes: ReadonlyMap<string, readonly string[]>
  mark: (row: MapPaneRow, at?: { x: number; y: number }) => void
  /** Row ids on the track list, and the right-click that adds or removes one. */
  tracked: ReadonlySet<string>
  toggleTrack: (row: MapPaneRow) => void
  /** Crawl mode's killed-this-visit mobs (`mobKey`s), drawn dimmed. */
  crawled: ReadonlySet<string>
  /** A pin's click also pins its mob's card beside it (MapMobCard.tsx). */
  openCard: (card: PinnedCard) => void
  /** A card is pinned open: the pins drop their browser tooltip (MapMobPins.tsx). */
  cardOpen: boolean
}

export function paneOverlay(pane: ZonePaneState): PaneOverlay | null {
  if (!pane.open) return null
  return {
    pins: pane.pins,
    selectedId: pane.selectedId,
    selectedAt: pane.selectedAt,
    wishes: pane.wishes,
    mark: pane.mark,
    tracked: pane.track.ids,
    toggleTrack: pane.track.toggle,
    crawled: pane.crawl.killed,
    openCard: pane.openCard,
    cardOpen: pane.card !== null
  }
}
