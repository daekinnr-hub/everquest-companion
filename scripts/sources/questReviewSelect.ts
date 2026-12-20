/**
 * Which quest pages a review run takes, and in what batches (plan Q4 revised, D13, D18). PURE:
 * the date is passed in, never read from the clock, so a test stands on either side of
 * `KUNARK_LAUNCH`.
 *
 * A quest's review era: `later` when its banner is out even at Kunark (Velious, Luclin, the
 * revamps, Unknown); `kunark` when out at classic and in at Kunark (`{{Kunark Era}}`, Epics);
 * `nektropos` when it starts in Nektropos Castle's side zones; `classic` otherwise. The same
 * register the app's era rule reads (`planner/era.ts eraBadgeOverrides`, `sideExpansionOf`).
 */
import type { QuestEntry } from '../../src/shared/types'
import type { QuestDetail } from '../../src/shared/quests/types'
import { DEFAULT_EXPANSION_PREFS, currentEraAt, expansionById, expansionReleased } from '../../src/shared/expansions'
import { eraBadgeOverrides, eraRank, sideExpansionOf } from '../../src/shared/planner/era'
import type { NeedSignal } from './questReviewSignals'
import type { QuestReview } from './questReviewStore'
import { isHandOrLog } from './questReviewStore'

export type ReviewEra = 'classic' | 'nektropos' | 'kunark' | 'later'
export const ERA_ARGS = ['classic', 'nektropos', 'kunark', 'current'] as const

export function reviewEraOf(q: Pick<QuestEntry, 'eraTag' | 'startZone'>): ReviewEra {
  if (eraBadgeOverrides(q.eraTag, 'kunark')) return 'later'
  if (eraBadgeOverrides(q.eraTag, 'classic')) return 'kunark'
  if (q.startZone && sideExpansionOf(q.startZone)?.id === 'nektropos') return 'nektropos'
  return 'classic'
}

/** The review eras in play at `now` by the release registry (no player choice: the data is for everyone). */
export function erasAt(now: Date): ReviewEra[] {
  const out: ReviewEra[] = ['classic']
  const nek = expansionById('nektropos')
  if (nek && expansionReleased(nek, now)) out.push('nektropos')
  if (eraRank(currentEraAt(now, DEFAULT_EXPANSION_PREFS)) >= eraRank('kunark')) out.push('kunark')
  return out
}

/** `--era=`: one era, or `current` (the default) for every era in play at `now`. */
export function erasFor(arg: string | undefined, now: Date): ReviewEra[] {
  if (arg === undefined || arg === 'current') return erasAt(now)
  if ((ERA_ARGS as readonly string[]).includes(arg)) return [arg as ReviewEra]
  throw new Error(`--era must be one of ${ERA_ARGS.join('|')}, got ${arg}`)
}

/** Neediest first: no steps, partial steps, steps read from prose, then checklist steps. */
export function needRank(d: QuestDetail | undefined): number {
  if (!d?.steps?.length) return 0
  if ((d as { stepsPartial?: boolean }).stepsPartial === true) return 1
  return d.stepsFrom === 'walkthrough' ? 2 : 3
}

// ---- what to do with one page -----------------------------------------------------------------

/**
 * current: the stored review stands. recheck: an owner or log override whose page moved (listed,
 * never read again on its own). reuse: same revision, other rules: the stored reading is compared
 * again with no model. read: a reader subagent reads it. stamp: no need signal, a `rules` stamp.
 */
export type PagePlan = 'current' | 'recheck' | 'reuse' | 'read' | 'stamp'

export interface PlanInput {
  review: QuestReview | null
  rev: number
  hash: string
  signals: readonly NeedSignal[]
  /** named with `--pages=`: read even without a signal or with a current review */
  forced: boolean
}

export function planPage(p: PlanInput): PagePlan {
  const r = p.review
  if (r && isHandOrLog(r)) return r.pageRev === p.rev ? 'current' : 'recheck'
  if (r?.pageRev === p.rev) {
    if (r.rulesHash === p.hash && !p.forced) return 'current'
    // an AI override with no stored reading is compared as it stands (carriedRuling), never re-stamped away
    if ((r.reading || r.verdict === 'override') && !p.forced) return 'reuse'
  }
  return p.signals.length > 0 || p.forced ? 'read' : 'stamp'
}

// ---- audit pages ------------------------------------------------------------------------------

/** How many signal-free pages to audit: `--audit=N`, but no more than 10% of the pages selected (at least 5). */
export function auditSize(asked: number, selected: number): number {
  return Math.min(asked, Math.max(5, Math.ceil(selected / 10)))
}

function seedState(seed: string): number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  return h >>> 0
}

/** A shuffle that gives the same order for the same seed (mulberry32 over an FNV seed). */
export function seededShuffle<T>(list: readonly T[], seed: string): T[] {
  let s = seedState(seed)
  const rand = (): number => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// ---- batches ----------------------------------------------------------------------------------

export const BYTES_PER_TOKEN = 4
export const tokensOf = (bytes: number): number => Math.ceil(bytes / BYTES_PER_TOKEN)

export interface BatchItem {
  file: string
  page: string
  /** wikitext the work file carries (trimmed for a reader) */
  bytes: number
  /** the whole page's wikitext */
  fullBytes: number
  /** the work file itself: what the subagent reads */
  fileBytes: number
}

export interface Batch {
  n: number
  files: string[]
  pages: string[]
  wikitextBytes: number
  fullWikitextBytes: number
  fileBytes: number
  /** rough input tokens: the work files at 4 bytes a token */
  tokens: number
}

export interface BatchCaps {
  maxPages: number
  maxBytes: number
  /** Spread a small run over at least this many batches (one agent each, all at once), never more
   *  pages to a batch than `maxPages`. A delta's 8 pages went to ONE reader at `maxPages: 10` and it
   *  read them one after another for 8.7 minutes (2026-12-14); each page alone is read the same way. */
  spread?: number
}

// maxBytes 48,000 (was 120,000): a 111,005-byte batch hit the 128,000-token output cap on 2026-12-14 and lost
// a page's Write; thinking and output run about 1.2 tokens per wikitext byte (audit 2026-12-14, part E).
export const READER_CAPS: BatchCaps = { maxPages: 10, maxBytes: 48_000, spread: 8 }
export const JUDGE_CAPS: BatchCaps = { maxPages: 6, maxBytes: 120_000, spread: 6 }

/** In the given order: a batch closes at `maxPages` pages (fewer when `spread` asks for more batches)
 *  or `maxBytes` of wikitext; a bigger page goes alone. */
export function makeBatches(items: readonly BatchItem[], caps: BatchCaps): Batch[] {
  const out: Batch[] = []
  let cur: Batch | null = null
  const spread = Math.min(items.length, Math.max(1, caps.spread ?? 1))
  const perBatch = Math.max(1, Math.min(caps.maxPages, Math.ceil(items.length / spread)))
  for (const it of items) {
    if (!cur || cur.files.length >= perBatch || cur.wikitextBytes + it.bytes > caps.maxBytes) {
      cur = { n: out.length + 1, files: [], pages: [], wikitextBytes: 0, fullWikitextBytes: 0, fileBytes: 0, tokens: 0 }
      out.push(cur)
    }
    cur.files.push(it.file)
    cur.pages.push(it.page)
    cur.wikitextBytes += it.bytes
    cur.fullWikitextBytes += it.fullBytes
    cur.fileBytes += it.fileBytes
    cur.tokens = tokensOf(cur.fileBytes)
  }
  return out
}
