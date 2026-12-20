// shared/zoneSize.ts — how big a zone is and how long it takes to cross it, for the Maps tab. Pure
// (tests/zoneSize.test.mts).
//
// Owner, 2026-12-06, after timing South Karana end to end on his fastest purchasable mount (about 63
// units a second, 3 1/2 minutes): "wow do we know how big each zone is?", then AC1: "Sure (mount
// speed, walk speed, run speed)", then, rather than classifying his /loc pairs: "just show (walking,
// running, SoW, SoC, Mount level 1, 2, 3, 4, bard speed, and SHD/PAL mount) or something I dunno, or
// maybe just WALK / RUN / SoW / Mount level 1 / Mount level 4", and "no button though".
//
// Then he read each buff's Velocity in game (zoneSize RUN_UPS below): those readings are the tiers.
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
  /** a store text's "roughly", not a reading: the card prefixes its time with "~" */
  approx?: true
}

/**
 * THE SPEEDS ARE THE GAME'S OWN "VELOCITY" (owner, 2026-12-06, read off the Stats window with each buff on: "run 39 /
 * SoW (Jboots) 36% 41 / SoW (Shaman/dru) 55% 46 / SoW (Level 1) 56% 46 / Spirit of Bih'Li 55% (level 5 is 59%) 47
 * velocity / SoC (Cheetah) 115% velocity 64 / Mounts get from the mount page there are 4 levels"). Velocity is units a
 * second: run 39 sits in his on-foot /loc pairs (38 to 45) and SoC's 64 is his fastest timed pair (64.2, a chain bridle
 * across South Karana). It does NOT grow linearly with the buff's percentage (+115% gives 64, not 39 x 2.15 = 84), so
 * a tier is never derived from a percentage: only a Velocity read in game, or "-". MEASURED.md "Movement speed tiers".
 */
export const RUN_UPS = 39

const READ = 'Velocity read in game (Stats window), Dec 6, 2026.'

/**
 * The tiers. Mounts: the eqlwiki Mounts page (2026-12-06) names four speeds by material (horses: rope, leather, silken,
 * chain; Drogmor drums: small, plain, large, giant) and gives a Velocity only for the fastest (64); the three slower
 * ones read "Velocity: Unknown" on their item pages, so they show "-" until one is read in game.
 */
export const SPEED_TIERS: readonly SpeedTier[] = [
  { key: 'walk', label: 'Walk', ups: null, basis: 'Not known yet: no Velocity has been read while walking. Read the Stats window while walking and it can be added.' },
  { key: 'run', label: 'Run', ups: RUN_UPS, basis: `Velocity 39 on foot, no buffs. ${READ}` },
  { key: 'jboots', label: 'JBoots', ups: 41, basis: `Journeyman Boots (+36% movement): Velocity 41. ${READ}`, more: true },
  { key: 'sow', label: 'SoW', ups: 46, basis: `Spirit of Wolf (+55%, 56% at rank 1): Velocity 46. ${READ}` },
  { key: 'bihli', label: "Bih'Li", ups: 47, basis: `Spirit of Bih'Li (+55%, 59% at rank 5): Velocity 47. ${READ}`, more: true },
  { key: 'mount1', label: 'Mount L1', ups: null, basis: 'Very slow mount (rope bridle or small drum): the wiki gives no Velocity for it yet. Read the Stats window while riding one and it can be added.' },
  { key: 'mount2', label: 'Mount L2', ups: null, basis: 'Slow mount (leather bridle or plain drum): the wiki gives no Velocity for it yet.', more: true },
  // owner 2026-12-07 (AN1): the Bristly Boar (a Moderate mount) says its default run speed is "roughly equivalent to
  // Spirit of the Wolf" (its Marketplace text, the wiki cache's Bristly Boar Reins page), so Moderate is about SoW's 46.
  { key: 'mount3', label: 'Mount L3', ups: 46, approx: true, basis: "About Spirit of Wolf (Velocity ~46), from the Bristly Boar's store text: its default run speed is 'roughly equivalent to Spirit of the Wolf' (a Moderate mount: silken bridle, large drum or the Bristly Boar). Not read in game.", more: true },
  { key: 'mount4', label: 'Mount L4', ups: 64, basis: 'Fast mount (chain bridle or giant drum): Velocity 64 (eqlwiki Mounts page), and 64.2 a second timed with /loc across South Karana, Dec 6, 2026.' },
  { key: 'soc', label: 'SoC', ups: 64, basis: `Spirit of Cheetah (+115%, short duration): Velocity 64. ${READ}` },
  { key: 'selo', label: "Selo's", ups: null, basis: "Selo's: no Velocity has been read with it yet. Read the Stats window with it on and it can be added.", more: true }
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

/** The card's two rows: the tiers the owner named first, and the "more" fold. */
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
