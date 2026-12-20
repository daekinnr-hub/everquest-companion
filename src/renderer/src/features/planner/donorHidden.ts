// planner/donorHidden.ts — WHAT EACH OF THE EXALTATIONS LIST'S SWITCHABLE RULES KEEPS OFF (owner, 2026-12-15: "we
// need to make sure nothing is ever hidden if we don't have a filter to bring it back"). The donor list drops rows
// for five rules that each have a chip on the bar: what is not out yet (Current era), releases unticked on the Era
// chip, no equipment slot (Non-equippable), what you cannot use (Usable by me) and what helps none of the classes
// (Helps these classes). This counts what each one ALONE hides, for its "N hidden: <reason> · Show" line (AGENTS.md
// "UI conventions"), the same reading as `shared/planner/bisHidden.ts`: a row two rules refuse is counted under
// neither, because switching one off would not bring it back.
//
// `hiddenByView` (plannerData.ts) stays the empty list's sentence, which counts per toggle on purpose.

import type { ClassAbbr } from '@shared/classCombo'
import { eraView, eraViewOf } from '../../../../shared/eraView'
import {
  donorFilter,
  donorUnusable,
  eraHides,
  isNonEquippable,
  leftOutHere,
  servesClasses,
  type DonorFilters,
  type DonorRow,
  type DonorView
} from './plannerData'
import { itemFits, type ItemFocus } from './plannerPreset'

/** The list's whole question: the bar's filters (with the search text), the browse classes, the view, the item. */
export interface DonorAsk {
  filters: DonorFilters
  planClasses: readonly ClassAbbr[]
  view: DonorView
  /** the item the browser is narrowed to, or null */
  focus: ItemFocus | null
}

/** How many donors each switchable rule alone keeps off the list; 0 for a rule that is off. */
export interface DonorHidden {
  /** not out yet (the Current era switch, on) */
  notOut: number
  /** from releases unticked on the Era chip */
  releases: number
  /** no equipment slot (Non-equippable, off) */
  nonEquip: number
  /** this character cannot use (Usable by me, on) */
  unusable: number
  /** none of the classes can use the item once socketed (Helps these classes, on) */
  classes: number
}

export const NOTHING_HIDDEN_BY_RULE: DonorHidden = { notOut: 0, releases: 0, nonEquip: 0, unusable: 0, classes: 0 }

/**
 * Does the list show this donor: the browser's filter, then the item narrowing (R2's slot and class halves asked of
 * the item, `itemFits`). The one rule the list and the counts both read.
 */
export function donorShown(ask: DonorAsk): (d: DonorRow) => boolean {
  const pass = donorFilter(ask.filters, ask.planClasses, ask.view)
  const focus = ask.focus
  if (focus === null) return pass
  const wearer = ask.filters.trioOnly ? ask.planClasses : []
  return (d) => pass(d) && itemFits(d, focus, wearer)
}

interface Rule {
  key: keyof DonorHidden
  /** the rule refuses this row (cheap, so only those rows pay the full check) */
  hits: (d: DonorRow) => boolean
  /** the list with this rule switched off */
  off: (d: DonorRow) => boolean
}

/** The rules that are on, each with its own refusal and the list without it. */
function activeRules(ask: DonorAsk): Rule[] {
  const { filters, planClasses, view, focus } = ask
  const era = eraViewOf(view.eraOnly)
  const rules: Rule[] = []
  const without = (key: keyof DonorHidden, hits: Rule['hits'], next: DonorAsk): void => {
    rules.push({ key, hits, off: donorShown(next) })
  }
  if (!era.later) without('notOut', (d) => eraHides(d, true), { ...ask, view: { ...view, eraOnly: eraView(true, era.off) } })
  if (era.off.size > 0) without('releases', (d) => leftOutHere(d, era), { ...ask, view: { ...view, eraOnly: eraView(era.later) } })
  if (!view.nonEquip) without('nonEquip', isNonEquippable, { ...ask, view: { ...view, nonEquip: true } })
  if (view.hideUnusable === true) {
    without('unusable', (d) => donorUnusable(d, planClasses, view).length > 0, { ...ask, view: { ...view, hideUnusable: false } })
  }
  if (filters.trioOnly) {
    without('classes', (d) => focus !== null || !servesClasses(d, planClasses), { ...ask, filters: { ...filters, trioOnly: false } })
  }
  return rules
}

/** Rows the rest of the list would show, counted per rule. Only rows the list refuses are checked. */
export function donorHidden(rows: readonly DonorRow[], ask: DonorAsk): DonorHidden {
  const rules = activeRules(ask)
  if (rules.length === 0) return NOTHING_HIDDEN_BY_RULE
  const out: DonorHidden = { ...NOTHING_HIDDEN_BY_RULE }
  const shown = donorShown(ask)
  for (const d of rows) {
    // Another socket tab's rows are no rule's to bring back.
    if (d.socket !== ask.filters.socket) continue
    const hit = rules.filter((r) => r.hits(d))
    if (hit.length === 0 || shown(d)) continue
    for (const r of hit) if (r.off(d)) out[r.key]++
  }
  return out
}
