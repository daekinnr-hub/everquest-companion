// zoneLevelTableBuild.ts - the dev-time half of the Where to level table (zoneLevelTable.ts): the
// derived dots and the ZEM choice, the two rules `scripts/gen-zone-level-table.mts` bakes. Pure and
// node-tested; nothing in the app calls it at runtime (owner, 2026-12-09: computed at dev time).

import { EFFICIENT_TARGETS, huntTargets, type LevelDot, type TableSpan, type ZemSource } from './zoneLevelTable'

/** The level steps a dot is drawn at: 1, then every 5 to the cap (the wiki's own columns). */
export function levelSteps(cap: number): number[] {
  const out = [1]
  for (let l = 5; l <= cap; l += 5) out.push(l)
  return out
}

/** How far above a step a red-only zone still reads "not recommended" rather than empty. */
const RED_REACH = 8
/** How far outside the wiki's range a derived dot may still read "efficient". */
const WIKI_REACH = 5

/**
 * A dot derived from the zone's counted mob levels at one step, for a zone whose wiki row marks no column.
 * HUNT TARGETS, NOT THE WHOLE ZONE (owner, 2026-12-09: "you don't have to kill ALL mobs in a zone"): the
 * dot reads how many mobs con light blue to yellow at the step, never what share of the zone does:
 *   * EFFICIENT_TARGETS (4) or more: efficient; 1 to 3: possible but slow;
 *   * none, every mob red, the lowest within RED_REACH levels: possible, not recommended;
 *   * otherwise (nothing there, or only gray and green): empty;
 *   * more than WIKI_REACH levels outside every span of the wiki's range (a zone with a range and no
 *     marks): at most possible but slow (High Keep is 20-30; its 40s nobles are no level 45 zone);
 *   * "only for specific reasons" is the wiki's judgement and is never derived.
 */
export function deriveDot(step: number, levels: readonly number[], spans: readonly TableSpan[] = [], cap = 55): LevelDot | null {
  if (levels.length === 0) return null
  const t = huntTargets(levels, step)
  const nearWiki = spans.length === 0 || spans.some((s) => step >= s.min - WIKI_REACH && step <= (s.max ?? cap) + WIKI_REACH)
  if (t.good >= EFFICIENT_TARGETS && nearWiki) return 'efficient'
  if (t.good >= 1) return 'inefficient'
  if (t.red > 0 && t.low === 0 && levels[0] <= step + RED_REACH) return 'notRecommended'
  return null
}

export interface ZemInputs {
  /** the zone page's ZEM percent (75 = 100%); absent when the page states none */
  wikiPct?: number
  /** a ratio to the anchor zone measured from the logs, proven or not */
  measured?: { relative: number; proven: boolean }
  /** the anchor zone's wiki percent the ratios scale to */
  anchorPct: number
  /** the average of the wiki's percents */
  averagePct: number
}

/** The ZEM a row ranks by: proven, then measured, then the wiki's, then the flagged average. */
export function resolveZem(x: ZemInputs): { pct: number; source: ZemSource; wikiPct?: number } {
  const wiki = x.wikiPct === undefined ? {} : { wikiPct: x.wikiPct }
  if (x.measured !== undefined) {
    return { pct: Math.round(x.measured.relative * x.anchorPct), source: x.measured.proven ? 'proven' : 'measured', ...wiki }
  }
  if (x.wikiPct !== undefined) return { pct: x.wikiPct, source: 'wiki' }
  return { pct: x.averagePct, source: 'est' }
}
