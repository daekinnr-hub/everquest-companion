// maps/useZoneTravel — what the zone on screen is for, and how you get to it.
//
// Owner ask (kaltinril 2026-09-11): *"could we update the maps section so that it shows the closest
// druid, wizard, boat, or item port? so if i'm on say befallen map, it should show the druid port
// to west commons"* and *"also to show the level range of the map area?"*.
//
// THREE ANSWERS, THREE WITNESSES, ONE HOOK:
//
//   THE EXITS come from the map on screen (`shared/zoneTravel.zoneExits`) - the client labels its
//   own zone lines and this app already parses them into `MapData.points`.
//   THE LEVEL BAND comes from the committed bestiary, through the SAME zone join the mob pins on
//   this map already make (`mobsInZone`). No second notion of "which mobs are here". Under the
//   era switch it leaves out the mobs out of era, as the list beside the map and Where to level
//   do (`zoneBands.zoneBandOf`).
//   THE PORTS come from main, once per EverQuest folder (`zonePortsPull`), derived from the spell and
//   item corpora that live there.
//
// ── "CLOSEST" IS A SEARCH, SINCE THE OWNER ASKED FOR ONE ────────────────────────────────────
//
// The first version read only the map on screen - one hop - on the argument that two hops is a
// route. The owner disagreed the moment he stood in a zone whose neighbours had no port either
// (2026-09-12: *"it should show the closest zone that has a port right?"*), and he is right that
// "no port within one hop" is not an answer to "where is the closest port". So main builds the
// whole graph once from every map's labels (`main/zoneGraph.ts`) and `shared/zoneTravel.nearestPorts`
// walks it breadth-first, up to `MAX_HOPS`. Until the graph arrives the search runs over the one
// map in hand, which is the old behaviour as an interim rather than a blank.
//
// A ZONE WITH NO LABELLED SEAMS STILL ANSWERS NOTHING OF ITS OWN, and the card says so rather than
// implying the zone is isolated - but the reverse edges the search adds mean a neighbour that
// labelled the shared seam still reaches it. Map packs vary; 93 of the default 213 label theirs.

import { useEffect, useMemo, useState } from 'react'
import { useMapsEra, useMapsRevision } from './useMapData'
import type { MapData } from '@shared/maps'
import {
  landings,
  nearestPorts,
  travelSeams,
  zoneExits,
  type Landing,
  type ZoneExit,
  type ZoneGraph,
  type ZonePort
} from '@shared/zoneTravel'
import { metVersion } from '@shared/metInLog'
import { landingEstimate } from '@shared/routeTime'
import { useSuccorTricks } from './travelSuccorTricks'
import type { ZoneLevelBand } from '@shared/zoneLevels'
import { zoneBandOf } from './zoneBands'
import { watchZonePorts } from './zonePortsPull'

export interface ZoneTravel {
  /** what the zone's own mobs say it is for, or null when the bestiary states no level here */
  band: ZoneLevelBand | null
  /** every seam this map labels — walk, dock crossing and portal alike */
  exits: ZoneExit[]
  /**
   * THE SEAMS THAT ARE THEMSELVES TRAVEL — dock crossings and portals, which the owner's ask
   * named beside the spells ("druid, wizard, boat, or item port"). In Legends the dock is served
   * by a TRANSLOCATOR NPC rather than a boat (owner, 2026-09-11); `shared/zoneTravel.travelSeams`
   * translates the map file's older wording once, and nothing downstream repeats it.
   *
   * A walk is not in here and that is the distinction: every zone touches something on foot, so
   * listing walks as ways to arrive would bury the crossings that matter under the ordinary.
   *
   * THE SEAM IS READ BOTH WAYS. This map states the dock; a translocator takes you either
   * direction, which is why these are drawn as arrivals rather than departures.
   */
  rides: ZoneExit[]
  /** one entry per zone a port lands in - here first, then nearest - with its casts and its walk */
  landings: Landing[]
  /** false until the port table has crossed from main; the card draws nothing rather than "none" */
  ready: boolean
}

/**
 * The whole graph, fetched once and kept. Until it arrives the
 * search runs over the one map on screen, which is exactly what the first version did and is the
 * honest interim: one hop, from labels already in hand, rather than nothing.
 *
 * ONLY A REAL GRAPH IS KEPT. A failed or EMPTY answer (no maps found yet, or main still settling
 * on the EQ directory) is null, so the one-hop interim stays in force, and it is not memoized, so
 * the next mount asks again. An empty Map kept forever used to win `graph ?? interim` and leave
 * every later card with no exits at all.
 */
let pendingGraph: Promise<ZoneGraph | null> | null = null
let graphRevision = 0
function allGraph(revision: number): Promise<ZoneGraph | null> {
  // The map files changed on disk (useMapData `checkMapFiles`): the kept graph describes the old ones.
  if (revision !== graphRevision) pendingGraph = null
  graphRevision = revision
  pendingGraph ??= window.eq
    .getZoneGraph()
    .then((rows): ZoneGraph | null => (rows.length === 0 ? null : new Map(rows)))
    .catch(() => null)
    .then((graph) => {
      if (graph === null) pendingGraph = null
      return graph
    })
  return pendingGraph
}

/** The whole zone graph (null until it arrives, or with no map files): the quest overlay's
 *  "closest zone" sort walks it (plan D30), the same graph the port search above does. */
export function useZoneGraph(): ZoneGraph | null {
  const [graph, setGraph] = useState<ZoneGraph | null>(null)
  const revision = useMapsRevision()
  useEffect(() => {
    let alive = true
    void allGraph(revision).then((g) => {
      if (alive) setGraph(g)
    })
    return () => {
      alive = false
    }
  }, [revision])
  return graph
}

/**
 * `stem` is the map-file stem (`commons`) and `zoneName` the bestiary's long name
 * (`West Commonlands`). They are the SAME ZONE in two dialects and this hook needs both: ports and
 * exits are keyed by stem, the mob catalog by long name. The first version passed only the long
 * name and compared it against port stems, so "does a port land HERE" never matched - Befallen
 * listed the Commons ports one hop away while Commons itself said none landed (owner, 2026-09-12:
 * *"this is wrong, you can port to west commons as a druid"*). He was right; the join was.
 */
export function useZoneTravel(stem: string | null, zoneName: string | null, data: MapData | null): ZoneTravel {
  const [ports, setPorts] = useState<ZonePort[] | null>(null)
  const [graph, setGraph] = useState<ZoneGraph | null>(null)
  const eraOnly = useMapsEra()
  const revision = useMapsRevision()
  useEffect(() => {
    let alive = true
    // The port table is shared by every zone and held per EverQuest folder (zonePortsPull.ts).
    const stopPorts = watchZonePorts(setPorts)
    void allGraph(revision).then((g) => {
      if (alive) setGraph(g)
    })
    return () => {
      alive = false
      stopPorts()
    }
  }, [revision])

  const exits = useMemo(() => (data === null ? [] : zoneExits(data.points)), [data])

  // The log's evidence version: a flagged mob the player met counts again once it arrives.
  const met = metVersion()
  const band = useMemo(() => {
    if (zoneName === null || zoneName === '') return null
    // The mob pins on this very map make the same join; reusing it is what stops the caption and
    // the pins ever describing two different sets of inhabitants.
    return zoneBandOf(zoneName, eraOnly)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `met` keys the era verdicts `zoneBandOf` reads through mobOutOfEra
  }, [zoneName, eraOnly, met])

  // "Succor tricks" (travelSuccorTricks.ts): Pick Difficulty and the character's succor spells, or nothing when off.
  const tricks = useSuccorTricks()
  const landed = useMemo(() => {
    if (ports === null || stem === null) return []
    // The map on screen is the seed graph until the full one lands; either way, one search.
    const seed: ZoneGraph = graph ?? new Map([[stem, exits]])
    // Each route's walk measured on the maps (owner, 2026-12-16: the Dreadlands route into Chardok is as few zones as
    // Skyfire's and far longer), so the list ranks the quicker one first (`shared/routeTime.ts`). A leg may start with
    // Pick Difficulty at the zone's succor point when that saves running (fork issue #42, `shared/succor.ts`).
    return landings(nearestPorts(seed, ports, stem, { eraOnly })).map((l) => ({ ...l, estimate: landingEstimate(l, seed, tricks) }))
  }, [stem, exits, ports, graph, eraOnly, tricks])

  const rides = useMemo(() => travelSeams(exits, eraOnly), [exits, eraOnly])

  // One object per change, not per render: the memoized travel card would redraw every map frame.
  const ready = ports !== null
  return useMemo(
    () => ({ band, exits, rides, landings: landed, ready }),
    [band, exits, rides, landed, ready]
  )
}
