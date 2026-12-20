// lib/activeAliases.ts - THE ATTACHED CHARACTER'S ALIAS GROUP, for a reader holding a bare name.
//
// Rulers of Kunark aliases: one character per server, several names (shared/characterAliases.ts).
// Main stamps the group on the CharacterRef it hands out (`primary`, `aliases`), but the engine's
// `character` snapshot names only the log's own name and server. A hook that keys per-character
// state off that snapshot asks here for the key the character's state is kept under: the primary's.
//
// The bridge is attached on the first call, as characterEpoch.ts does: the cold-start read, then
// every `onCharacter` push, a push winning over a late cold-start reply.

import { useMemo, useSyncExternalStore } from 'react'
import { withActiveGroup, type AliasAware } from '../../../shared/characterAliases'
import type { CharacterRef } from '@shared/types'

let active: CharacterRef | null = null
let pushed = false
let listening = false
const listeners = new Set<() => void>()

interface Bridge {
  getCharacter?: () => Promise<CharacterRef | null>
  onCharacter?: (cb: (c: CharacterRef | null) => void) => () => void
}

function set(c: CharacterRef | null): void {
  active = c
  for (const l of [...listeners]) l()
}

function listen(): void {
  if (listening || typeof window === 'undefined') return
  const eq = (window as { eq?: Bridge }).eq
  if (eq?.onCharacter === undefined) return
  listening = true
  eq.onCharacter((c) => {
    pushed = true
    set(c)
  })
  void eq.getCharacter?.().then((c) => {
    if (!pushed) set(c)
  })
}

function subscribe(cb: () => void): () => void {
  listen()
  listeners.add(cb)
  return () => listeners.delete(cb)
}

/** The attached character as main resolved it (with its alias group), or null. */
export function activeCharacterRef(): CharacterRef | null {
  listen()
  return active
}

/** The attached character (with its alias group), re-rendering on every switch. */
export function useActiveCharacter(): CharacterRef | null {
  return useSyncExternalStore(subscribe, activeCharacterRef)
}

/** `c` with the attached character's alias group when `c` is one of its names (`withActiveGroup`). */
export function useAliasAware<T extends { name: string; server: string }>(c: T | null | undefined): (T & AliasAware) | null {
  const ref = useSyncExternalStore(subscribe, activeCharacterRef)
  // Memoized: the same `c` and group give the same object, so a caller's own memo holds.
  return useMemo(() => (c === null || c === undefined ? null : withActiveGroup(c, ref)), [c, ref])
}
