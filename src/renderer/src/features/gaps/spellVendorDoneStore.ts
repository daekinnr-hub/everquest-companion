// spellVendorDoneStore — the Done marks of the Gaps tab's "Spell vendors missing from the wiki" list
// (SpellVendorUpdates.tsx): `spellVendorUpdateKey` → the time it was marked, in localStorage. Its own key, not
// the rows' `eq.gaps.done`: useDoneMarks keeps that object in state and writes it whole, which would drop
// marks written beside it. An entry the wiki gains at the next data refresh leaves the list by itself.

import { useSyncExternalStore } from 'react'

export const SPELL_VENDOR_DONE_KEY = 'eq.gaps.spellVendorsDone'

const listeners = new Set<() => void>()
let cached: { raw: string | null; keys: ReadonlySet<string> } = { raw: null, keys: new Set() }

function read(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SPELL_VENDOR_DONE_KEY) ?? '{}')
    return parsed !== null && typeof parsed === 'object' ? (parsed as Record<string, string>) : {}
  } catch {
    return {}
  }
}

function snapshot(): ReadonlySet<string> {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(SPELL_VENDOR_DONE_KEY)
  } catch {
    return cached.keys
  }
  if (raw !== cached.raw) cached = { raw, keys: new Set(Object.keys(read())) }
  return cached.keys
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange)
  const onStorage = (e: StorageEvent): void => {
    if (e.key === null || e.key === SPELL_VENDOR_DONE_KEY) onChange()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(onChange)
    window.removeEventListener('storage', onStorage)
  }
}

/** Marks or clears one entry, and tells every reader in this window. */
export function toggleSpellVendorDone(key: string): void {
  const had = read()
  const marks = key in had ? Object.fromEntries(Object.entries(had).filter(([k]) => k !== key)) : { ...had, [key]: new Date().toISOString() }
  try {
    localStorage.setItem(SPELL_VENDOR_DONE_KEY, JSON.stringify(marks))
  } catch {
    // A blocked store keeps nothing; the entry stays listed.
  }
  for (const l of listeners) l()
}

/** The marked entries' keys, kept current. */
export function useSpellVendorDone(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}
