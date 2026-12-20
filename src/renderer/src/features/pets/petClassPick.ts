// pets/petClassPick.ts: the Pet Den's classes set by hand, the pure half (Malkil, 2026-12-18; the
// owner's answers the same day). The pick itself is the shared per-character pin
// (`useFollowingClasses('eq.pets.classes')`, gear/gearData.ts); this file decides the rest:
//   - "show classes using, and show detected classes only if they differ" (`showDetected`);
//   - "always prompt if we detect something different after that point" (`movedTo`): the loadout
//     detected when the pick was made (or last kept) is remembered, and a different one asks;
//   - removing every class chip goes back to the detected classes, like "Use detected classes"
//     (`pickMeansFollow`);
//   - the wanted focus card reads the hand-set classes too (`withClasses`).
// Pure and node-tested (tests/petClassOverride.test.mts): value imports are relative.

import type { ClassAbbr } from '../../../../shared/classCombo'
import { sameClasses } from '../planner/plannerClasses'
import type { Loadout } from '../character/exaltationAudit'

/** A per-character map of class lists (the pins' shape). */
export type ClassMap = Partial<Record<string, ClassAbbr[]>>

/** An empty pick is no pick: the Pet Den follows the detected classes again (owner's simple rule, 2026-12-18). */
export const pickMeansFollow = (next: readonly ClassAbbr[]): boolean => next.length === 0

/** The "Detected:" line shows only when detection knows a loadout and it is not the one in use. */
export function showDetected(inUse: readonly ClassAbbr[], detected: readonly ClassAbbr[]): boolean {
  return detected.length > 0 && !sameClasses(inUse, detected)
}

/**
 * The detected classes to offer in the prompt, or null when there is nothing to ask: only while
 * classes are set by hand, and only when detection now knows a loadout other than the one it knew
 * when the pick was made or last kept (`seen`; an empty `seen` means detection knew none then).
 * No `seen` at all (a pick older than the record) never asks.
 */
export function movedTo(byHand: boolean, seen: readonly ClassAbbr[] | null, detected: ClassAbbr[]): ClassAbbr[] | null {
  if (!byHand || seen === null || detected.length === 0) return null
  return sameClasses(seen, detected) ? null : detected
}

/** One character's entry read back, or null. */
export const seenOf = (map: ClassMap | null, name: string): ClassAbbr[] | null => map?.[name] ?? null

/** The map with one character's entry set. */
export function withSeen(map: ClassMap | null, name: string, detected: ClassAbbr[]): ClassMap {
  return { ...(map ?? {}), [name]: detected }
}

/** The map without one character's entry; null when nothing is left (the key is removed). */
export function withoutSeen(map: ClassMap | null, name: string): ClassMap | null {
  if (map === null) return null
  const out: ClassMap = {}
  for (const [k, v] of Object.entries(map)) if (k !== name) out[k] = v
  return Object.keys(out).length > 0 ? out : null
}

/** A loadout read with the hand-set classes in place of the detected ones (null: as detected), the rest kept. */
export function withClasses(base: Loadout, classes: readonly ClassAbbr[] | null): Loadout {
  return classes === null ? base : { ...base, classes }
}
