// travelSuccorTricks.ts — the Closest port row's "Succor tricks" switch (fork #42, owner 2026-12-18: "maybe add options
// they can include like 'include succur tricks'"): with it on, a route may reach a zone's succor point by a succor or
// evacuate spell the character has, or by Pick Difficulty (shared/routeTime.ts SuccorTricks); off, the routes are as they
// were before. ON by default, because the issue asked for it; remembered in `eq.maps.travel.succorTricks` (only the off
// state stored). The same shape of store as "Can use" (travelCanUse.ts).

import { useMemo, useSyncExternalStore } from 'react'
import { succorPointOf } from '@shared/succor'
import { succorSpellsFor } from '@shared/succorSpells'
import { clampMinSave, TRICK_MIN_SAVE_SECONDS, type SuccorTricks } from '@shared/routeTime'
import type { ProgressionSnap } from '@shared/types'
import { useCurrentClasses } from '../profiles/ClassComboData'
import { useSpellbookDump } from '../../lib/useSpellbookDump'
import { useModule } from '../../lib/useModule'
import { EMPTY_PROGRESSION } from '../leveling/progressionDelta'
import { useStatedLevel } from '../leveling/useStatedLevel'

export const SUCCOR_TRICKS_KEY = 'eq.maps.travel.succorTricks'

/** The switch's hover, on the Closest port row and the World map alike. */
export const SUCCOR_TRICKS_HINT =
  "Include succor tricks: a route may jump to a zone's succor point by a succor or evacuate spell your loadout on now can cast, or by Pick Difficulty, when that saves at least the seconds set beside it (30 by default). One a route at most; off leaves them out."

/** This session's choice, which outlives a refused storage write; null until the first save. */
let chosen: boolean | null = null
const listeners = new Set<() => void>()

export function loadSuccorTricks(): boolean {
  if (chosen !== null) return chosen
  try {
    return localStorage.getItem(SUCCOR_TRICKS_KEY) !== '0'
  } catch {
    return true
  }
}

export function saveSuccorTricks(on: boolean): void {
  chosen = on
  try {
    if (on) localStorage.removeItem(SUCCOR_TRICKS_KEY)
    else localStorage.setItem(SUCCOR_TRICKS_KEY, '0')
  } catch {
    // Storage refused: the chip still works for this session.
  }
  for (const l of listeners) l()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The player's cutoff, seconds (owner 2026-12-18: "Can they define their own cutoff?"): a trick shows only when it saves
 *  at least this much. Default 30, 5 to 600, remembered in `eq.maps.travel.succorMinSave` (only a non-default stored). */
export const SUCCOR_MIN_SAVE_KEY = 'eq.maps.travel.succorMinSave'
let chosenMin: number | null = null

export function loadSuccorMinSave(): number {
  if (chosenMin !== null) return chosenMin
  try {
    const raw = localStorage.getItem(SUCCOR_MIN_SAVE_KEY)
    return raw === null ? TRICK_MIN_SAVE_SECONDS : clampMinSave(Number(raw))
  } catch {
    return TRICK_MIN_SAVE_SECONDS
  }
}

export function saveSuccorMinSave(seconds: number): void {
  const s = clampMinSave(seconds)
  chosenMin = s
  try {
    if (s === TRICK_MIN_SAVE_SECONDS) localStorage.removeItem(SUCCOR_MIN_SAVE_KEY)
    else localStorage.setItem(SUCCOR_MIN_SAVE_KEY, String(s))
  } catch {
    // Storage refused: the setting still works for this session.
  }
  for (const l of listeners) l()
}

/** The cutoff, live. */
export function useSuccorMinSave(): number {
  return useSyncExternalStore(subscribe, loadSuccorMinSave)
}

/** "Succor tricks", live. */
export function useSuccorTricksOn(): boolean {
  return useSyncExternalStore(subscribe, loadSuccorTricks)
}

/** What the route may use to reach a succor point, or undefined with the switch off: Pick Difficulty, and the succor
 *  spells the loadout on now can cast (they are not rituals: shared/succorSpells.ts). */
export function useSuccorTricks(): SuccorTricks | undefined {
  const on = useSuccorTricksOn()
  const minSaveSeconds = useSuccorMinSave()
  const book = useSpellbookDump().book
  const current = useCurrentClasses()
  const level = useStatedLevel(useModule<ProgressionSnap>('progression') ?? EMPTY_PROGRESSION).level
  return useMemo(() => {
    if (!on) return undefined
    const { spells } = succorSpellsFor({ book: book ?? null, current, level: level ?? null })
    return { at: succorPointOf, pick: true, spells, minSaveSeconds }
  }, [on, book, current, level, minSaveSeconds])
}
