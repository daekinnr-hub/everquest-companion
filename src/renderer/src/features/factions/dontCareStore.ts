// factions/dontCareStore.ts — the factions a CHARACTER has marked DON'T CARE ("ignore"; factionCare.ts
// says what the mark is for), minus React. `useDontCareFactions.ts` hands it to the screens; every
// reader (the Factions tab, the Quests tab, the Quests overlay through its publisher) goes there.
//
// ONE LIST PER CHARACTER + SERVER, AND NO OTHER (owner, 2026-12-02: "ignores per character"; then,
// asked about the shared fallback list: "how do they have no character picked?", settings are per
// server, items can't move between servers, one character per server). Kept in localStorage like the
// other small per-character picks (character/exaltPrefs.ts' locks, bosses/weekClears.ts): one key,
// `eq.factionsDontCare.byCharacter`, holding `{ "<name>_<server>" (lowercased, main's characterId):
// [factionNameKey, ...] }`. Not main's progress store: the set is renderer-only (the overlay gets it
// from the main window's publisher), small, and localStorage sits in the same userData folder.
//
// NO CHARACTER: the set is EMPTY and READ-ONLY. A toggle does nothing and writes nothing; the screens
// grey their toggles and say why (`blocked`). The app has no character only before its first answer
// (a moment at startup, drawn as `loading`) and on a machine where no EverQuest log was found, where
// the no-logs screen stands in for the Factions and Quests tabs anyway (lib/noLogs.ts).
//
// THE OLD PER-MACHINE SET IS FROZEN, AND MIGRATED ONCE. `eq.factionsDontCare` (a JSON array) held the
// marks before 2026-12-02. On the first run of this build that knows its characters, it is copied to
// every character the app knows THEN — the logs in the EverQuest folder plus the attached one — that
// has no entry yet, and `eq.factionsDontCare.migrated` is stamped. After the stamp the old key is
// never read again, and it is never written at all (kept on disk, so an older build still finds it).
// A character first seen after the stamp starts with no marks: the old set was picked for the
// characters played back then, and carrying it on to every future character is the shared list the
// owner ruled out. A run that knows no character at all (and has old marks) does not stamp, so the
// migration waits for one. An entry, even an empty one, is never overwritten by the migration.
//
// The store itself (one map per character, the no-character rule, the live switch) is the shared
// lib/characterMarks.ts; this file adds the old set's migration and the factions' own words.

import type { CharacterRef } from '@shared/types'
import {
  createMarksStore,
  marksBlockedText,
  marksCharacterId,
  marksOf,
  parseByCharacter,
  safeStorage,
  type MarksBridge,
  type MarksByCharacter,
  type MarksStatus,
  type MarksStorage,
  type MarksStore
} from '../../lib/characterMarks'

export { marksCharacterId as dontCareCharacterId, marksFor as dontCareFor, parseByCharacter, toggledKeys } from '../../lib/characterMarks'

/** The old per-machine set: read once for the migration, never written. */
export const MACHINE_KEY = 'eq.factionsDontCare'
export const BY_CHARACTER_KEY = 'eq.factionsDontCare.byCharacter'
/** Set once the old set has been migrated: `{ at: ISO time, to: [character ids] }`. */
export const MIGRATED_KEY = 'eq.factionsDontCare.migrated'

/** The machine set as stored (a JSON array); anything else reads as empty. */
export function parseMachineSet(raw: string | null): string[] {
  try {
    return marksOf(JSON.parse(raw ?? '[]'))
  } catch {
    return []
  }
}

/**
 * The one-time migration of the frozen machine set. `ids` are the characters known now. Answers
 * `stamp: false` when it must wait (old marks, but no character known to give them to); otherwise
 * the map with a copy for every known character that has no entry, and `stamp: true`.
 */
export function migrateMachineSet(
  byCharacter: MarksByCharacter,
  machine: readonly string[],
  ids: readonly string[]
): { map: MarksByCharacter; to: string[]; stamp: boolean } {
  const known = [...new Set(ids.filter((id) => id !== ''))]
  if (machine.length > 0 && known.length === 0) return { map: byCharacter, to: [], stamp: false }
  const map = { ...byCharacter }
  const to: string[] = []
  if (machine.length > 0) {
    for (const id of known) {
      if (Object.prototype.hasOwnProperty.call(map, id)) continue
      map[id] = [...machine]
      to.push(id)
    }
  }
  return { map, to, stamp: true }
}

/** The hover on a greyed toggle: why the marks cannot change now (null when they can). */
export function dontCareBlockedText(status: MarksStatus): string | null {
  return marksBlockedText(status, 'Ignored factions')
}

export type DontCareStorage = MarksStorage

/** The bridge calls the store makes (window.eq), structural so a test can fake them. */
export interface DontCareBridge extends MarksBridge {
  /** the characters with a log in the EverQuest folder: who the migration carries the old set to */
  listCharacters: () => Promise<CharacterRef[]>
}

/** The window's one store: the shared per-character marks, with the old set migrated before the first read. */
export function createDontCareStore(storage: () => DontCareStorage, bridge: () => DontCareBridge): MarksStore {
  const { get, put } = safeStorage(storage)
  let migrated = false
  /** The one-time migration, if it has not run in this install; reads the frozen key, never writes it. */
  const migrate = (ids: readonly string[]): void => {
    if (migrated) return
    if (get(MIGRATED_KEY) !== null) {
      migrated = true
      return
    }
    const done = migrateMachineSet(parseByCharacter(get(BY_CHARACTER_KEY)), parseMachineSet(get(MACHINE_KEY)), ids)
    if (!done.stamp) return
    if (done.to.length > 0) put(BY_CHARACTER_KEY, done.map)
    put(MIGRATED_KEY, { at: new Date().toISOString(), to: done.to })
    migrated = true
  }
  return createMarksStore({
    key: BY_CHARACTER_KEY,
    storage,
    bridge,
    prepare: { ids: async () => (await bridge().listCharacters()).map((c) => marksCharacterId(c)), run: migrate }
  })
}
