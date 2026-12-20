// shared/loadoutGuess.ts — what the pending card pre-selects for an export, and what it warns about (fork #43; the
// model is shared/loadoutGear.ts). Never a filing: the player's File click is the only one.
//
// THE GEAR GUESS (owner, 2026-12-18: "thats 20 things. i would say more than 3 things differnt is suspect"; then "you'd
// have to expand it to more then 3 if we include exaltations"): every worn slot is compared, the worn items and the
// exaltations and ornaments socketed in them, over the slots filled on either side. A saved loadout is pre-selected by
// its gear only when at most `gearDiffLimit` of them differ: 15% (his 3 of 20), rounded down, never below 3. With more,
// the card says "N of M slots differ" and the guess falls to the `/who`.
//
// THE CLASSES. The export's own `/who` (main, shared/loadoutWho.ts) when the log tail had one; else the class
// detection's classes at the export's time (`guessedClassesAt`, the combo module: every slot resolved, not flagged
// uncertain), labelled as guessed, race unknown (owner: "any way we see the classes and races, is who it?").
//
// THE CLASS CHECK (owner: "Esspecially if the items don't match the classes"): a worn item whose class list (the
// wiki's, `ItemRowFacts.classes`) excludes every class of the loadout is named on the card.

import type { ClassAbbr, ComboInterval } from './classCombo'
import { resolvedClasses } from './classCombo'
import { comboAt, loadoutUncertain } from './comboIndex'
import { classKey, classLabel, gearItemKey, isSocketSlot, type GearSnapshot, type LoadoutGearState, type PendingExport, type WhoStated } from './loadoutGear'

/** The share of compared slots that may differ for the gear to pre-select a loadout (the owner's 3 of 20). */
export const GEAR_DIFF_SHARE = 0.15
/** …and never fewer than this many. */
export const GEAR_DIFF_FLOOR = 3

/** How many of `of` compared slots may differ: 15% rounded down, at least 3. */
export const gearDiffLimit = (of: number): number => Math.max(GEAR_DIFF_FLOOR, Math.floor(of * GEAR_DIFF_SHARE))

/**
 * How many worn slots differ between the export and a snapshot (worn items and the exaltations and ornaments in their
 * sockets), over the slots filled on either side.
 */
export function gearDiff(exp: GearSnapshot, snap: GearSnapshot): { differ: number; of: number } {
  const keys = (g: GearSnapshot): Map<string, string> => new Map(g.slots.map((s) => [s.slot, gearItemKey(s.name)]))
  const a = keys(exp)
  const b = keys(snap)
  const slots = new Set([...a.keys(), ...b.keys()])
  let differ = 0
  for (const slot of slots) if (a.get(slot) !== b.get(slot)) differ++
  return { differ, of: slots.size }
}

/** The nearest saved loadout by gear, when it is too far to pre-select: the card names how many slots differ. */
export interface GearClosest {
  id: string
  differ: number
  of: number
}

/** What the pending card pre-selects, and why, in words the card shows. */
export type LoadoutGuess =
  | { kind: 'gear'; id: string; differ: number; of: number }
  | { kind: 'who'; id: string; closest?: GearClosest }
  | { kind: 'new'; name: string; closest?: GearClosest }

const sameRace = (a: string | undefined, b: string | undefined): boolean => a === undefined || b === undefined || a.toLowerCase() === b.toLowerCase()

/** The loadout with the fewest differing slots, and whether another ties it. */
function nearest(state: LoadoutGearState, exp: GearSnapshot): { id: string; differ: number; of: number; tied: boolean } | null {
  let best: { id: string; differ: number; of: number; tied: boolean } | null = null
  for (const l of state.loadouts) {
    if (l.snapshot === null) continue
    const d = gearDiff(exp, l.snapshot)
    if (best === null || d.differ < best.differ) best = { id: l.id, ...d, tied: false }
    else if (d.differ === best.differ) best.tied = true
  }
  return best
}

/**
 * The pre-selected loadout for a pending export: (a) the loadout whose last export differs in at most `gearDiffLimit`
 * of the compared slots, when no other is as near; (b) else the one loadout whose classes (and race, when both are known)
 * are the export's `/who`'s (or guessed classes'); (c) else a new loadout named after those classes, or "Loadout <n>".
 */
export function guessLoadout(state: LoadoutGearState, exp: PendingExport): LoadoutGuess {
  const near = nearest(state, exp)
  if (near !== null && !near.tied && near.of > 0 && near.differ <= gearDiffLimit(near.of)) return { kind: 'gear', id: near.id, differ: near.differ, of: near.of }
  const closest = near === null || near.tied ? {} : { closest: { id: near.id, differ: near.differ, of: near.of } }
  const who = exp.who
  if (who !== undefined) {
    const same = state.loadouts.filter((l) => l.classes.length > 0 && classKey(l.classes) === classKey(who.classes) && sameRace(l.race, who.race))
    if (same.length === 1) return { kind: 'who', id: same[0].id, ...closest }
  }
  const base = who === undefined ? `Loadout ${String(state.loadouts.length + 1)}` : classLabel(who.classes)
  let name = base
  for (let n = 2; state.loadouts.some((l) => l.name.toLowerCase() === name.toLowerCase()); n++) name = `${base} (${String(n)})`
  return { kind: 'new', name, ...closest }
}

/** The class detection's classes at `ts`: the combo interval covering it, every slot resolved, not flagged uncertain. */
export function guessedClassesAt(intervals: readonly ComboInterval[], ts: number): ClassAbbr[] | null {
  const interval = comboAt(intervals, ts)
  if (interval === null || interval.slots.length === 0 || loadoutUncertain(interval)) return null
  return interval.slots.every((s) => s.candidates.length === 1) ? resolvedClasses(interval) : null
}

/** The export with classes to judge by: its own `/who`, else the guessed classes (marked `guessed`, no race). */
export function withClasses(exp: PendingExport, intervals: readonly ComboInterval[]): PendingExport {
  if (exp.who !== undefined) return exp
  const classes = guessedClassesAt(intervals, exp.at)
  const who: WhoStated | undefined = classes === null ? undefined : { at: exp.at, classes, guessed: true }
  return who === undefined ? exp : { ...exp, who }
}

/**
 * The worn items (sockets aside) none of `classes` can wear, by the item's own class list; an item whose list is
 * unknown, `ALL`, or not a clean list of class codes is never named.
 */
export function unwearable(exp: GearSnapshot, classes: readonly string[], classesOf: (name: string) => readonly string[] | undefined): string[] {
  if (classes.length === 0) return []
  const out: string[] = []
  for (const s of exp.slots) {
    if (isSocketSlot(s.slot)) continue
    const can = classesOf(s.name)
    if (can !== undefined && can.length > 0 && !classes.some((c) => can.includes(c)) && !out.includes(s.name)) out.push(s.name)
  }
  return out
}
