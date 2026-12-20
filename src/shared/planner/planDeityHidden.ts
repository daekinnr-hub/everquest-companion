// planner/planDeityHidden.ts — HOW MANY ITEMS THE DEITY RULE ALONE KEEPS OUT OF THE PLAN (owner, 2026-12-15: "we need to
// make sure nothing is ever hidden if we don't have a filter to bring it back"). The Plan tab's "Deity: X" chip says
// this count beside it (AGENTS.md "UI conventions").

import { deityFits } from './deity'
import { candidatePool, type PlanCorpora, type PlanScope } from './progressionPlan'

/**
 * The pool the rest of the scope would admit, built over only the rows naming deities this one does not follow (a few
 * hundred of the corpus), so the count costs a small pool. 0 while the deity is unknown (null) or the chip is off.
 */
export function planDeityHidden(scope: PlanScope, corpora: PlanCorpora): number {
  const deity = scope.deity ?? null
  if (deity === null) return 0
  const gear = corpora.gear.filter((r) => !deityFits(r.deities ?? [], deity))
  return gear.length === 0 ? 0 : candidatePool({ ...scope, deity: null }, { ...corpora, gear }).length
}
