// shared/zoneSize.ts — how big a zone is and how long it takes to cross it, for the Maps tab. Pure
// (tests/zoneSize.test.mts).
//
// Owner, 2026-12-06, after timing South Karana end to end on his fastest purchasable mount (about 63
// units a second, 3 1/2 minutes): "wow do we know how big each zone is?", then AC1: "Sure (mount
// speed, walk speed, run speed)", then, rather than classifying his /loc pairs: "just show (walking,
// running, SoW, SoC, Mount level 1, 2, 3, 4, bard speed, and SHD/PAL mount) or something I dunno, or
// maybe just WALK / RUN / SoW / Mount level 1 / Mount level 4", and "no button though".
//
// The size is the zone map's drawn extent (MapData.bounds, the game's own maps\*.txt, legend layer
// excluded); the zone line can sit a little past the last drawn line, so a crossing is "about". The
// times are for FIXED SPEED TIERS (SPEED_TIERS below, each with its source; MEASURED.md "Movement
// speed tiers"), plus the player's own fastest measured /loc pair (move_speeds.rs) as a last line.
// A tier no data answers shows "-" with its reason, never a guess.

import type { MapBounds } from './maps'
import type { MoveSpeeds, SpeedSample } from './characterTypes'

/** The engine's two measured bands (move_speeds.rs). */
export type MeasuredBand = 'run' | 'mount'

/** The kept speeds of one character: the engine's fastest /loc pair per band. */
export type KeptSpeeds = Partial<Record<MeasuredBand, SpeedSample>>

/**
 * One fixed speed tier: `ups` units a second, or null when no data answers it (then `why` says so).
 * `basis` is the hover: where the number comes from.
 */
export interface SpeedTier {
  key: string
  label: string
  ups: number | null
  basis: string
  /** shown in the collapsed "more" row */
  more?: true
}

/**
 * THE RUN ANCHOR. The game files state movement as a percentage over the base run, never the run itself, so it is
 * measured: the owner's steady /loc pairs on foot read 38.1, 39.9 and 43.3 units a second (Aug 25) and his best mount
 * pair 64.2 (Dec 6, South Karana), and 64.2 / 1.55 = 41.4 is the run the +55% tier implies. MEASURED.md.
 */
export const RUN_UPS = 41.4

/** A tier `pct` per cent over the run anchor. */
const over = (pct: number): number => RUN_UPS * (1 + pct / 100)

/**
 * The tiers, from the client's spells_us.txt movement effect (SPA 3, base, calc and cap read 2026-12-06) at caster
 * level 50, and the owner's measured mount. A calc of 101 is base + level / 2 and 102 is base + level, each up to the
 * cap. MEASURED.md "Movement speed tiers".
 */
export const SPEED_TIERS: readonly SpeedTier[] = [
  { key: 'walk', label: 'Walk', ups: null, basis: 'No game file states the walking speed and the log cannot tell a walk from a stop-start run, so it is not shown.' },
  { key: 'run', label: 'Run', ups: RUN_UPS, basis: `About ${RUN_UPS.toFixed(1)} units a second: measured on foot from /loc lines (38 to 43 a second).` },
  { key: 'sow', label: 'SoW', ups: over(55), basis: 'Spirit of Wolf: +55% movement (spell file: 30% + level / 2, capped at 55%, so full from level 50).' },
  { key: 'mount1', label: 'Mount L1', ups: null, basis: "Not known yet: no game file states a mount's speed (a mount spell only summons the horse). Time one with /loc and it can be added." },
  { key: 'mount4', label: 'Mount L4', ups: 64.2, basis: 'About 64 units a second: the fastest purchasable mount, timed with /loc across South Karana (Dec 6, 2026).' },
  { key: 'selo', label: "Selo's", ups: over(65), basis: "Selo's Accelerando: +65% movement (spell file: 15% + level, capped at 65%, so full from level 50).", more: true },
  { key: 'soc', label: 'SoC', ups: over(115), basis: 'Spirit of Cheetah: +115% movement (spell file: 75% + level, capped at 115%). Short duration.', more: true }
]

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

/** The card's two rows: the five tiers the owner named, and the "more" fold. */
export const SHORT_TIERS: readonly SpeedTier[] = SPEED_TIERS.filter((t) => t.more === undefined)
export const MORE_TIERS: readonly SpeedTier[] = SPEED_TIERS.filter((t) => t.more === true)

/** The kept speeds with the engine's newest bands folded in: the faster pair wins per band. */
export function mergeSpeeds(kept: KeptSpeeds, served: MoveSpeeds | undefined): KeptSpeeds {
  let out = kept
  for (const mode of ['run', 'mount'] as const) {
    const s = served?.[mode]
    if (s !== undefined && !(kept[mode] !== undefined && kept[mode].ups >= s.ups)) out = { ...out, [mode]: s }
  }
  return out
}

/** The player's fastest measured speed (either band), or null: the card's "You, measured" line. */
export function fastestMeasured(speeds: KeptSpeeds): SpeedSample | null {
  const all = [speeds.run, speeds.mount].filter((x): x is SpeedSample => x !== undefined)
  return all.length === 0 ? null : all.reduce((a, b) => (b.ups > a.ups ? b : a))
}

/** The kept speeds as stored (JSON), dropping anything malformed. */
export function readKeptSpeeds(raw: string | null): KeptSpeeds {
  if (raw === null) return {}
  try {
    const o = JSON.parse(raw) as Record<string, unknown>
    const out: KeptSpeeds = {}
    for (const mode of ['run', 'mount'] as const) {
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
