// shared/levelingGuideHidden.ts — WHAT EACH OF THE LEVELING GUIDE'S RULES KEEPS OFF THE HEATMAP (owner, 2026-12-15:
// "we need to make sure nothing is ever hidden if we don't have a filter to bring it back"; AGENTS.md "UI conventions").
// The guide's zone rules (the Era menu, "Only zones with my wishlist drops", "Exclude raid instances") drop rows before
// any view, and its minimums and "Best only" drop cells; a zone left with no cell is off the heatmap. Each rule is a
// switch or a field on the tab, and this counts the ZONES each one alone keeps off, for the "N hidden: <reason> · Show"
// line beside it.
//
// HOW. A rule's count is the heatmap with that rule off, less the zones on it now: the guide is built again with the one
// rule switched off and everything else as picked, so a zone two rules refuse is counted under neither (switching one
// off would not bring it back), and a zone the other rules keep off anyway is not counted. A rule that is off, or a zone
// rule that refuses no row, costs nothing; a build is a millisecond or two over the developer's route.

import { EVERY_RELEASE } from './eraView'
import { buildGuide, MIN_DROPS, MIN_HOURS, MIN_LEVELS, type GuideData, type GuideOptions } from './levelingGuide'
import { filterGuideData, guideZoneKeep, type GuideZoneFilter } from './levelingGuideZones'

/** How many zones each rule alone keeps off the heatmap. */
export interface GuideHidden {
  /** of a release unticked in the Era menu */
  era: number
  /** no wished item drops there ("Only zones with my wishlist drops") */
  wish: number
  /** a raid boss's instance ("Exclude raid instances") */
  raid: number
  /** under the "Time in zone" minimum */
  minutes: number
  /** under the "Levels gained" minimum (Levels) */
  levels: number
  /** under the "Potential looted" minimum (Major Potential) */
  drops: number
  /** not the fastest in any range, nor 2nd or 3rd with those marked ("Best only") */
  bestOnly: number
}

export const NO_GUIDE_HIDDEN: GuideHidden = { era: 0, wish: 0, raid: 0, minutes: 0, levels: 0, drops: 0, bestOnly: 0 }

export interface GuideHiddenInput {
  /** the source's rows, before the zone rules */
  source: GuideData
  /** `source` through `filter`: the rows the heatmap is built from */
  data: GuideData
  filter: GuideZoneFilter
  options: GuideOptions
  /** the zones on the heatmap now (the table's, and a run's) */
  listed: ReadonlySet<string>
}

type Rule = keyof GuideHidden

/** Some printed zone in the rows that the filter refuses and `off` keeps: only then can the rule hide one. */
function refusesAny(source: GuideData, filter: GuideZoneFilter, off: GuideZoneFilter): boolean {
  const keep = guideZoneKeep(filter)
  const keepOff = guideZoneKeep(off)
  for (const rows of [source.levels, source.gold, source.motes]) {
    for (const r of rows) if (!keep(r[0]) && keepOff(r[0])) return true
  }
  return false
}

/** The zone rules that are on, each with the filter it is off in. */
function zoneRules(f: GuideZoneFilter): [Rule, GuideZoneFilter][] {
  const out: [Rule, GuideZoneFilter][] = []
  if (f.era !== undefined && f.era.off.size > 0) out.push(['era', { ...f, era: EVERY_RELEASE }])
  if (f.wishOnly) out.push(['wish', { ...f, wishOnly: false }])
  if (f.excludeRaid === true) out.push(['raid', { ...f, excludeRaid: false }])
  return out
}

/** The minimums and Best only that are on, each with the options it is off in ("any" is off). */
function cellRules(o: GuideOptions): [Rule, GuideOptions][] {
  const out: [Rule, GuideOptions][] = []
  if ((o.minHours ?? MIN_HOURS) > 0) out.push(['minutes', { ...o, minHours: 0 }])
  if (o.view === 'levels' && (o.minLevels ?? MIN_LEVELS) > 0) out.push(['levels', { ...o, minLevels: 0 }])
  if (o.view === 'potential' && (o.minDrops ?? MIN_DROPS) > 0) out.push(['drops', { ...o, minDrops: 0 }])
  if (o.bestOnly === true) out.push(['bestOnly', { ...o, bestOnly: false }])
  return out
}

/** Zones on the heatmap built from `data` under `o` that are not on it now. */
function freed(data: GuideData, o: GuideOptions, listed: ReadonlySet<string>): number {
  let n = 0
  for (const zone of buildGuide(data, o).zones) if (!listed.has(zone)) n++
  return n
}

/** How many zones each rule alone keeps off the heatmap: the guide with that one rule off, less what is listed now. */
export function guideHidden({ source, data, filter, options, listed }: GuideHiddenInput): GuideHidden {
  const out = { ...NO_GUIDE_HIDDEN }
  for (const [rule, off] of zoneRules(filter)) {
    if (refusesAny(source, filter, off)) out[rule] = freed(filterGuideData(source, off), options, listed)
  }
  for (const [rule, off] of cellRules(options)) out[rule] = freed(data, off, listed)
  return out
}
