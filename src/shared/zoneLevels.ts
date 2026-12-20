// zoneLevels.ts — WHAT LEVEL IS THIS ZONE FOR, from the bestiary the app already carries.
//
// Owner ask (kaltinril 2026-09-11): *"also to show the level range of the map area?"*.
//
// No new data: `mobs.json` states a level on 7,897 of its 7,918 rows and names the zones each mob
// stands in, and `features/mobs/mobZone.mobsInZone` already does the zone join for the pins on the
// very map this answers for. This module is only the arithmetic on top.
//
// ── WHY A TYPICAL BAND AND NOT MIN-TO-MAX ────────────────────────────────────────────────────
//
// Min and max are the wrong two numbers and Befallen is the proof. Measured on the committed
// catalog: 37 mobs, min 4, MAX 61 — one wandering high-level named drags a low-forties dungeon's
// stated range across the whole game, and "Befallen: 4-61" tells a level 20 nothing at all. The
// tenth and ninetieth percentiles say 6-26, which is what the zone is actually for.
//
// BOTH PAIRS ARE KEPT, because they answer different questions and neither is noise: the band is
// "should I be here", the outright range is "what is the worst thing that can walk into me". The
// surface leads with the band and keeps the extremes available.
//
// ── WHAT IT DOES NOT CLAIM ───────────────────────────────────────────────────────────────────
//
// THIS IS THE BESTIARY'S OPINION, not the server's. The catalog is what wiki editors have written
// down, so a zone with four documented mobs gets a band computed from four mobs — `n` rides on the
// answer for exactly that reason, and a surface that draws this without drawing `n` is overstating
// it. A zone with NO levelled rows answers null, never a zero (law 1: silence is not a number).
//
// ── WHICH MOBS COUNT ─────────────────────────────────────────────────────────────────────────
//
// Under the Maps tab's "Current era only" switch (on by default) a mob the one era predicate puts
// out of era (`shared/mobEra.mobOutOfEra`: the data build's flag, outranked by the player's own
// log) counts for nothing: not in a zone's band, not in its caption, not in its mob list, and not
// as a source of a wished drop. `mobCountsInEra` is that gate, so every Maps surface asks it.
//
// TOWNSFOLK COUNT FOR NOTHING IN A BAND (owner, 2026-12-09: "some mobs are NPC's that you can't kill
// like vendors... so new seb is way way off"): New Sebilis Expedition read 13-70 off its level 50
// merchants and level 70 guildmasters. `mobIsTownsfolk` reads the catalog's `class`: merchants,
// bankers, shopkeepers, guildmasters and trainers (`GM <class>`), `NPC` / `Quest NPC` and beggars.
// A combat class stays, guards included. Then the OUTLIERS go (`levelFences`, 2 x IQR past a quartile): a level 1 fish
// or five level 60 nameds among level 30-40s leave the band and stay only as the worst-case extremes. They leave the band, its extremes and `n` only
// (`mobCountsInBand`); the map's pins and mob list still show them, so a vendor stays findable.

import { mobHidden, type EraAsk } from './eraView'
import type { MobEntry } from './mobTypes'

/** What a zone's documented inhabitants say about it. */
export interface ZoneLevelBand {
  /** how many catalog rows carried a level — the weight of every other number here */
  n: number
  /** the tenth and ninetieth percentiles of the levels inside the fences: what the zone is FOR */
  typical: readonly [number, number]
  /** the outright extremes, including the one wandering named: "the worst that can walk into you", never the zone's range */
  min: number
  max: number
  /** how many of the `n` levels fell outside the fences (`levelFences`) and left the band */
  outliers: number
}

/** The mob counts on a Maps surface under its Era choice (`eraView.mobHidden`). */
export function mobCountsInEra(mob: Pick<MobEntry, 'outOfEra' | 'name' | 'page' | 'eraTag' | 'zones'>, eraOnly: EraAsk): boolean {
  return !mobHidden(mob, eraOnly)
}

/** The catalog's non-combat classes, markup and a trailing `[link]` off (`Parcels Merchant`, `Necromancer GM`, `NPC Non-quest`). */
const TOWNSFOLK = /merchant|banker|shopkeep|guildmaster|trainer|\bgm\b|^(quest )?npc\b|^beggar$/

/** A vendor, banker, guildmaster or other townsperson by the catalog's `class`: no hunting level. */
export function mobIsTownsfolk(mob: Pick<MobEntry, 'class'>): boolean {
  const cls = (mob.class ?? '').replace(/\[(?:https?:)?\/\/[^\]]*\]|\[https?:[^\]]*\]/g, '').replace(/[[\]]/g, '').trim().toLowerCase()
  return cls !== '' && TOWNSFOLK.test(cls)
}

/** The mob counts toward a zone's level band: `mobCountsInEra`, and not a townsperson. */
export function mobCountsInBand(mob: Pick<MobEntry, 'outOfEra' | 'name' | 'page' | 'eraTag' | 'class' | 'zones'>, eraOnly: EraAsk): boolean {
  return mobCountsInEra(mob, eraOnly) && !mobIsTownsfolk(mob)
}

/** The p-th percentile of an ascending list, nearest-rank — no interpolation to invent a level. */
function percentile(ascending: readonly number[], p: number): number {
  const rank = Math.min(ascending.length - 1, Math.max(0, Math.round(p * (ascending.length - 1))))
  return ascending[rank]
}

/** Fewer levels than this are too few for quartiles: the band is the percentiles alone. */
export const FENCE_MIN_LEVELS = 4
/** The least spread the fences assume, so a zone whose mobs are nearly all one level keeps its few neighbours. */
export const FENCE_MIN_SPREAD = 3
/** How many spreads past a quartile a level may stand and still count (Tukey's inner fence is 1.5, the outer 3). */
export const FENCE_REACH = 2

/**
 * Tukey-style fences over an ascending list: Q1 - 2 x IQR to Q3 + 2 x IQR, the IQR floored at
 * `FENCE_MIN_SPREAD`. Owner, 2026-12-09: "can we exclude outliers also? 'A fish' level 1 is useless, and
 * 5 level 60's in a zone with 95% 30-40's". The percentiles alone keep the low one in a zone of fewer
 * than six mobs (nearest rank 0), and a cluster of high nameds past a tenth of the zone. WHY 2, measured
 * on the committed bestiary 2026-12-09: Tukey's 1.5 clipped Old Sebilis's real low-40s (46-55 became
 * 47-55, so it stopped reading "even" at 45), and his outer 3 kept Kedge Keep's level 1 fish (1-51);
 * 2 drops the fish (34-51) and keeps Old Sebilis at 46-55; it drops 179 of 4,937 levels, in 52 zones.
 * The spread floor (0 to 4) moves under 10 of them.
 */
export function levelFences(ascending: readonly number[]): readonly [number, number] | null {
  if (ascending.length < FENCE_MIN_LEVELS) return null
  const q1 = percentile(ascending, 0.25)
  const q3 = percentile(ascending, 0.75)
  const reach = FENCE_REACH * Math.max(q3 - q1, FENCE_MIN_SPREAD)
  return [q1 - reach, q3 + reach]
}

/**
 * The band, or null when nothing in the catalog states a level for this zone.
 *
 * `levels` is every stated level of every distinct mob the catalog places in the zone (the callers
 * count a name at one level once): a zone with thirty level-25 mobs and one level-60 named IS a
 * level-25 zone and the percentiles can only know that if the thirty are all present. Levels outside
 * `levelFences` leave `typical` but stay in `min`/`max` and `n`.
 */
export function zoneLevelBand(levels: readonly number[]): ZoneLevelBand | null {
  const clean = levels.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b)
  if (clean.length === 0) return null
  const fences = levelFences(clean)
  const kept = fences === null ? clean : clean.filter((n) => n >= fences[0] && n <= fences[1])
  return {
    n: clean.length,
    typical: [percentile(kept, 0.1), percentile(kept, 0.9)],
    min: clean[0],
    max: clean[clean.length - 1],
    outliers: clean.length - kept.length
  }
}

/**
 * IS THIS ZONE WORTH YOUR TIME AT THIS LEVEL — the shared judgement behind both the map caption
 * and the mote advice (owner ask: motes *"should be equal or higher level but not crazy higher"*).
 *
 *   'green'  the zone's band sits below you: safe, and the experience with it
 *   'even'   you are inside the band, or within a level of it - where you want to be
 *   'hard'   the band starts above you but within reach (the owner's "not crazy higher")
 *   'deadly' the band starts far enough above you that this is somebody else's zone
 *
 * THE THRESHOLDS ARE THE GAME'S CON COLOURS, not invented: even-and-up is where experience is
 * worth taking, and the app's own measured con-rate work uses the same shape. They are stated as
 * ONE table here so the map caption and the mote recommender can never disagree about what
 * "a bit higher" means.
 */
export type ZoneFit = 'green' | 'even' | 'hard' | 'deadly'

/** How far above your level the band may start before it stops being worth walking into. */
export const REACH = 4

export function zoneFit(band: ZoneLevelBand, level: number): ZoneFit {
  const [low, high] = band.typical
  if (high < level) return 'green'
  if (low <= level + 1) return 'even'
  return low <= level + REACH ? 'hard' : 'deadly'
}
