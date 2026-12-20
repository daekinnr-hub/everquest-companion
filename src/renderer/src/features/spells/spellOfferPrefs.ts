// spells/spellOfferPrefs.ts - which offered spells are worth knowing about (shared/spellOffers.ts SpellOfferPrefs): one copy
// per window in localStorage, read by the Spells to share tab and the always-mounted watcher (questViewPrefs.ts's shape).

import { useSyncExternalStore } from 'react'
import { readSpellOfferPrefs, SPELL_OFFER_PREFS_KEY, type SpellOfferPrefs } from '@shared/spellOffers'

function load(): SpellOfferPrefs {
  try {
    return readSpellOfferPrefs(localStorage.getItem(SPELL_OFFER_PREFS_KEY))
  } catch {
    return readSpellOfferPrefs(null)
  }
}

let current: SpellOfferPrefs | null = null
const listeners = new Set<() => void>()

/** The choice as it stands, for the watcher. */
export const spellOfferPrefsNow = (): SpellOfferPrefs => (current ??= load())

export function setSpellOfferPrefs(patch: Partial<SpellOfferPrefs>): void {
  current = { ...spellOfferPrefsNow(), ...patch }
  try {
    localStorage.setItem(SPELL_OFFER_PREFS_KEY, JSON.stringify(current))
  } catch {
    // storage refused: the choice holds for this session
  }
  for (const l of listeners) l()
}

export function useSpellOfferPrefs(): SpellOfferPrefs {
  return useSyncExternalStore((l) => {
    listeners.add(l)
    return () => listeners.delete(l)
  }, spellOfferPrefsNow)
}
