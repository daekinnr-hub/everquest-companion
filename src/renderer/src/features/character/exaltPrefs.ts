// character/exaltPrefs.ts — the Exaltation cleanup's two remembered choices (Malkil via the owner,
// 2026-10-26):
//
//   THE VIEW - Current or Recommended on the gear grid. Per viewer (this machine), like the carry-all
//     lane beside it: `eq.character.exaltView`.
//   THE LOCKS - "this exaltation is staying, so, figure out the best for the remainder and stop asking
//     me to change it". Per character, in localStorage under `<name>_<server>` (the week-clears and
//     Gaps-edits shape): `eq.character.exaltLocks`. A lock names the seat AND the exaltation in it, so an exaltation
//     swapped in game leaves the lock inert rather than pinning whatever took its place.

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useRawPref } from '../combat/useCombatPrefs'
import type { CharacterSnap } from '@shared/types'
import { useModule } from '../../lib/useModule'
import { characterKey } from '../../../../shared/characterAliases'
import { useAliasAware } from '../../lib/activeAliases'

export type ExaltView = 'current' | 'recommended'

const VIEW_KEY = 'eq.character.exaltView'
const LOCKS_KEY = 'eq.character.exaltLocks'

function readView(): ExaltView {
  try {
    return localStorage.getItem(VIEW_KEY) === 'recommended' ? 'recommended' : 'current'
  } catch {
    return 'current'
  }
}

/** The remembered view; Current until the viewer picks Recommended. */
export function useExaltView(): [ExaltView, (v: ExaltView) => void] {
  const [view, setView] = useState<ExaltView>(readView)
  const pick = useCallback((v: ExaltView) => {
    setView(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      // A blocked store keeps the choice for this session only.
    }
  }, [])
  return [view, pick]
}

/** One lock: the seat and the exaltation sitting in it. */
export const lockId = (cellId: string, type: string, exaltationKey: string): string => `${cellId}|${type}|${exaltationKey}`

function readLocks(): Record<string, string[]> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(LOCKS_KEY) ?? '{}')
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, string[]>) : {}
  } catch {
    return {}
  }
}

let all = readLocks()
const NONE: readonly string[] = []
const listeners = new Set<() => void>()

function subscribe(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

function save(who: string, ids: readonly string[]): void {
  all = { ...all, [who]: [...ids] }
  try {
    localStorage.setItem(LOCKS_KEY, JSON.stringify(all))
  } catch {
    // A blocked store keeps them for this session only.
  }
  listeners.forEach((l) => l())
}

export interface ExaltLocks {
  /** this character's lock ids (`lockId`) */
  ids: readonly string[]
  /** false until the character is known: a lock saved before then would be nobody's */
  canToggle: boolean
  toggle: (id: string) => void
}

/** The current character's locks, re-read when the character changes. */
export function useExaltLocks(): ExaltLocks {
  const snap = useModule<CharacterSnap>('character')
  const c = useAliasAware(snap?.character ?? null)
  const who = c === null ? '' : characterKey(c)
  const ids = useSyncExternalStore(subscribe, () => (Array.isArray(all[who]) ? all[who] : NONE))
  // Another window may have written since this module read the store.
  useEffect(() => {
    all = readLocks()
    listeners.forEach((l) => l())
  }, [who])
  const toggle = useCallback(
    (id: string) => {
      if (who === '') return
      const mine = Array.isArray(all[who]) ? all[who] : []
      save(who, mine.includes(id) ? mine.filter((x) => x !== id) : [...mine, id])
    },
    [who]
  )
  return { ids, canToggle: who !== '', toggle }
}

/**
 * THE WANTED FOCUS FAMILIES (2026-12-17, a player relayed by the owner: "I would like these X
 * different focus effects ... tell me what to equip where"). Per character, ordered, under
 * `eq.exalt.wanted.<name>_<server>`; family keys, lower case. Empty until the player picks, which
 * leaves the plan exactly as it was.
 */
export const WANTED_KEY = 'eq.exalt.wanted.'

/** The pet's own list (owner, 2026-12-17, "uh sure": the Pets tab gets the same picker), per
 *  character too, apart from the player's: the two boards seat different exaltations. */
export const PET_WANTED_KEY = 'eq.exalt.petWanted.'

/** The stored list read back: an array of non-empty strings, anything else is empty. */
export function parseWanted(raw: string | null): string[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? '[]')
    if (!Array.isArray(parsed)) return []
    return [...new Set(parsed.filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => x.trim().toLowerCase()))]
  } catch {
    return []
  }
}

export interface WantedFocus {
  /** this character's wanted family keys, in the player's order */
  list: readonly string[]
  /** false until the character is known: a list saved before then would be nobody's */
  canEdit: boolean
  set: (next: readonly string[]) => void
}

/** The current character's wanted focus families, for its own board or its pet's. */
export function useWantedFocus(board: 'you' | 'pet' = 'you'): WantedFocus {
  const snap = useModule<CharacterSnap>('character')
  const c = useAliasAware(snap?.character ?? null)
  const who = c === null ? '' : characterKey(c)
  const [raw, setRaw] = useRawPref(`${board === 'pet' ? PET_WANTED_KEY : WANTED_KEY}${who}`)
  const list = useMemo(() => (who === '' ? [] : parseWanted(raw)), [raw, who])
  const set = useCallback(
    (next: readonly string[]) => {
      if (who === '') return
      setRaw(next.length === 0 ? null : JSON.stringify(next))
    },
    [who, setRaw]
  )
  return { list, canEdit: who !== '', set }
}
