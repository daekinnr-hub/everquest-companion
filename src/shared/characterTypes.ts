// characterTypes.ts — the `character` module's transport: who you are, where you are, and what
// level the log last said you were.
//
// Split out of types.ts for the same reason progressionTypes.ts and alertTypes.ts were: that file
// sits right at the MEASURED 400-code-line factoring ceiling, and JOS-192's level field pushed it
// over. The names are still exported from `shared/types`, which re-exports this file explicitly,
// so no importer moved and no import path changed.
//
// THE LEVEL FIELD IS THE WHOLE REASON THIS FILE EXISTS, and its rules live one door down in
// ./currentLevel — the precedence between the two statements the game makes, and the wording every
// surface prints. Here is only the shape that carries it.

import type { CharacterRef } from './types'
import type { LevelStatement } from './currentLevel'

/** character module: current character, zone, and the level the log last STATED. */
export interface CharacterSnap {
  character: CharacterRef | null
  zone?: string
  /**
   * THE ONE ANSWER TO "what level am I" (JOS-192) — the latest of the two statements the game ever
   * makes (a level-up line, or your own `/who` row), with which one it was and when. Absent until
   * one of them has been seen; the surfaces omit the number rather than guess it.
   *
   * NOT a duplicate of `LevelingSnap.levels` / `ProgressionSnap.levelValue`: those are the DING
   * SERIES and stay dings-only (they anchor the chart, the per-level history and the next-level
   * projection). See shared/currentLevel.ts for the precedence rules and the wording.
   */
  level?: LevelStatement
  /**
   * The current zone's last two `Your Location is` lines (EQ Legends writes `/loc` to the log),
   * oldest first; absent until one is seen, emptied by any zone line (engine `character.rs`). The
   * Maps tab's player marker and heading arrow.
   */
  locs?: LoggedLoc[]
  /**
   * Your fastest run and mount pair of `/loc` lines in one zone (engine `move_speeds.rs`): the Maps tab's
   * "about N min across". Absent until a pair fast enough to be a run.
   */
  moveSpeeds?: MoveSpeeds
  /**
   * The newest `/pet inventory check` in the log (engine `pet_gear.rs`): the pet's equipped items
   * as the game printed them, at the check's LOG time. Absent until a check is seen.
   */
  petGear?: PetGearRead
  /**
   * Your newest pet summon cast per pet spell line, newest first (engine `pet_summons.rs`): the spell
   * as the cast line printed it, rank tail kept ("Greater Conjuration: Air X"), at its LOG time. The
   * pet you run and its rank, which the log's level (the loadout's lowest class) cannot tell. Absent
   * until a summon is seen; carried across a log rotation (logArchive/carryOver.ts).
   */
  petSpells?: PetSpellCast[]
  /**
   * The LOG time of the first `Your pet's will is not sufficient to command its weapon.` since the
   * newest pet check or summon (engine `pet_gear.rs`): the game refused the pet a weapon proc above
   * its level. Absent when the game has said nothing since.
   */
  petProcRefusedAt?: number
  /**
   * The last `You feel yourself bind to the area.` in the log (engine `character.rs`): the zone the log
   * stood in at that line, raw like `zone`, and the line's LOG time. Absent until a bind is seen; carried
   * across a log rotation (logArchive/carryOver.ts). A death never moves it (EQ Legends returns you to
   * the zone's safe point).
   */
  bind?: BindPoint
}

/** Where the character is bound: `zone` absent when the bind came before the log's first zone line. */
export interface BindPoint {
  zone?: string
  ts: number
}

/** One `/pet inventory check`: rows in printed order, `name` verbatim with its ` +N`. */
export interface PetGearRead {
  ts: number
  items: { slot: string; name: string }[]
}

/** One pet summon cast: the spell as printed (rank tail kept) and its LOG time. */
export interface PetSpellCast {
  name: string
  ts: number
}

/** One logged `/loc`, in its own order (north/south, west/east, elevation), at its LOG time. */
export interface LoggedLoc {
  ns: number
  ew: number
  z: number
  ts: number
}

/** One measured speed: units a second, and the LOG time of the `/loc` that ended the pair. */
export interface SpeedSample {
  ups: number
  ts: number
}

/** The engine's speed bands (move_speeds.rs): run 20-50 units a second, mount 50 and up. Walking is marked by hand. */
export interface MoveSpeeds {
  run?: SpeedSample
  mount?: SpeedSample
}

/** Every field is optional in a delta — the module pushes only what actually moved. */
export type CharacterDelta = Partial<CharacterSnap>
