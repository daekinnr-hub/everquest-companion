// shared/crawlKills.ts — THE `crawlKills` MODULE'S SHAPE, and how many kills a Dungeon Crawl needs
// (owner, 2026-12-04: "Build out a kill tracker for DC (Dungeon Crawls) that shows how many kills
// out of how many required. Make sure that GUARD KILLS count. (Pets of NPCs killed don't count)").
//
// The engine folds the runs (`crawl_kills.rs`; which kills count is `crawl_kills_rules.rs`): you,
// your pet, the group and the entrance guards count, an NPC's pet never does. The game prints no
// progress, so the count a crawl needs is LEARNED: the count its completed runs most often finished
// at (ties to the lower), from the owner's measured runs below plus the player's own runs after
// them. A zone with neither is "? (learning)" until its first completion. Measured counts vary a
// little run to run (New Sebilis 4: 37 in 32 of 39, 36 to 39 seen), so the hover says the spread.
//
// Pure, relative imports; tests/crawlKills.test.mts.

import { afterKunarkLaunch } from './planner/statCaps'
import { sortByColumn, type ColumnSort } from './tableSort'
import type { Timeslice } from './timeslice'
import { fragmentTier } from './xpOverlay'
import { zoneAdmits } from './zoneScope'
import { zoneBaseName } from './zones'

export const CRAWL_KILLS_MODULE = 'crawlKills'

/** How the log showed the instance (`crawl_kills.rs`). */
export type CrawlEvidence = 'created' | 'invited' | 'group' | 'completion'

/** One counted kill of the live run (`crawl_kills.rs Kill`): for the 100% mark, shared/crawlMark.ts. */
export interface CrawlKill {
  t: number
  /** The slain name as printed. */
  n: string
  /** you, pet, group, guards or other. */
  c: string
}

/** One instance's count, as the engine publishes it. */
export interface CrawlRun {
  /** The zone line as printed: zone and tier (`New Sebilis Expedition 4 (Refined)`). */
  zone: string
  /** The `creating instance` notice's number, when the log printed one. */
  instance?: number
  evidence: CrawlEvidence
  startTs: number
  doneTs?: number
  /** Older archives lack both fields. Chest stacks are part of the total. */
  fragments?: Record<string, { total: number; chest: number }>
  awayMs?: number
  lastKillTs?: number
  /** `<You> has been removed from <Zone>.`: the instance is over for you (shared/instanceSlice.ts). */
  removedTs?: number
  count: number
  you: number
  pet: number
  group: number
  guards: number
  /** Killerless deaths and NPC killers that are no guard and not your charm. */
  other: number
  /** NPC pets slain by a friend: never counted. */
  petsExcluded: number
  /** Each counted kill, on the live run only (the copies in `runs` drop it). */
  kills?: CrawlKill[]
}

/** The newest run, and whether you stand in its instance now. */
export interface CrawlLiveRun extends CrawlRun {
  inside: boolean
}

export interface CrawlKillsSnap {
  live: CrawlLiveRun | null
  /** Completed runs, oldest first (`RUNS_CAP` 500). */
  runs: CrawlRun[]
}

export const EMPTY_CRAWL_KILLS: CrawlKillsSnap = { live: null, runs: [] }

/**
 * The owner's completed crawls, zone line -> the count each finished at -> how many runs. Folded by
 * the engine's own `crawlKills` over the owner's log and archives, 2026-08-12 to 2026-12-03
 * (MEASURED.md, "Dungeon Crawl kill counts"). A player's own runs before MEASURED_CRAWLS_THROUGH_MS
 * are not added again for these zones: for the owner they are these.
 */
export const MEASURED_CRAWLS: Readonly<Record<string, Readonly<Record<number, number>>>> = {
  'New Sebilis Expedition 4 (Refined)': { 36: 2, 37: 32, 38: 3, 39: 2 },
  'Kedge Keep': { 54: 1, 55: 4, 56: 1, 58: 2, 62: 2, 63: 3, 64: 1, 65: 2, 66: 2, 70: 1, 71: 1 },
  "Nagafen's Lair": { 59: 1, 60: 1 },
  'Nektropos Castle 4 (Refined)': { 149: 1 },
  'Permafrost Keep': { 119: 1 },
  'The Castle of Mistmoore 4 (Refined)': { 136: 1 },
  'The Lair of the Splitpaw': { 135: 1 },
  'The Plane of Fear': { 77: 1, 78: 5 },
  'The Plane of Fear 4 (Refined)': { 75: 2 },
  'The Plane of Hate': { 153: 1, 156: 1 },
  'The Plane of Hate 4 (Refined)': { 154: 1, 155: 3, 178: 1, 181: 1 },
  'The Plane of Sky': { 66: 1, 67: 1, 72: 1, 77: 1, 83: 1 },
  'The Ruins of Old Guk': { 136: 1 },
  'The Ruins of Old Guk 4 (Refined)': { 131: 1 },
  'The Ruins of Old Paineel': { 178: 1, 179: 2, 183: 1, 215: 1 },
  'The Ruins of Old Paineel 4 (Refined)': { 178: 1, 192: 1 }
}

/** The measurement's end: the last measured completion was 2026-12-03 07:45 UTC. */
export const MEASURED_CRAWLS_THROUGH_MS = Date.UTC(2026, 11, 4, 12)

/** How many kills a crawl needs, and what that rests on. */
export interface CrawlNeed {
  /** The count completed runs most often finished at; null while no run has finished. */
  required: number | null
  /** Completed runs it rests on. */
  runs: number
  min: number | null
  max: number | null
  /** The Kunark patch recounted this crawl and the need rests only on runs since launch. */
  recounted?: true
}

/**
 * Crawls whose needed count the Rulers of Kunark patch changed (zones as `crawlPlace` names them, every
 * tier). The 2026-12-08 notes: "Plane of Hate's Dungeon Crawl completes at a lower percentage of required
 * creature kills" (plans/2026-12-08-patch-check.md). The new count is not stated, so it is learned again:
 * from launch a run there rests only on runs finished from launch on, never the older measured ones.
 * Each zone now sets its own percentage; any other zone whose count is seen to move joins this list.
 */
export const CRAWLS_RECOUNTED_AT_KUNARK: ReadonlySet<string> = new Set(['The Plane of Hate'])

/** Does a run at `at` in `zone` count only runs finished on its own side of launch? */
function recountedAt(zone: string, at: number | undefined): 'before' | 'after' | null {
  if (at === undefined || !CRAWLS_RECOUNTED_AT_KUNARK.has(crawlPlace(zone).zone)) return null
  return afterKunarkLaunch(at) ? 'after' : 'before'
}

/** The completion counts known for one zone line: the measured ones and the player's own later. */
function countsFor(zone: string, runs: readonly CrawlRun[], at: number | undefined): Map<number, number> {
  const side = recountedAt(zone, at)
  // the measured counts predate launch: a run after it in a recounted crawl rests on post-launch runs only (history)
  const measured = side === 'after' ? undefined : MEASURED_CRAWLS[zone]
  const counts = new Map<number, number>()
  for (const [count, n] of Object.entries(measured ?? {})) counts.set(Number(count), n)
  for (const r of runs) {
    if (r.zone !== zone || r.doneTs === undefined) continue
    if (measured && r.doneTs < MEASURED_CRAWLS_THROUGH_MS) continue
    if (side !== null && (side === 'after') !== afterKunarkLaunch(r.doneTs)) continue
    counts.set(r.count, (counts.get(r.count) ?? 0) + 1)
  }
  return counts
}

/**
 * What a crawl in `zone` (a zone line) needs, from the measured runs and `runs` (completed). `at` is the
 * run's own time (its start, or its finish for a past run): in a crawl the Kunark patch recounted it
 * picks the runs of its own side of launch. Without it every run counts, as before.
 */
export function crawlNeed(zone: string, runs: readonly CrawlRun[], at?: number): CrawlNeed {
  const counts = countsFor(zone, runs, at)
  let required: number | null = null
  let best = 0
  let total = 0
  for (const [count, n] of counts) {
    total += n
    if (n > best || (n === best && required !== null && count < required)) {
      best = n
      required = count
    }
  }
  const keys = [...counts.keys()]
  return {
    required,
    runs: total,
    min: keys.length ? Math.min(...keys) : null,
    max: keys.length ? Math.max(...keys) : null,
    ...(recountedAt(zone, at) === 'after' ? { recounted: true as const } : {})
  }
}

const TIER_RE = /\s\d+\s*\(([A-Za-z]+)\)\s*$/

/** `New Sebilis Expedition 4 (Refined)` -> zone `New Sebilis Expedition`, tier `Refined`. A zone
 *  line with no tier is the Normal difficulty (an invite names it `0 (Normal)`); a `- Group` line
 *  says so. */
export function crawlPlace(zoneLine: string): { zone: string; tier: string; group: boolean } {
  const tier = TIER_RE.exec(zoneLine)?.[1] ?? 'Normal'
  return { zone: zoneBaseName(zoneLine), tier, group: /\s-\s*Group\b/i.test(zoneLine) }
}

/** `New Sebilis Expedition (Refined)`, `Kedge Keep (Normal, group)`. */
export function crawlTitle(zoneLine: string): string {
  const p = crawlPlace(zoneLine)
  return `${p.zone} (${p.tier}${p.group ? ', group' : ''})`
}

/** `7:14`, `1:02:09`: a run's time from its zone line to its completion. */
export function crawlDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h > 0 ? `${String(h)}:${String(m).padStart(2, '0')}:${ss}` : `${String(m)}:${ss}`
}

/** `23 / 37`, or `23 / ? (learning)` while the zone has no completed run. */
export function crawlFraction(count: number, need: CrawlNeed): string {
  return `${String(count)} / ${need.required === null ? '? (learning)' : String(need.required)}`
}

/** One labelled number of the hover's breakdown. */
export interface CrawlBreakdownRow {
  label: string
  n: number
}

/** You, your pet, the group and the guards always; other kills only when there were some; the
 *  NPC pets that were not counted last. */
export function crawlBreakdown(run: CrawlRun): CrawlBreakdownRow[] {
  const rows: CrawlBreakdownRow[] = [
    { label: 'You', n: run.you },
    { label: 'Your pet', n: run.pet },
    { label: 'Group', n: run.group },
    { label: 'Guards', n: run.guards }
  ]
  if (run.other > 0) rows.push({ label: 'Other', n: run.other })
  rows.push({ label: 'NPC pets (not counted)', n: run.petsExcluded })
  return rows
}

/** The breakdown as two short lines, for the overlay (which carries no hover): `You 35 · Your
 *  pet 0 · Group 0 · Guards 2`, then `NPC pets not counted: 1`. */
export function crawlBreakdownLines(run: CrawlRun): [string, string] {
  const counted = crawlBreakdown(run).slice(0, -1)
  return [counted.map((r) => `${r.label} ${String(r.n)}`).join(' · '), `NPC pets not counted: ${String(run.petsExcluded)}`]
}

/** The hover's last line: what the needed count rests on. */
export function crawlNeedNote(need: CrawlNeed): string {
  if (need.required === null) return need.recounted ? CRAWL_RECOUNTED_NOTE : 'No finished crawl here yet: the first one sets the count.'
  const runs = `${String(need.runs)} finished run${need.runs === 1 ? '' : 's'}${need.recounted ? ' since the Dec 8 patch' : ''}`
  if (need.min === need.max) return `Needs ${String(need.required)}: ${runs}.`
  return `Needs ${String(need.required)}: most often, over ${runs} (${String(need.min)} to ${String(need.max)} seen).`
}

interface CrawlGains {
  zoneMs: number | null
  fragments: number | null
  chest: number | null
  tiers: string
}

/** Stop the zone clock at completion and leave out visits to other zones during a run. */
function crawlGains(run: CrawlRun): CrawlGains {
  const zoneMs = run.doneTs === undefined || run.awayMs === undefined
    ? null
    : Math.max(0, run.doneTs - run.startTs - run.awayMs)
  if (!run.fragments) return { zoneMs, fragments: null, chest: null, tiers: '' }
  const tiers: string[] = []
  let fragments = 0
  let chest = 0
  for (const [item, counts] of Object.entries(run.fragments)) {
    fragments += counts.total
    chest += counts.chest
    tiers.push(`${String(counts.total)} ${fragmentTier(item)}`)
  }
  return { zoneMs, fragments, chest, tiers: tiers.join(' + ') }
}

function fragmentSummary(gains: CrawlGains): string | null {
  if (gains.fragments === null) return null
  const amount = gains.tiers || '0'
  const total = `${amount} fragment${gains.fragments === 1 ? '' : 's'}`
  if (!gains.chest) return total
  return gains.chest === gains.fragments ? `${total} from chest` : `${total} (${String(gains.chest)} from chest)`
}

/** The XP window's last complete run in this slice, separate from the session totals. */
export function lastCrawlReward(runs: readonly CrawlRun[], slice: Pick<Timeslice, 'range' | 'zoneKey' | 'zoneExactKey'>): string | null {
  for (let i = runs.length - 1; i >= 0; i--) {
    const run = runs[i]
    if (run.doneTs === undefined || run.startTs < slice.range.t0 || run.doneTs >= slice.range.t1) continue
    if (!zoneAdmits(run.zone, slice.zoneKey, slice.zoneExactKey)) continue
    const gains = crawlGains(run)
    if (gains.zoneMs === null || !gains.fragments) return null
    return `Last crawl · ${crawlDuration(gains.zoneMs)} in zone\n${fragmentSummary(gains)}`
  }
  return null
}

/** A recounted crawl (`CRAWLS_RECOUNTED_AT_KUNARK`) with no run finished since launch. */
export const CRAWL_RECOUNTED_NOTE = 'The Dec 8 patch lowered the kills this crawl needs: the first run finished since sets the count.'

/** What the overlay and the Overview line say about the newest run. */
export interface CrawlStatus {
  title: string
  /** `Dungeon Crawl: 23 / 37 kills`, `Dungeon Crawl done: 37 / 37 kills in 7:14`. */
  text: string
  count: number
  need: CrawlNeed
  done: boolean
  /** The finished run's time, zone line to completion (`7:14`); null while it runs. */
  took: string | null
  zoneTime: string | null
  reward: string | null
  inside: boolean
  breakdown: CrawlBreakdownRow[]
  /** The breakdown as the overlay's two lines (`crawlBreakdownLines`). */
  lines: [string, string]
  note: string
}

/** The newest run's status, or null when the log has shown no instance. */
export function crawlStatus(snap: CrawlKillsSnap): CrawlStatus | null {
  const live = snap.live
  if (!live) return null
  const need = crawlNeed(live.zone, snap.runs, live.startTs)
  const done = live.doneTs !== undefined
  const fraction = crawlFraction(live.count, need)
  const took = live.doneTs === undefined ? null : crawlDuration(live.doneTs - live.startTs)
  const gains = crawlGains(live)
  const text = took !== null ? `Dungeon Crawl done: ${fraction} kills in ${took}` : `Dungeon Crawl: ${fraction} kills`
  return {
    title: crawlTitle(live.zone),
    text,
    count: live.count,
    need,
    done,
    took,
    zoneTime: gains.zoneMs === null ? null : crawlDuration(gains.zoneMs),
    reward: done || gains.fragments ? fragmentSummary(gains) : null,
    inside: live.inside,
    breakdown: crawlBreakdown(live),
    lines: crawlBreakdownLines(live),
    note: crawlNeedNote(need)
  }
}

/** One completed run as the past-runs table shows it. */
export interface CrawlRunRow extends CrawlGains {
  key: string
  zone: string
  tier: string
  instance: number | null
  kills: number
  needed: number | null
  durationMs: number
  doneTs: number
}

/** Completed runs, newest first, each with the count its zone needs. */
export function crawlRunRows(runs: readonly CrawlRun[]): CrawlRunRow[] {
  const needs = new Map<string, number | null>()
  const rows: CrawlRunRow[] = []
  for (const r of runs) {
    if (r.doneTs === undefined) continue
    const side = `${r.zone}|${String(afterKunarkLaunch(r.doneTs))}`
    if (!needs.has(side)) needs.set(side, crawlNeed(r.zone, runs, r.doneTs).required)
    const p = crawlPlace(r.zone)
    rows.push({
      key: `${r.zone}|${String(r.doneTs)}`,
      zone: p.zone,
      tier: p.group ? `${p.tier}, group` : p.tier,
      instance: r.instance ?? null,
      kills: r.count,
      needed: needs.get(side) ?? null,
      durationMs: r.doneTs - r.startTs,
      ...crawlGains(r),
      doneTs: r.doneTs
    })
  }
  return rows.reverse()
}

export const CRAWL_RUN_SORT_KEYS = ['zone', 'tier', 'instance', 'kills', 'fragments', 'chest', 'zoneMs', 'durationMs', 'doneTs'] as const
export type CrawlRunSortKey = (typeof CRAWL_RUN_SORT_KEYS)[number]

/** The past-runs table's sort (`tableSort.ts` rule): one column, either way; ties newest first;
 *  no sort keeps the rows newest first. */
export function sortCrawlRunRows(rows: readonly CrawlRunRow[], sort: ColumnSort<CrawlRunSortKey> | null): CrawlRunRow[] {
  return sortByColumn(rows, sort, (r, key) => r[key], (r) => -r.doneTs)
}

/** A snapshot this module can read, or the empty one. */
export function asCrawlKillsSnap(state: unknown): CrawlKillsSnap {
  const s = state as Partial<CrawlKillsSnap> | null
  if (s === null || typeof s !== 'object' || !Array.isArray(s.runs)) return EMPTY_CRAWL_KILLS
  return { live: s.live ?? null, runs: s.runs }
}
