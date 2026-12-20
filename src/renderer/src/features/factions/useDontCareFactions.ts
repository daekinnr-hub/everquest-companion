// factions/useDontCareFactions.ts — THE ONE DOOR to the factions the player has marked DON'T CARE
// (factionCare.ts says what the mark is for), keyed by `factionNameKey` so the dump's spelling and
// the quest pages' agree. Every reader goes through here: the Factions tab (its controller feeds the
// rows, receipts, the "No loss I care about" filter and its count), the Quests tab (QuestFactionCare,
// questMarksUi, the plan page) and the Quests overlay (QuestOverlayPublisher).
//
// ONE LIST PER CHARACTER + SERVER since 2026-12-02 (owner: "ignores per character", and no shared
// list). The storage, the one-time migration of the old per-machine set and the no-character rule are
// dontCareStore.ts; this file is the window's one store and its React face. A character switch (the
// title-bar picker) swaps the set live for every reader. With no character (or before the first
// answer) the set is empty, `toggle` does nothing, and `blocked` is the hover every toggle shows.

import { useSyncExternalStore } from 'react'
import { createDontCareStore, dontCareBlockedText } from './dontCareStore'

const store = createDontCareStore(
  () => localStorage,
  () => window.eq
)

export interface DontCareFactions {
  /** the marked factions' join keys; stable identity until a toggle or a switch, so a sound memo dependency */
  keys: ReadonlySet<string>
  toggle: (key: string) => void
  /** why toggles are greyed (no character yet, or still reading it); null when they work */
  blocked: string | null
}

/** The marked factions as they stand, for a reader outside a render (questGraphHooks.ts). */
export const dontCareFactionsNow = (): ReadonlySet<string> => store.snapshot().keys

export function useDontCareFactions(): DontCareFactions {
  const snap = useSyncExternalStore(store.subscribe, store.snapshot)
  return { keys: snap.keys, toggle: store.toggle, blocked: dontCareBlockedText(snap.status) }
}
