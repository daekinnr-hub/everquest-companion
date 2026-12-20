// routeTime.ts — HOW LONG A PORT ROUTE TAKES ON FOOT, estimated off the zone maps.
//
// Owner, 2026-12-16, on Chardok's Closest port row, which listed only "Port to The Dreadlands → walk to The Burning
// Wood → walk to Chardok": "why didn't this say Skyfire Mountains > The Burning Woods > Chardok also?", then "much
// faster [via Skyfire], The Dreadlands is a HUGE zone and the port is at the OPPOSITE side of the zone". Counting
// zones calls the two routes equal (two walks each); the maps say otherwise. So each route gets a distance:
//
//   in the landing zone, from where the port lands (the spell's own coordinates, `main/zonePorts.landingSpot`) to the
//   zone line toward the next zone (its label on the map, `ZoneExit.at`); in each zone after, from the zone line you
//   came in by to the one you leave by; nothing in the zone you are going to (you have arrived).
//
// Straight lines between map points, the nearest pair where a seam is labelled twice: walls, hills and water only make
// the trip longer, so this is a floor and the card says "~". A leg with a zone line the map does not place has no
// estimate, and the route ranks by its zone count (the caller's fallback). A port with no stated landing starts from
// the middle of its zone's zone lines, and the estimate says the landing spot is unknown. Where casts land in
// different spots (the druid ring and the wizard spires) the nearest is taken. Measured on the owner's maps
// (2026-12-16), into Chardok: via The Dreadlands 20,618 units (8,491 from the druid ring to the Burning Wood line, then
// 12,127 across The Burning Wood), 8:49 at run 39/s; via Skyfire 8,727 units (2,570 + 6,157), 3:44.
//
// SUCCOR TRICKS (fork issue #42, 2026-12-18: "port to Skyfire, go to Burning Woods, Pick Difficulty which puts you by
// the DL zoneline"; owner: "When you change diffiuclty, you end up at the succor point", "or the user can cast lesser
// succur"): Pick Difficulty, and a succor or evacuate spell the character has (shared/succorSpells.ts), put you at the
// zone's succor point (shared/succor.ts). Given the points, a leg may start there instead, when that is shorter by more
// than the hop costs: a spell its cast time, a pick PICK_COST_UNITS. ONE trick a route, the one that saves the most, and
// only when it saves the player's cutoff (`SuccorTricks.minSaveSeconds`, 30 s by default, 5 to 600; owner: "don't make it
// annoying ... it may get too confusing", "Can they define their own cutoff?"). Pure.

import type { Landing, MapSpot, ZoneGraph } from './zoneTravel'
import type { ZoneShort } from './maps'
import { succorSpot, type SuccorPoint } from './succor'
import type { SuccorSpell } from './succorSpells'
import { RUN_UPS } from './zoneSize'

export interface RouteLeg {
  zone: ZoneShort
  /** straight-line map units walked in this zone; with `hop`, from the succor point, plus the hop's cost */
  units: number
  /** a succor trick first: this leg starts at the zone's succor point */
  hop?: SuccorHop
}

/** How a leg reaches the zone's succor point: a spell the character casts, or Pick Difficulty (no spell). */
export interface SuccorHop {
  point: SuccorPoint
  spell?: SuccorSpell
  /** map units the walk across the zone would have been without the trick */
  walk: number
  /** map units run from the succor point to the zone line after it */
  run: number
}

/**
 * What a Pick Difficulty (`/pickzone`) costs, in map units: the pick and its load screen, counted as 20 s (the load
 * alone, LOADING to the tiered zone line, is 10 to 19 s, median 12, over 56 in the owner's live log, 2026-12-18), at
 * run speed (39 units a second, the Stats window's reading; shared/zoneSize.ts). The hop is taken only when it saves
 * more than this. A pick waits about five minutes after the last one (MEASURED.md, "A pick or a step into the
 * instance": none under 296 s apart), so a route takes at most one: the one that saves the most.
 */
export const PICK_SECONDS = 20
export const PICK_COST_UNITS = PICK_SECONDS * RUN_UPS

/** A zone's succor point, or undefined: where Pick Difficulty would put you (shared/succor.succorPointOf). */
export type SuccorAt = (zone: ZoneShort) => SuccorPoint | undefined

/** What the route may use to reach a zone's succor point ("Include succor tricks"). */
export interface SuccorTricks {
  at: SuccorAt
  /** Pick Difficulty (at most one a route) */
  pick: boolean
  /** the spells the character has, quickest cast first (succorSpells.succorSpellsFor) */
  spells: readonly SuccorSpell[]
  /** the player's cutoff: a trick must save at least this many seconds at run speed; absent = TRICK_MIN_SAVE_SECONDS */
  minSaveSeconds?: number
}

/** A spell hop's cost, in map units: its cast time at run speed. */
export const castUnits = (s: SuccorSpell): number => (s.castMs / 1000) * RUN_UPS

export interface RouteEstimate {
  /** the legs summed */
  units: number
  legs: RouteLeg[]
  /** no port landing here states its coordinates: the first leg starts from the middle of the zone's zone lines */
  landingGuessed: boolean
}

/** Where the map labels the seam from `from` into `to`, in `from`'s map coordinates; [] when it labels none. */
export function seamSpots(graph: ZoneGraph, from: ZoneShort, to: ZoneShort): MapSpot[] {
  return (graph.get(from) ?? []).filter((e) => e.zone === to).flatMap((e) => e.at ?? [])
}

const dist = (a: MapSpot, b: MapSpot): number => Math.hypot(a.x - b.x, a.y - b.y)

/** The shortest straight line between any of `a` and any of `b`; null when either is empty. */
function nearest(a: readonly MapSpot[], b: readonly MapSpot[]): number | null {
  let best: number | null = null
  for (const p of a) for (const q of b) best = Math.min(best ?? Infinity, dist(p, q))
  return best
}

/** The middle of a zone's labelled zone lines: the stand-in for a landing spot nobody states. */
function middleOf(graph: ZoneGraph, zone: ZoneShort): MapSpot[] {
  const spots = (graph.get(zone) ?? []).flatMap((e) => e.at ?? [])
  if (spots.length === 0) return []
  return [{ x: spots.reduce((s, p) => s + p.x, 0) / spots.length, y: spots.reduce((s, p) => s + p.y, 0) / spots.length }]
}

/** The estimate for one landing's route, or null when a zone line on the way is not on its map. With `tricks`, ONE
 *  leg (the one that saves the most) starts at its zone's succor point, by the quickest spell or Pick Difficulty. */
export function landingEstimate(landing: Landing, graph: ZoneGraph, tricks?: SuccorTricks): RouteEstimate | null {
  const zones = [landing.zone, ...landing.path.map((s) => s.zone)]
  const stated = [...landing.wizard, ...landing.druid, ...landing.items].flatMap((p) => (p.at === undefined ? [] : [p.at]))
  const landingGuessed = stated.length === 0
  let entry: MapSpot[] = landingGuessed ? middleOf(graph, landing.zone) : stated
  const legs: RouteLeg[] = []
  for (let i = 0; i < zones.length - 1; i++) {
    const zone = zones[i]
    if (i > 0) entry = seamSpots(graph, zone, zones[i - 1])
    const units = nearest(entry, seamSpots(graph, zone, zones[i + 1]))
    if (units === null) return null
    legs.push({ zone, units })
  }
  const best = tricks === undefined ? null : bestTrick(legs.map((l, i) => ({ ...l, exit: seamSpots(graph, l.zone, zones[i + 1]) })), tricks)
  if (best !== null) legs[best.at] = best.leg
  return { units: legs.reduce((s, l) => s + l.units, 0), legs, landingGuessed }
}

/** A walk across one zone, toward the zone line at `exit`. */
export interface ZoneWalk {
  zone: ZoneShort
  units: number
  exit: readonly MapSpot[]
}

/** The walk that a succor trick shortens the most, as its leg (`at` = its index); null when none saves
 *  the cutoff (`minSaveSeconds` at run speed). One a route: a pick waits five minutes, and a chain of tricks is hard to read (owner). */
export function bestTrick(walks: readonly ZoneWalk[], tricks: SuccorTricks): { at: number; leg: RouteLeg; saves: number } | null {
  let best: { at: number; leg: RouteLeg; saves: number } | null = null
  const floor = clampMinSave(tricks.minSaveSeconds ?? TRICK_MIN_SAVE_SECONDS) * RUN_UPS
  walks.forEach((w, at) => {
    const leg = hopLeg(w, tricks)
    if (leg !== null && w.units - leg.units >= floor && (best === null || w.units - leg.units > best.saves)) best = { at, leg, saves: w.units - leg.units }
  })
  return best
}

/** The walk from the zone's succor point by the cheaper hop the tricks allow (the quickest spell, or Pick Difficulty),
 *  when that is shorter than walking; null otherwise. */
function hopLeg(w: ZoneWalk, tricks: SuccorTricks): RouteLeg | null {
  const point = tricks.at(w.zone)
  if (point === undefined) return null
  const from = nearest([succorSpot(point)], w.exit)
  if (from === null) return null
  const spell = tricks.spells[0]
  const viaSpell = spell === undefined ? Infinity : castUnits(spell)
  const viaPick = tricks.pick ? PICK_COST_UNITS : Infinity
  const cost = Math.min(viaSpell, viaPick)
  if (!Number.isFinite(cost) || from + cost >= w.units) return null
  const by = spell !== undefined && viaSpell <= viaPick ? { spell } : {}
  return { zone: w.zone, units: from + cost, hop: { point, ...by, walk: w.units, run: from } }
}

/** The seconds a hop itself takes: the spell's cast, or the difficulty change and its load. */
export const hopSeconds = (hop: Pick<SuccorHop, 'spell'>): number => (hop.spell === undefined ? PICK_SECONDS : hop.spell.castMs / 1000)

/** How a trick's saving is worked out, in plain words, at `ups` units a second: "Saves about 3:46: 4:20 of running cut
 *  to 0:14 after a 20 s difficulty change" ("... after a 10.5 s Lesser Succor cast" for a spell). */
export function hopSavingText(hop: SuccorHop, ups: number): string {
  const secs = hopSeconds(hop)
  const saved = Math.max(0, hop.walk / ups - hop.run / ups - secs)
  const how = hop.spell === undefined ? 'difficulty change' : `${hop.spell.name} cast`
  return `Saves about ${clockOf(saved * ups, ups)}: ${clockOf(hop.walk, ups)} of running cut to ${clockOf(hop.run, ups)} after a ${String(secs)} s ${how}`
}

/** The least a trick must save, in map units: 30 s at run speed. Less is not worth a step in the route (owner,
 *  2026-12-18: "just maybe don't make it annoying"). */
export const TRICK_MIN_SAVE_SECONDS = 30
export const TRICK_MIN_SAVE_UNITS = TRICK_MIN_SAVE_SECONDS * RUN_UPS
/** The cutoff's range, in seconds (the setting beside "Succor tricks"). */
export const TRICK_MIN_SAVE_RANGE = { min: 5, max: 600 } as const

/** A cutoff the player typed, kept to the range and whole seconds; not a number reads as the default. */
export function clampMinSave(s: number): number {
  if (!Number.isFinite(s)) return TRICK_MIN_SAVE_SECONDS
  return Math.min(TRICK_MIN_SAVE_RANGE.max, Math.max(TRICK_MIN_SAVE_RANGE.min, Math.round(s)))
}

/** "3:45" for `units` at `ups` units a second. */
export function clockOf(units: number, ups: number): string {
  const s = Math.round(units / ups)
  return `${String(Math.floor(s / 60))}:${String(s % 60).padStart(2, '0')}`
}
