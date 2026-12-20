// lib/characterLocalStore.ts — ONE MODULE-SCOPE STORE PER CHARACTER IN localStorage, for what a screen read keeps (the
// currency window's counts, loot/useCurrencyReads.ts; the Parcels window's rows, bazaar/useParcelReads.ts): the
// onCharacter re-key, the getCharacter bootstrap for a cold start, and a read taken before the character is known
// held apart and moved into its bucket once it is (review of 0.1.66: a capture on a cold start went to the
// no-character bucket and the bootstrap's answer then replaced the screen with the stored one). `record` is callable
// from outside a render, so a screen-read path can write it.

import { useSyncExternalStore } from 'react'
import { primaryName, type AliasAware } from '../../../shared/characterAliases'

export interface CharacterLocalStoreSpec<T> {
  /** The localStorage key for a character (`<name>_<server>`); null is the no-character bucket. */
  storageKey: (character: string | null) => string
  /** A stored string back to the value; anything malformed reads as `empty`. */
  parse: (raw: string | null) => T
  empty: T
  /** Reads taken before the character was known, put over that character's stored ones. */
  join: (stored: T, early: T) => T
  /** Whether a value holds nothing (no early reads to move). */
  isEmpty: (value: T) => boolean
}

export interface CharacterLocalStore<T> {
  /** Changes the current character's value (and any read held for a character not known yet) with `edit`. */
  record: (edit: (prev: T) => T) => void
  /** The current character's value. */
  useValue: () => T
  /** Whose value it is (`<name>_<server>`); null until the character is known. */
  useOwner: () => string | null
}

// An alias's reads are its character's: the primary's key (shared/characterAliases.ts).
const keyOf = (c: AliasAware | null): string | null => (c ? `${primaryName(c)}_${c.server}` : null)

export function characterLocalStore<T>(spec: CharacterLocalStoreSpec<T>): CharacterLocalStore<T> {
  let snapshot: { value: T; character: string | null } = { value: spec.empty, character: null }
  const listeners = new Set<() => void>()
  let watching = false
  /** the character has been heard (the getCharacter bootstrap or a push); until then a read waits in `early` */
  let known = false
  let early: T = spec.empty

  const read = (character: string | null): T => {
    try {
      return spec.parse(localStorage.getItem(spec.storageKey(character)))
    } catch {
      return spec.empty
    }
  }
  const emit = (next: typeof snapshot): void => {
    snapshot = next
    for (const l of [...listeners]) l()
  }
  const persist = (character: string | null, value: T): void => {
    try {
      localStorage.setItem(spec.storageKey(character), JSON.stringify(value))
    } catch {
      /* a storage that won't take the write still updates the screen for this session */
    }
  }
  /** The character is known: its stored value, with any read taken before then moved over it and written down. */
  const settle = (character: string | null): void => {
    known = true
    let value = read(character)
    if (!spec.isEmpty(early)) {
      value = spec.join(value, early)
      early = spec.empty
      persist(character, value)
    }
    emit({ character, value })
  }
  const watch = (): void => {
    if (watching) return
    watching = true
    void window.eq.getCharacter().then(
      (c) => {
        // a push that came first is newer than this answer
        if (!known) settle(keyOf(c))
      },
      () => {
        if (!known) settle(null)
      }
    )
    window.eq.onCharacter((c) => settle(keyOf(c)))
  }
  const subscribe = (listener: () => void): (() => void) => {
    watch()
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }
  const getSnapshot = (): typeof snapshot => snapshot

  return {
    record: (edit) => {
      watch()
      const next = edit(snapshot.value)
      if (known) persist(snapshot.character, next)
      else early = edit(early)
      emit({ ...snapshot, value: next })
    },
    useValue: () => useSyncExternalStore(subscribe, getSnapshot).value,
    useOwner: () => useSyncExternalStore(subscribe, getSnapshot).character
  }
}
