// moteCalcText.ts — the mote calculator's words, one copy for the Motes section (features/loot/motes) and its overlay
// (overlay/MoteOverlay.tsx). Pure (tests/moteCalc.test.mts).

import { BEYOND_HALF, MOTE_GRADES, type CalcStep, type MoteFamily, type MoteStep, type MoteTarget, type StepHeld, type VoidMote, type VoidStep } from './moteCalc'
import type { VoidHeld } from './moteCalcState'

const num = (n: number): string => n.toLocaleString('en-US')
export const plural = (n: number, word: string): string => `${num(n)} ${word}${n === 1 ? '' : 's'}`

export const FAMILY_WORD: Readonly<Record<MoteFamily, string>> = { m: 'mote', f: 'fragment' }
export const MOTE_KINDS: readonly { kind: MoteTarget; label: string }[] = [
  { kind: 'item', label: 'Item' },
  { kind: 'spell', label: 'Spell' },
  { kind: 'disc', label: 'Discipline' }
]

export const VOID_STEP = 'Void-Touched Potential'
export const BEYOND_STEP = 'Void Fragment of the Beyond'
export const VOID_NAME: Readonly<Record<VoidMote, string>> = { touched: VOID_STEP, beyond: BEYOND_STEP }
/** Both kinds, for a step either does whole; the Fragment's short name, so a row's line does not wrap. */
export const OR_VOID = `or 1 ${VOID_STEP} or Void Fragment`

/** `You have 3 and 2`, the Potentials first; '' when no export says. */
export function voidHeldText(v: VoidHeld): string {
  if (v.touched === null && v.beyond === null) return ''
  return `You have ${num(v.touched ?? 0)} and ${num(v.beyond ?? 0)}`
}

/** `9 Superior motes`, `1 Plain fragment`. */
export const gradeCount = (n: number, fam: MoteFamily, grade: number): string => plural(n, `${MOTE_GRADES[grade]} ${FAMILY_WORD[fam]}`)

/** What a step takes, in a few words. */
export function stepTakes(r: CalcStep, fam: MoteFamily): string {
  if (r.kind === 'mote') return gradeCount(r.count, fam, r.grade)
  if (r.kind === 'copies') return 'Spare copies'
  return `1 ${r.kind === 'void' ? VOID_NAME[r.by] : BEYOND_STEP}`
}

/** `+8 → +9`; half the +10 bar, `+10 → half`. */
export const stepName = (r: { from: number; half?: true }): string => `+${String(r.from)} → ${r.half === true ? 'half' : `+${String(r.from + 1)}`}`

/** `2 Major, 1 Greater`. */
export const gradeList = (list: readonly { grade: number; n: number }[]): string => list.map((u) => `${num(u.n)} ${MOTE_GRADES[u.grade]}`).join(', ')

/** What fills the first half of the +10 bar. */
export function halfNote(kind: MoteTarget, by: VoidMote | null): string {
  const bar = `+11 needs the +10 bar at ${num(BEYOND_HALF)} / ${num(2 * BEYOND_HALF)} first. Motes stop at +10.`
  if (kind !== 'item') return `${bar} Assumed to work as on an item.`
  return by === 'beyond' ? `${bar} Assumed: a Fragment fills it as a ${VOID_STEP} does.` : bar
}

/** What crosses to +11. `x`: an item's points on its +10 bar, 0 when it is not there yet. */
export function beyondNote(x: number): string {
  return x >= BEYOND_HALF ? 'The +10 bar is half full, so it is ready.' : 'Nothing else crosses to +11.'
}

/** What a void step stands in for: `or 51 Infinite`; the half bar says what it is for. */
export function voidNote(kind: MoteTarget, r: VoidStep, instead: { grade: number; n: number }[]): string {
  if (r.half === true) return halfNote(kind, r.by)
  return instead.length === 0 ? '' : `or ${gradeList(instead)}`
}

/** `They save 768 points: 29 Ascendant, 51 Infinite.`; '' for none. */
export function savingsText(s: { motes: number; points: number; takes: { grade: number; n: number }[] }): string {
  if (s.motes === 0) return ''
  return `${s.motes === 1 ? 'The void mote saves' : `The ${String(s.motes)} void motes save`} ${plural(s.points, 'point')}: ${gradeList(s.takes)}.`
}

/** `2 Void-Touched Potentials and 1 Void Fragment of the Beyond`; '' for none. */
export function voidCount(voids: number, beyonds: number): string {
  const frag = `${num(beyonds)} Void Fragment${beyonds === 1 ? '' : 's'} of the Beyond`
  return [...(voids > 0 ? [plural(voids, VOID_STEP)] : []), ...(beyonds > 0 ? [frag] : [])].join(' and ')
}

/** What the player's own motes do on a step, when it is more than handing over the ones shown: condensing first, other
 *  grades instead, and a need that differs because theirs leave more or less over. Empty when there is nothing to say. */
export function heldNotes(step: MoteStep, held: StepHeld): string[] {
  const out: string[] = []
  if (held.count !== step.count) {
    const why = held.count < step.count ? 'more is' : 'less is'
    out.push(held.count === 0 ? 'With yours it takes none: what is left over from the step before covers it.' : `With yours it takes ${num(held.count)}: ${why} left over from the step before.`)
  }
  if (held.condense.length > 0) out.push(`First condense ${held.condense.map((c) => `${num(c.n)} ${MOTE_GRADES[c.grade]} into ${num(c.made)} ${MOTE_GRADES[c.grade + 1]}`).join(', then ')}.`)
  if (held.use.some((u) => u.grade !== step.grade)) out.push(`Use ${gradeList(held.use)} of yours.`)
  return out
}
