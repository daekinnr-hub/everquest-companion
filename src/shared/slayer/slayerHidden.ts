// slayerHidden.ts — WHAT EACH OF THE SLAYER PLAN'S RULES KEEPS OFF ITS ZONE LIST (owner, 2026-12-15: "we need to make
// sure nothing is ever hidden if we don't have a filter to bring it back"; AGENTS.md "UI conventions"). The plan leaves
// out mobs above "Mobs up to level", mobs that cost faction ("No faction hits"), what is not out yet (the Era chip's
// "Also show what is not out yet" row) and the releases unticked in the Era chip (`keptMob`, `keptPlaces`); a zone with
// no mob left is not listed. This counts the ZONES each rule alone keeps off, for the "N hidden: <reason> · Show" line.
//
// HOW. The zones the plan lists with one rule off, everything else as picked, less the zones it lists now: a zone two
// rules refuse is counted under neither, because switching one off would not bring it back. Only the mobs that count
// toward a picked counter are read, through the plan's own predicates, so the count cannot drift from the list.

import { eraView } from '../eraView'
import { countsToward, keptMob, keptPlaces, type PlanOptions, type SlayerMob, type SlayerTarget } from './slayerPlan'

/** How many zones each rule alone keeps off the list. */
export interface SlayerHidden {
  /** every counting mob there is above "Mobs up to level" */
  level: number
  /** every counting mob there lowers a faction ("No faction hits") */
  faction: number
  /** not out yet (the Era chip's last row) */
  notOut: number
  /** of a release unticked in the Era chip */
  releases: number
}

export const NO_SLAYER_HIDDEN: SlayerHidden = { level: 0, faction: 0, notOut: 0, releases: 0 }

/** The rules that are on, each with the options it is off in. */
function rulesOn(opts: PlanOptions): [keyof SlayerHidden, PlanOptions][] {
  const out: [keyof SlayerHidden, PlanOptions][] = []
  if (opts.maxLevel !== null) out.push(['level', { ...opts, maxLevel: null }])
  if (opts.noFactionHits) out.push(['faction', { ...opts, noFactionHits: false }])
  if (!opts.outOfEra) out.push(['notOut', { ...opts, outOfEra: true, ...(opts.era === undefined ? {} : { era: eraView(true, opts.era.off) }) }])
  if (opts.era !== undefined && opts.era.off.size > 0) out.push(['releases', { ...opts, era: eraView(opts.era.later) }])
  return out
}

/** Adds the zones the options list this mob in. */
function addZones(into: Set<string>, mob: SlayerMob, opts: PlanOptions): void {
  if (!keptMob(mob, opts)) return
  for (const place of keptPlaces(mob, opts)) into.add(place.key)
}

/** How many zones each rule alone keeps off the plan's list for these counters. */
export function slayerHidden(mobs: readonly SlayerMob[], targets: readonly SlayerTarget[], opts: PlanOptions): SlayerHidden {
  const out = { ...NO_SLAYER_HIDDEN }
  const rules = rulesOn(opts)
  if (rules.length === 0 || targets.length === 0) return out
  const counts = countsToward(targets)
  const now = new Set<string>()
  const freed = rules.map(() => new Set<string>())
  for (const mob of mobs) {
    if (!counts(mob)) continue
    addZones(now, mob, opts)
    rules.forEach(([, off], i) => {
      addZones(freed[i], mob, off)
    })
  }
  rules.forEach(([rule], i) => {
    for (const key of freed[i]) if (!now.has(key)) out[rule]++
  })
  return out
}
