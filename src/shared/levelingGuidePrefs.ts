// shared/levelingGuidePrefs.ts — the Leveling guide's settings kept the same objects across a change
// that does not touch them (owner, 2026-11-29: "it's also VERY SLOW to change between level, gold,
// and motes like 700ms to 1200ms slow"). Every pick rewrites the whole settings JSON
// (useGuidePrefs), and reading it back made a fresh `climbRanks`, `next` and `hidden` each time, so
// the player's whole log was folded into guide rows again (`guideFromLog`, keyed on the climbs,
// which are keyed on `climbRanks`) on a switch that changes none of them. Pure.

import {
  DEFAULT_GUIDE_PREFS,
  GROUP_BYS,
  GUIDE_PICKS,
  GUIDE_SOURCES,
  GUIDE_VIEWS,
  JOURNEY_TIMES,
  LEVEL_RATES,
  MAX_CLIMB_RANK,
  MIN_DROPS_CHOICES,
  MIN_LEVELS_CHOICES,
  MIN_MINUTES_CHOICES,
  type GuidePrefs,
  type NextClimb
} from './levelingGuide'
import { RATE_MODES, SINCE_CHOICES } from './levelingGuideRate'

const same = <T>(a: T, b: T): T => (a === b || JSON.stringify(a) === JSON.stringify(b) ? a : b)

/**
 * `next` with every list or record that reads the same as in `prev` taken from `prev`, so a memo
 * keyed on it holds; `prev` itself when nothing changed at all.
 */
export function sharePrefParts(prev: GuidePrefs | null, next: GuidePrefs): GuidePrefs {
  if (prev === null) return next
  const out: GuidePrefs = {
    ...next,
    hidden: same(prev.hidden, next.hidden),
    climbRanks: same(prev.climbRanks, next.climbRanks),
    next: same(prev.next, next.next),
    runStarts: same(prev.runStarts, next.runStarts)
  }
  return (Object.keys(out) as (keyof GuidePrefs)[]).every((k) => out[k] === prev[k]) ? prev : out
}

// ---- reading the stored JSON (moved here from levelingGuide.ts, 2026-12-06, with the run's settings) ----

const str = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 80) : '')

function readRanks(v: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (v === null || typeof v !== 'object') return out
  for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
    if (typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MAX_CLIMB_RANK) out[k.slice(0, 32)] = n
  }
  return out
}

function readNext(v: unknown): NextClimb {
  const o = (v !== null && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const c = Array.isArray(o.classes) ? (o.classes as unknown[]) : []
  return { race: str(o.race), classes: [str(c[0]), str(c[1]), str(c[2])] }
}

/** Hand-started runs kept: the newest by start time, so a new run is never the one cut (review of 0.1.66). */
const RUN_STARTS_MAX = 50

function readStarts(v: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (v === null || typeof v !== 'object') return out
  const valid = Object.entries(v as Record<string, unknown>).filter(
    (e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1]) && e[1] > 0
  )
  // oldest first into `out`, so the newest wins a key two long names cut to the same 120 characters
  for (const [k, ts] of valid.sort((a, b) => b[1] - a[1]).slice(0, RUN_STARTS_MAX).reverse()) out[k.slice(0, 120)] = ts
  return out
}

function oneOf<T>(v: unknown, list: readonly T[], dflt: T): T {
  return list.includes(v as T) ? (v as T) : dflt
}

/** Stored JSON to settings; a field that does not read takes its default. */
export function sanitizeGuidePrefs(raw: unknown): GuidePrefs {
  const o = (raw !== null && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const d = DEFAULT_GUIDE_PREFS
  return {
    view: oneOf(o.view, GUIDE_VIEWS, d.view),
    pick: oneOf(o.pick, GUIDE_PICKS, d.pick),
    by: oneOf(o.by, GROUP_BYS, d.by),
    kept: typeof o.kept === 'boolean' ? o.kept : d.kept,
    source: oneOf(o.source, GUIDE_SOURCES, d.source),
    rate: oneOf(o.rate, LEVEL_RATES, d.rate),
    minMinutes: oneOf(o.minMinutes, MIN_MINUTES_CHOICES, d.minMinutes),
    minLevels: oneOf(o.minLevels, MIN_LEVELS_CHOICES, d.minLevels),
    minDrops: oneOf(o.minDrops, MIN_DROPS_CHOICES, d.minDrops),
    col: typeof o.col === 'string' ? o.col : null,
    hidden: Array.isArray(o.hidden) ? (o.hidden as unknown[]).map(str).filter((z) => z !== '').slice(0, 200) : [],
    wishOnly: o.wishOnly === true,
    merge: o.merge === true,
    excludeRaid: o.excludeRaid === true,
    climbRanks: readRanks(o.climbRanks),
    next: readNext(o.next),
    bestOnly: o.bestOnly === true,
    alternates: o.alternates === true,
    rateMode: oneOf(o.rateMode, RATE_MODES, d.rateMode),
    since: oneOf(o.since, SINCE_CHOICES, d.since),
    journey: o.journey === true,
    timeMode: oneOf(o.timeMode, JOURNEY_TIMES, d.timeMode),
    runStarts: readStarts(o.runStarts)
  }
}
