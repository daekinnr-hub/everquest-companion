// planner/planEraHidden.ts — HOW MANY ITEMS THE PLAN'S ERA RULES ALONE KEEP OUT OF THE ROUTE (owner, 2026-12-15: "we
// need to make sure nothing is ever hidden if we don't have a filter to bring it back"). The Plan tab says these
// counts on its blurb row, beside the Deity chip's (AGENTS.md "UI conventions"; `planDeityHidden.ts` is the shape).
//
// Two rules, both the tab's Era chip:
//   * CURRENT ERA (`progressionPlan.eraLegal`): only a positive in-era item is a target, so what is not out yet and
//     what no page dates are both left out. The chip's "Also show what is not out yet" row switches it off.
//   * THE ERA MENU (`PlanCorpora.leftOut`, and a witness in a zone of a release unticked there): what the player
//     unticked. The menu has no single switch to bring them back, so that count names the chip instead.
// Each counts what it ALONE keeps out: an item both refuse comes back by neither switch, so it is counted under neither.

import type { GearRow } from './gear'
import { eraView, eraViewOf } from '../eraView'
import { candidatePool, wearable, type PlanCandidate, type PlanCorpora, type PlanScope } from './progressionPlan'

/** How many items each era rule alone keeps out of the plan's pool. */
export interface PlanEraHidden {
  /** not out yet, or no page dates it (Current era; 0 while the chip lists what is not out yet) */
  notOut: number
  /** of a release unticked on the Era menu, or found only in its zones (0 while every box is ticked) */
  releases: number
}

export interface PlanEraAsk {
  /** the pool this scope builds now (`candidatePool`): its items are on the plan, so none is counted */
  pool: readonly PlanCandidate[]
  /**
   * the Era menu's gate with what is not out yet listed too (`leftOutHere` over `eraView(true, off)`): an item of an
   * unticked release AND one not out yet comes back with Current era off. Undefined while every box is ticked.
   */
  leftOutLater: ((row: GearRow) => boolean) | undefined
}

const NONE: PlanEraHidden = { notOut: 0, releases: 0 }

/**
 * The pool each rule switched off would add, built over only the items the plan leaves out now that the character
 * could wear and does not own (the rest never come back by an era switch), so the counts cost two small pools.
 */
export function planEraHidden(scope: PlanScope, corpora: PlanCorpora, ask: PlanEraAsk): PlanEraHidden {
  const view = eraViewOf(scope.eraOnly)
  if (view.later && view.off.size === 0) return NONE
  const shown = new Set(ask.pool.map((c) => c.row.key))
  const gear = corpora.gear.filter((r) => !shown.has(r.key) && !corpora.owned.has(r.key) && wearable(r, scope.classes, scope.deity ?? null))
  if (gear.length === 0) return NONE
  const notOut = view.later ? 0 : candidatePool({ ...scope, eraOnly: eraView(true, view.off) }, { ...corpora, gear, leftOut: ask.leftOutLater }).length
  const releases = view.off.size === 0 ? 0 : candidatePool({ ...scope, eraOnly: eraView(view.later) }, { ...corpora, gear, leftOut: undefined }).length
  return { notOut, releases }
}
