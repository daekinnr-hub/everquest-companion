// shared/worldMap/routeTricks.ts — a succor trick on the World map's route (fork #42 round 2, owner 2026-12-18: "sure we
// can include them, just maybe don't make it annoying and we need an opt out, it may get too confusing (port to abc,
// succcor, run to zone XYZ, change dificulty, blah blah)"). The route itself counts zone lines (route.ts) and a trick
// changes no zone, so the route is built as before; then, with "Succor tricks" on, the ONE walk across a zone that a
// trick shortens the most (shared/routeTime.bestTrick: the quickest succor spell the character has, else Pick
// Difficulty; at least 30 s saved at run speed) is named on its stop as one short line, its detail on hover.
//
// A walk is measured only where both ends are known on the zone's map: in from a zone line (the seam from the zone
// before) or from where you stand (your last /loc, in the zone the route starts in), out to the next zone line. A walk
// that starts where a stop's steps were done, or where a port lands, has no known start and is not offered. A route
// whose first stop is the zone you stand in (steps ready there) did steps first, so its first walk is not offered. Pure.

import type { MapSpot, ZoneGraph } from '../zoneTravel'
import { bestTrick, clockOf, hopSavingText, seamSpots, type SuccorHop, type SuccorTricks, type ZoneWalk } from '../routeTime'
import { succorHopWord, succorStepText } from '../succor'
import { RUN_UPS } from '../zoneSize'
import type { Route } from './route'

/** The trick the route takes: on stop `stop` (its index), before leaving `zone` on the way there. */
export interface RouteTrick {
  stop: number
  zone: string
  hop: SuccorHop
  /** map units saved, the hop's cost paid */
  saves: number
}

const dist = (a: MapSpot, b: MapSpot): number => Math.hypot(a.x - b.x, a.y - b.y)

function nearest(a: readonly MapSpot[], b: readonly MapSpot[]): number | null {
  let best: number | null = null
  for (const p of a) for (const q of b) best = Math.min(best ?? Infinity, dist(p, q))
  return best
}

/** Where you stand: your last /loc, in the zone the route starts in. */
export interface RouteHere {
  zone: string
  at: MapSpot
}

/** Where walk `s` (a stop's first walk) starts: your last /loc when it is the route's first walk, out of the zone you
 *  stand in, with no step done there first (a step moves you to wherever it is); [] otherwise. */
function startEntry(route: Route, s: number, here: RouteHere | null): MapSpot[] {
  const st = route.stops[s]
  return here !== null && s === 0 && st.via?.[0] === here.zone ? [here.at] : []
}

/** The one trick the route takes, or null (none saves enough, no point, or "Succor tricks" off). */
export function routeTrick(route: Route, graph: ZoneGraph, tricks: SuccorTricks, here: RouteHere | null): RouteTrick | null {
  const walks: (ZoneWalk & { stop: number })[] = []
  route.stops.forEach((st, s) => {
    const via = st.via
    if (via === null) return
    for (let j = 0; j < via.length - 1; j++) {
      if (st.legs?.[j] != null) continue // a port leg walks nothing
      const zone = via[j]
      const entry = j > 0 ? (st.legs?.[j - 1] == null ? seamSpots(graph, zone, via[j - 1]) : []) : startEntry(route, s, here)
      const exit = seamSpots(graph, zone, via[j + 1])
      const units = nearest(entry, exit)
      if (units !== null) walks.push({ zone, units, exit, stop: s })
    }
  })
  const best = bestTrick(walks, tricks)
  if (best?.leg.hop === undefined) return null
  return { stop: walks[best.at].stop, zone: best.leg.zone, hop: best.leg.hop, saves: best.saves }
}

/** The stop's line: "Pick Difficulty in The Burning Wood, saves ~3:46", its hover the step in plain words. */
export function trickLine(t: RouteTrick, name: (zone: string) => string): { text: string; why: string } {
  return {
    text: `${succorHopWord(t.hop.spell)} in ${name(t.zone)}, saves ~${clockOf(t.saves, RUN_UPS)}`,
    why: `${succorStepText(t.hop.point, t.hop.spell)}. ${hopSavingText(t.hop, RUN_UPS)} (run speed, straight lines on the zone map). One succor trick a route at most; turn "Succor tricks" off to leave them out.`
  }
}
