// shared/zoneSize.ts — how big a zone is and how long it takes to cross it, for the Maps tab. Pure
// (tests/zoneSize.test.mts).
//
// Owner, 2026-12-06, after timing South Karana end to end on his fastest purchasable mount (about 63
// units a second, 3 1/2 minutes): "wow do we know how big each zone is?", then AC1: "Sure (mount
// speed, walk speed, run speed)". The size is the zone map's drawn extent (MapData.bounds, the game's
// own maps\*.txt, legend layer excluded); the zone line can sit a little past the last drawn line,
// so a crossing is "about". The speeds are the player's own:
//   run, mount  the engine's fastest /loc pair in each band (move_speeds.rs), kept per character so
//               an older log's best is not lost when the live log rolls
//   walk        the log cannot tell walking from a stop-start run, so the player marks a pair walked
// A speed nobody measured shows "-", never a guess.

import type { MapBounds } from './maps'
import type { LoggedLoc, MoveSpeeds, SpeedSample } from './characterTypes'

export type MoveMode = 'walk' | 'run' | 'mount'
export const MOVE_MODES: readonly MoveMode[] = ['walk', 'run', 'mount']

/** The kept speeds of one character: the engine's bands plus a walk marked by hand. */
export type KeptSpeeds = Partial<Record<MoveMode, SpeedSample>>

export interface ZoneExtent {
  /** west to east, units */
  width: number
  /** north to south, units */
  length: number
  /** the longer of the two: the crossing the times are for */
  long: number
}

/** The zone's drawn extent, or null for a map with no lines. */
export function zoneExtent(b: MapBounds): ZoneExtent | null {
  const width = b.maxX - b.minX
  const length = b.maxY - b.minY
  if (!Number.isFinite(width) || !Number.isFinite(length) || width <= 0 || length <= 0) return null
  return { width, length, long: Math.max(width, length) }
}

/** "3:02" for a crossing of `units` at `ups` units a second; null with no speed. */
export function crossingTime(units: number, ups: number | undefined): string | null {
  if (ups === undefined || !(ups > 0)) return null
  const s = Math.round(units / ups)
  return `${String(Math.floor(s / 60))}:${String(s % 60).padStart(2, '0')}`
}

/** The kept speeds with the engine's newest bands folded in: the faster pair wins per band. */
export function mergeSpeeds(kept: KeptSpeeds, served: MoveSpeeds | undefined): KeptSpeeds {
  let out = kept
  for (const mode of ['run', 'mount'] as const) {
    const s = served?.[mode]
    if (s !== undefined && !(kept[mode] !== undefined && kept[mode].ups >= s.ups)) out = { ...out, [mode]: s }
  }
  return out
}

/** Pairs closer than this or further apart say too little (the engine's window, move_speeds.rs). */
const PAIR_MIN_MS = 2_000
const PAIR_MAX_MS = 120_000

/** The speed of the zone's last two logged /loc lines, or null when they are no usable pair. */
export function lastPairSpeed(locs: readonly LoggedLoc[] | undefined): SpeedSample | null {
  if (locs === undefined || locs.length < 2) return null
  const [a, b] = locs.slice(-2)
  const dt = b.ts - a.ts
  if (dt < PAIR_MIN_MS || dt > PAIR_MAX_MS) return null
  const ups = (Math.hypot(b.ns - a.ns, b.ew - a.ew) * 1000) / dt
  return ups > 0 ? { ups, ts: b.ts } : null
}

/** The kept speeds as stored (JSON), dropping anything malformed. */
export function readKeptSpeeds(raw: string | null): KeptSpeeds {
  if (raw === null) return {}
  try {
    const o = JSON.parse(raw) as Record<string, unknown>
    const out: KeptSpeeds = {}
    for (const mode of MOVE_MODES) {
      const v = o[mode] as Partial<SpeedSample> | undefined
      if (v !== undefined && typeof v.ups === 'number' && v.ups > 0 && typeof v.ts === 'number') out[mode] = { ups: v.ups, ts: v.ts }
    }
    return out
  } catch {
    return {}
  }
}

/** localStorage key of one character's kept speeds. */
export function keptSpeedsKey(character: string): string {
  return `eq.maps.moveSpeeds.${character}`
}

/** How to measure a speed nobody has measured yet (the "-"'s hover). */
export const MEASURE_HOW: Record<MoveMode, string> = {
  walk: 'Not measured: walk without stopping, type /loc, keep walking about 10 seconds, /loc again, then press "That was walking".',
  run: 'Not measured: run without stopping, type /loc, keep running about 10 seconds, then /loc again.',
  mount: 'Not measured: ride without stopping, type /loc, keep riding about 10 seconds, then /loc again.'
}
