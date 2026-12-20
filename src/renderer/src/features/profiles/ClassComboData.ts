// ClassComboData — the renderer's one subscription to the class-combo module, and the delta
// merge that keeps it honest.
//
// THE MERGE IS BY ID AND THE `removed` LIST IS LOAD-BEARING. A correction recomputes every
// interval from the retained observation ring, so ids are NOT stable across a recompute
// (docs/plans/class-combo-inference.md §5.4): an interval that split into two vanishes and two
// new ones arrive. A merge that only upserted `changed` would leave the ghost on screen forever.
// Nothing here ever persists an id — the write path keys on TIME for exactly this reason.

import type { ClassAbbr, ComboInterval, ComboSnap } from '@shared/classCombo'
// RELATIVE value import (node-tested; `@shared` does not resolve there).
import { resolvedClasses } from '../../../../shared/classCombo'
import { kept, type Kept } from '../../lib/kept'
import { useModule } from '../../lib/useModule'

/** Pre-hydration state. `ready:false` is a data-availability flag, not an error. */
export const EMPTY_COMBO: ComboSnap = { intervals: [], current: null, ready: false }

/** The live combo snapshot. Never null — an un-hydrated view shows the same empty state. */
export function useComboSnap(): ComboSnap {
  return useModule<ComboSnap>('combo') ?? EMPTY_COMBO
}

/** Just the intervals, for the consumers that only ever do a time join. */
export function useComboIntervals(): ComboInterval[] {
  return useComboSnap().intervals
}

const CURRENT_CLASSES: Kept<ClassAbbr[]> = { last: null }

/**
 * The current loadout's resolved classes, THE SAME ARRAY until the classes themselves change. Every
 * class-bearing cast of yours moves the combo module (its evidence counts), and an array rebuilt per
 * snapshot made each cast rebuild what keys on it: the Pet Den's plan and sheet, the Best in slot
 * sheet, the Spellbook's corpus. Shared by every reader, so never edited in place.
 */
export function currentClassesOf(combo: ComboSnap): ClassAbbr[] {
  const now = combo.current === null ? [] : resolvedClasses(combo.current)
  return kept(CURRENT_CLASSES, [now.join(' ')], () => now)
}

/** `currentClassesOf` the live combo: "your classes" wherever a list of them is an input. */
export function useCurrentClasses(): ClassAbbr[] {
  return currentClassesOf(useComboSnap())
}
