// shared/outputs/logCommands.ts — the game commands the app reads from the LOG, for the title bar's Exports menu. Pure
// (tests/logCommands.test.mts).
//
// Owner, 2026-12-07, on the menu's four `/outputfile` rows: "what about /alt list and /pet inventory check and any others
// we use?" These commands write no file: the game prints their answer into the log, and a tab reads it there. Each one
// here is a command the player must TYPE for the app to learn something (ordinary play the log sees anyway, /con or
// /loc, is left out), with the one clause of what it feeds and, where the app keeps one, when it last saw the answer.
//
// THE TIMES. Each comes from the place its reader already keeps it, and a command whose answer the app does not date
// shows no age (never a guess):
//   * /alt list            the leveling module's latest run (`LevelingSnap.aaList.ts`, the run's first line).
//   * /pet inventory check the kept check for this character (pets/usePets.ts `useKeptPetGear`, `PetGearRead.ts`).
//   * /who                 your own row: the stated level when the row is its source, or a loadout interval a row
//                          opened (`newestSelfWhoAt`). A ding after the row hides its time from the level; the newest
//                          row the app can date is shown, and none when it can date none.
//   * /friends             the last listing (shared/whoFriends.ts `WHO_LAST_KEY`) when it was a /friends one. A /who
//                          printed since replaces it, so its time is then unknown.
//   * /pet who leader      no time: the meter names the pet and keeps no stamp of the line.

import type { LevelStatement } from '../currentLevel'
import type { ComboInterval } from '../classCombo'
import type { WhoResult } from '../whoFriends'

export type LogCommandId = 'altList' | 'petCheck' | 'who' | 'friends' | 'petLeader'

export interface LogCommandDef {
  id: LogCommandId
  /** the command exactly as the player types it */
  command: string
  /** one clause of what it feeds, in the style of the `/outputfile` rows (shared/outputs/kinds.ts `why`) */
  why: string
}

/** In the order the menu lists them: the two the owner named, then the rest. */
export const LOG_COMMANDS: readonly LogCommandDef[] = [
  { id: 'altList', command: '/alt list', why: 'So the AA tab knows every AA you own.' },
  { id: 'petCheck', command: '/pet inventory check', why: "So the Pets tab knows your pets' gear." },
  // A plain /who lists your zone, you included: the parser reads your own row (logEvents.ts `SelfWhoEvent`). Anonymous,
  // the row states no classes.
  { id: 'who', command: '/who', why: 'So the app knows your class loadout and level. Type it after a loadout swap.' },
  { id: 'friends', command: '/friends', why: 'So the Overview shows which of your friends are online.' },
  { id: 'petLeader', command: '/pet who leader', why: 'So the meters and the Pets tab know which pet is yours.' }
]

/**
 * When the app last saw a command's answer: epoch ms; `null` it has not seen one; `undefined` it keeps no time for this
 * answer (or cannot date the newest one).
 */
export type LogSeen = number | null | undefined

/** The age beside a row: '' with no time kept, 'not seen yet' before the first answer, else the formatter's words. */
export function logCommandAge(seen: LogSeen, age: (ms: number) => string): string {
  if (seen === undefined) return ''
  if (seen === null) return 'not seen yet'
  return age(seen)
}

/**
 * The newest own `/who` row the app can date: the stated level when a row is its source (the level is the latest of
 * the two statements, so that row is the newest), else the latest loadout interval a row opened (its `startHi` is the
 * row's stamp, engine combo/intervals.rs `who_boundaries`). Undefined when neither dates one.
 */
export function newestSelfWhoAt(level: LevelStatement | null | undefined, intervals: readonly Pick<ComboInterval, 'startReason' | 'startHi'>[]): number | undefined {
  let best: number | undefined = level?.source === 'who' ? level.ts : undefined
  for (const i of intervals) {
    if (i.startReason === 'who' && (best === undefined || i.startHi > best)) best = i.startHi
  }
  return best
}

/** The /friends row's time: the last listing's when it was a /friends one, none seen yet, or unknown behind a /who. */
export function friendsListingAt(last: WhoResult | null): LogSeen {
  if (last === null) return null
  return last.source === 'friends' ? last.at : undefined
}
