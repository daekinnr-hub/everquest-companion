// lib/characterMarks.ts — A SET OF MARKED KEYS KEPT PER CHARACTER + SERVER, minus React. One
// localStorage key holds `{ "<name>_<server>" (lowercased, main's characterId): [key, ...] }`.
// Readers: the Factions don't-care marks (factions/dontCareStore.ts, where the rules below were set,
// owner 2026-12-02), the Best in slot sheet's excluded items (gear/excludedItems.ts) and its locked items
// (gear/lockedItems.ts).
//
// NO CHARACTER: the set is EMPTY and READ-ONLY; a toggle does nothing and writes nothing, and the
// screens grey their toggles. There is no shared list to fall back to. An alias's marks are its
// character's: the primary's key (shared/characterAliases.ts).

import type { CharacterRef } from '@shared/types'
import { characterKey } from '../../../shared/characterAliases'

/** Every character's marks as stored, by `marksCharacterId`. */
export type MarksByCharacter = Record<string, string[]>

/** The character's id in the store: main's `characterId` (`<name>_<server>`, lowercased); '' = none. */
export function marksCharacterId(c: Pick<CharacterRef, 'name' | 'server' | 'primary'> | null | undefined): string {
  return c ? characterKey(c) : ''
}

/** A stored list as lowercased keys, each once; anything but an array reads as empty. */
export const marksOf = (raw: unknown): string[] => (Array.isArray(raw) ? [...new Set(raw.map((s) => String(s).toLowerCase()))] : [])

/** The per-character map as stored; a malformed value reads as empty, a malformed entry is dropped. */
export function parseByCharacter(raw: string | null): MarksByCharacter {
  try {
    const parsed: unknown = JSON.parse(raw ?? '{}')
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: MarksByCharacter = {}
    for (const [who, list] of Object.entries(parsed)) if (Array.isArray(list)) out[who] = marksOf(list)
    return out
  } catch {
    return {}
  }
}

/** The marks that apply to `who`: its own entry; none for no character or one without an entry. */
export function marksFor(byCharacter: MarksByCharacter, who: string): readonly string[] {
  return who !== '' && Object.prototype.hasOwnProperty.call(byCharacter, who) ? byCharacter[who] : []
}

/** The list with `key` flipped. */
export function toggledKeys(list: readonly string[], key: string): string[] {
  const k = key.toLowerCase()
  return list.includes(k) ? list.filter((x) => x !== k) : [...list, k]
}

/** Where the store stands: before the first answer, no character, or a character's own list. */
export type MarksStatus = 'loading' | 'none' | 'ready'

/** The hover on a greyed toggle: why the marks cannot change now (null when they can). `kept` says what is kept per character. */
export function marksBlockedText(status: MarksStatus, kept: string): string | null {
  if (status === 'loading') return 'Reading your character…'
  if (status === 'none') return `No character yet. ${kept} are kept per character; this unlocks once your log names the character you play.`
  return null
}

/** The two storage calls the store makes, structural so a test can fake them. */
export interface MarksStorage {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}

/** The bridge calls the store makes (window.eq), structural so a test can fake them. */
export interface MarksBridge {
  getCharacter: () => Promise<CharacterRef | null>
  onCharacter: (cb: (c: CharacterRef | null) => void) => () => void
}

export interface MarksSnapshot {
  /** the marked keys for the current character; empty with none */
  keys: ReadonlySet<string>
  status: MarksStatus
}

export interface MarksStore {
  subscribe: (listener: () => void) => () => void
  /** stable identity until a toggle, a switch or the first answer */
  snapshot: () => MarksSnapshot
  /** flip one key for the current character; a no-op without one */
  toggle: (key: string) => void
  /** the current character's keys changed in one write (`change` answers the new list); a no-op without one */
  edit: (change: (keys: readonly string[]) => readonly string[]) => void
}

/** Storage that never throws: a blocked read is null, a full or blocked write keeps the marks for this run only. */
export interface SafeStorage {
  get: (key: string) => string | null
  put: (key: string, value: unknown) => void
}

export function safeStorage(storage: () => MarksStorage): SafeStorage {
  return {
    get(key) {
      try {
        return storage().getItem(key)
      } catch {
        return null
      }
    },
    put(key, value) {
      try {
        storage().setItem(key, JSON.stringify(value))
      } catch {
        // Kept for this run only.
      }
    }
  }
}

export interface MarksStoreOptions {
  /** the localStorage key of the per-character map */
  key: string
  storage: () => MarksStorage
  bridge: () => MarksBridge
  /**
   * Work done on the stored map before it is read (the factions' one-time migration): `ids` is asked
   * once, and nothing is shown until it has answered; `run` gets it with the character in front.
   */
  prepare?: { ids: () => Promise<string[]>; run: (ids: readonly string[]) => void }
}

/** Every empty set is this one: a fresh one each time moved whatever is worked out from the keys (Best in slot was
 *  computed twice on its first open, once before the character was known and once after). */
const EMPTY: ReadonlySet<string> = new Set()
const setOf = (keys: readonly string[]): ReadonlySet<string> => (keys.length === 0 ? EMPTY : new Set(keys))

/**
 * The window's one store of a kind of mark. Learns the character the useWeekClears.ts way (a
 * `getCharacter` bootstrap for the cold start, then `onCharacter`, a real push winning over the
 * bootstrap) on the first subscriber, and re-reads storage on every character so the newest written
 * copy is the one shown. `loading` until the character (and `prepare`, when there is one) has answered.
 */
export function createMarksStore({ key: storeKey, storage, bridge, prepare }: MarksStoreOptions): MarksStore {
  /** undefined until the first answer; '' = no character */
  let who: string | undefined
  /** what `prepare` asked for, null until it has answered */
  let listed: string[] | null = prepare === undefined ? [] : null
  const listeners = new Set<() => void>()
  let watching = false
  let sawPush = false
  let current: MarksSnapshot = { keys: EMPTY, status: 'loading' }
  const { get, put } = safeStorage(storage)

  const settle = (): void => {
    if (who === undefined || listed === null) return
    prepare?.run(who === '' ? listed : [...listed, who])
    current = who === '' ? { keys: EMPTY, status: 'none' } : { keys: setOf(marksFor(parseByCharacter(get(storeKey)), who)), status: 'ready' }
    for (const l of [...listeners]) l()
  }
  const become = (c: CharacterRef | null): void => {
    who = marksCharacterId(c)
    settle()
  }

  const watch = (): void => {
    if (watching) return
    watching = true
    const b = bridge()
    if (prepare !== undefined) {
      void prepare
        .ids()
        .catch(() => [])
        .then((ids) => {
          listed = ids
          settle()
        })
    }
    void b
      .getCharacter()
      .then((c) => {
        if (!sawPush) become(c)
      })
      .catch(() => undefined)
    b.onCharacter((c) => {
      sawPush = true
      become(c)
    })
  }

  const edit = (change: (keys: readonly string[]) => readonly string[]): void => {
    if (current.status !== 'ready' || who === undefined || who === '') return
    const next = marksOf(change([...current.keys]))
    // Read fresh, so another character's entry written since is kept.
    put(storeKey, { ...parseByCharacter(get(storeKey)), [who]: next })
    current = { keys: setOf(next), status: 'ready' }
    for (const l of [...listeners]) l()
  }

  return {
    subscribe(listener) {
      watch()
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    snapshot: () => current,
    toggle: (key) => edit((keys) => toggledKeys(keys, key)),
    edit
  }
}
