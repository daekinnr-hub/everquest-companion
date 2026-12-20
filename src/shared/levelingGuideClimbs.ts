// shared/levelingGuideClimbs.ts — the Leveling guide's climbs, next climb and crawls from the
// player's own log (owner, 2026-11-28, Part B2; requirements/leveling-zones.md). Pure.
//
// THE PENALTY RULE is reincarnationPenalty.ts (owner, 2026-12-05): +10% XP needed per reincarnation
// of the loadout's most reincarnated race or class, never the character's total, capped at +300%,
// and only up to the level it was reincarnated from. A climb's loadout is the race and classes its
// reincarnation named; the log does not say when the player leveled another loadout inside it, so
// the player may override a climb (a never-reincarnated race and classes is +0%).

import type { ProgressionSnap } from './progressionTypes'
import type { AASpendEvent, LevelEvent, LootEvent } from './types'
import type { CrawlRow, NextClimb } from './levelingGuide'
import { climbKey, lastAtOrBefore, levelLookup, levelSpans, PRE_CLIMB } from './levelingGuideLog'
import { measureClimbs, type ClimbMeasure } from './levelingGuideMeasure'
import { stayIndexAt } from './progressionAt'
import { reincarnationClimbs, reincarnations, type ClimbStatus } from './reincarnationClimbs'
import { climbRankAt, memberCounts, penaltyBook, penaltyLevelsText, penaltyText, reincarnationMultiplier, type PenaltyLoadout, type PenaltyMember } from './reincarnationPenalty'
import { AA_EFFECT_DEFS } from './aaEffectTable'
import { levelCapOn } from './planner/statCaps'
import { TOKEN_JOIN_MS, tokenZoneOf } from './levelingGuideToken'

const namesAfter = (prefix: string): string[] =>
  Object.keys(AA_EFFECT_DEFS)
    .filter((k) => k.startsWith(prefix))
    .map((k) => k.slice(prefix.length))
    .sort((a, b) => a.localeCompare(b))

/** The races and classes a reincarnation can name, as the AA lines spell them. */
export const GUIDE_RACES: readonly string[] = namesAfter('Race Reincarnation: ')
export const GUIDE_CLASSES: readonly string[] = namesAfter('Class Reincarnation: ')

export interface GuideClimb {
  key: string
  /** the reincarnation that started it; null for the time before the first one in the log */
  ts: number | null
  race: string | null
  classes: string[]
  status: ClimbStatus | 'before'
  /** the level last dinged in it */
  level: number
  /** its first ding to the cap; for the time before the first reincarnation, the last ding to the
   *  cap in it. Each ding is judged by the cap on its own day (50, 55 from Rulers of Kunark). */
  reachedTs: number | null
  /** the reincarnations its penalty counts: the override, else the detected count */
  rank: number
  /** the detected count: the highest among the race and classes its reincarnation named
   *  (reincarnationPenalty.ts), at the climb's lowest levels */
  defaultRank: number
  /** what the detected count rests on, in words */
  basis: string
  /** the player overrode the detected count */
  edited: boolean
  /** XP per kill against the time before the first reincarnation and the earlier climbs at their
   *  known penalty (`levelingGuideMeasure`); null for that row itself and when the snapshot has no
   *  per-kill columns */
  measured: ClimbMeasure | null
  /** the measured factor as a count of reincarnations, through the reference row's rank */
  measuredRank: number | null
}

export interface ClimbInput {
  levels: readonly LevelEvent[]
  spends: readonly AASpendEvent[]
  snap: ProgressionSnap
}

/**
 * THE DETECTED PENALTY, from the log's reincarnation lines only. A climb's loadout is the race and
 * three classes its own reincarnation lines name, each line stating the rank (the count) it reached,
 * so the rule (reincarnationPenalty.ts) reads straight off them: 10% x the highest count among
 * them, for the levels up to the one they were reincarnated from. The stated ranks count
 * reincarnations older than the log.
 *
 * The words say whose count it is, the others' counts when they differ, and the levels it covers
 * (Malkil, 2026-12-05: "Froglok, Ranger, Wizard, Magician" read +40% from his 4th reincarnation, where
 * Ranger's 3rd is the count: +30%, as his XP per kill measured).
 */
function detectedBasis(members: readonly PenaltyMember[], levels: string): string {
  const counted = members.filter(memberCounts)
  if (counted.length === 0) return `reincarnation lines name no race or class; ${levels}`
  const top = Math.max(...counted.map((m) => m.count))
  const names = (ms: readonly PenaltyMember[]): string => ms.map((m) => m.name).join(', ')
  const times = top === 1 ? 'once' : `${String(top)} times`
  const who = members.every((m) => m.count === top)
    ? `${names(members)} each reincarnated ${times}`
    : `${names(counted.filter((m) => m.count === top))} reincarnated ${times}, the highest in this loadout (${members.map((m) => `${m.name} ${String(m.count)}`).join(', ')})`
  return `${who}; ${levels}`
}

function beforeBasis(done: number, firstRank: number | null | undefined): string {
  if (firstRank === undefined) return 'no reincarnation in the log'
  if (done === 0) return "no reincarnation before the log's first one"
  return `${String(done)} reincarnation${done === 1 ? '' : 's'} before the log's first one, from the rank its lines state (${String(firstRank)})`
}

/** The last ding to the cap, each judged by the cap on its own day (`levelCapOn` of the ding,
 *  as `reincarnationClimbs.capAt`): a 50 ding before Rulers of Kunark reached the cap, one after it did not. */
const lastAtCap = (dings: readonly LevelEvent[]): number | null =>
  dings.reduce<number | null>((t, d) => (d.level >= levelCapOn(d.ts) && (t === null || d.ts > t) ? d.ts : t), null)

/** One row per reincarnation climb, newest first, then the time before the first one. */
export function guideClimbs(input: ClimbInput, edits: Readonly<Record<string, number>>): GuideClimb[] {
  const found = reincarnations(input.levels, input.spends).sort((a, b) => a.ts - b.ts)
  const book = penaltyBook(found)
  const row = (o: Omit<GuideClimb, 'rank' | 'edited' | 'measuredRank'>): GuideClimb => {
    const edit = edits[o.key]
    return { ...o, rank: edit ?? o.defaultRank, edited: edit !== undefined && edit !== o.defaultRank, measuredRank: null }
  }
  const starts = found.map((r) => r.ts)
  // The reference is the time before the first reincarnation, at its own rank (detected or edited),
  // and each earlier climb at its measured, edited or detected rank, cut at a kill's level (R2).
  const refRank = edits[PRE_CLIMB] ?? book.before
  const levelAt = levelLookup(levelSpans(input.levels, starts, input.snap))
  const rankAt = (i: number, level: number, measured?: number): number => climbRankAt(book, i, level, measured ?? edits[climbKey(starts[i] ?? null)])
  const measured = measureClimbs(input.snap, starts, levelAt, { refMultiplier: reincarnationMultiplier(refRank), rankAt })
  const out = reincarnationClimbs(input).map((c) => {
    const i = found.findIndex((r) => r.ts === c.ts)
    const n = book.rank(i)
    // the race first, then the classes as the log listed them
    const members = book.members(i).sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'Race' ? -1 : 1))
    return row({
      key: climbKey(c.ts),
      ts: c.ts,
      race: c.race,
      classes: c.classes,
      status: c.status,
      level: c.level,
      reachedTs: c.reachedTs,
      defaultRank: n,
      basis: detectedBasis(members, penaltyLevelsText((level) => book.rank(i, level), c.target)),
      measured: measured.get(c.ts) ?? null
    })
  })
  const first = found[0]
  const before = input.levels.filter((d) => first === undefined || d.ts < first.ts)
  if (before.length > 0) {
    const level = before.reduce((a, d) => (d.ts > a.ts ? d : a)).level
    const n = book.before
    out.push(
      row({ key: PRE_CLIMB, ts: null, race: null, classes: [], status: 'before', level, reachedTs: lastAtCap(before), defaultRank: n, basis: beforeBasis(n, first?.rank), measured: null })
    )
  }
  return out.map((r) => {
    const f = r.measured?.factor
    return f === undefined || f === null ? r : { ...r, measuredRank: Math.round((f - 1) * 10) }
  })
}

/** The ranks to feed the base rate: only the edits that differ from the rule. */
export function climbEdits(climbs: readonly GuideClimb[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const c of climbs) if (c.edited) out[c.key] = c.rank
  return out
}

// the penalty in words: reincarnationPenalty.ts
export { penaltyText }

// ---- the next climb ---------------------------------------------------------------------------

export interface Reincarnated {
  /** each race the log shows reincarnated, with its count (the stated ranks count older ones) */
  races: ReadonlyMap<string, number>
  /** each class, likewise */
  classes: ReadonlyMap<string, number>
  /** a loadout's penalty count now, at a ding to `level` (reincarnationPenalty.ts) */
  rankOf: (next: PenaltyLoadout, level?: number) => number
}

export function reincarnatedSoFar(input: ClimbInput): Reincarnated {
  const book = penaltyBook(reincarnations(input.levels, input.spends).sort((a, b) => a.ts - b.ts))
  return { races: book.now.races, classes: book.now.classes, rankOf: book.loadout }
}

/** The next climb's penalty: 10% x its most reincarnated race or class, at its lowest levels. */
export function nextClimbRank(next: NextClimb, so: Reincarnated): number {
  return so.rankOf(next)
}

/** The next climb's multiplier at a ding to `level`: none past the level its race and classes were
 *  reincarnated from. */
export function nextClimbMultiplier(next: NextClimb, so: Reincarnated): (level: number) => number {
  return (level) => reincarnationMultiplier(so.rankOf(next, level))
}

// ---- the player's crawls ----------------------------------------------------------------------


export interface PlayerCrawls {
  rows: CrawlRow[]
  /** read from the completion lines (engine since 2026-11-28), not from Reward Chest loot */
  exact: boolean
  runs: number
  /** completions a token task update joined: they counted toward a token */
  counted: number
  /** completions while a token was already held: they counted for nothing */
  held: number
  /** tokens handed over */
  tokens: number
  /** the zones (token-list spelling) of the crawls the token task counted since the newest token handed over, in order:
   *  the running task's progress */
  toward: string[]
  /** the newest token task line is a token handed over or an "already have a token" refusal: a token is held */
  holding: boolean
}

/** A zone stay's index and name for an instant, or null outside every band. */
function stayAt(snap: ProgressionSnap, ts: number): { i: number; zone: string } | null {
  const i = stayIndexAt(snap, ts)
  return i < 0 ? null : { i, zone: snap.zoneName[i] ?? '' }
}

/** The newest token handed over (-Infinity when none), and whether the newest token task line of any kind says a token
 *  is held (`given` or the `held` refusal). Lines in one second keep their log order: the later one is newer. */
function tokenTaskEdges(tokenTs: readonly number[], steps: readonly string[]): { given: number; holding: boolean } {
  let given = -Infinity
  let newest = -1
  tokenTs.forEach((t, k) => {
    if (steps[k] === 'given') given = Math.max(given, t)
    if (newest < 0 || t >= tokenTs[newest]) newest = k
  })
  return { given, holding: newest >= 0 && (steps[newest] === 'given' || steps[newest] === 'held') }
}

/**
 * The player's Dungeon Crawls: each completion line, timed from entering its zone; a task update
 * in the same second marks it counted toward a token, a "you already have a token" line marks it
 * held. A snapshot folded before the completion column falls back to `crawlsFromLog`.
 */
export function playerCrawls(snap: ProgressionSnap, loot: readonly LootEvent[]): PlayerCrawls {
  const crawls = snap.crawlTs
  if (crawls === undefined) {
    const rows = crawlsFromLog(snap, loot)
    return { rows, exact: false, runs: rows.reduce((a, r) => a + r[1], 0), counted: 0, held: 0, tokens: 0, toward: [], holding: false }
  }
  const tokenTs = snap.tokenTs ?? []
  const steps = snap.tokenStep ?? []
  const near = (ts: number, step: string): boolean => tokenTs.some((t, k) => steps[k] === step && Math.abs(t - ts) <= TOKEN_JOIN_MS)
  const runs = new Map<string, [number, number]>()
  let counted = 0
  let held = 0
  const { given, holding } = tokenTaskEdges(tokenTs, steps)
  const toward: string[] = []
  for (const ts of crawls) {
    const stay = stayAt(snap, ts)
    if (near(ts, 'updated')) {
      counted++
      // the crawl that earns the token completes in the token's own second: it closes that task, not the next one
      if (ts > given + TOKEN_JOIN_MS && stay !== null) toward.push(tokenZoneOf(stay.zone))
    } else if (near(ts, 'held')) held++
    if (stay === null) continue
    const r = runs.get(stay.zone) ?? [0, 0]
    runs.set(stay.zone, [r[0] + 1, r[1] + (ts - (snap.zoneStart[stay.i] ?? ts)) / 60_000])
  }
  return {
    rows: [...runs].map(([zone, [n, minutes]]): CrawlRow => [zone, n, minutes / n]),
    exact: true,
    runs: crawls.length,
    counted,
    held,
    tokens: steps.filter((s) => s === 'given').length,
    toward,
    holding
  }
}

/**
 * The fallback for a snapshot folded before the completion column (an older archive): a crawl
 * pays out of a `Reward Chest`, so the first chest loot in a zone stay is one completed run, timed
 * from entering the zone. A PROXY: a run whose chest was not looted is missed, and re-entering
 * mid-run shortens it.
 */
export function crawlsFromLog(snap: ProgressionSnap, loot: readonly LootEvent[]): CrawlRow[] {
  const seen = new Set<number>()
  const runs = new Map<string, [number, number]>()
  for (const ev of loot) {
    if (ev.source !== 'Reward Chest') continue
    const i = lastAtOrBefore(snap.zoneStart, ev.ts)
    const end = snap.zoneEnd[i] || Infinity
    if (i < 0 || ev.ts >= end || seen.has(i)) continue
    seen.add(i)
    const zone = snap.zoneName[i] ?? ''
    const r = runs.get(zone) ?? [0, 0]
    runs.set(zone, [r[0] + 1, r[1] + (ev.ts - (snap.zoneStart[i] ?? ev.ts)) / 60_000])
  }
  return [...runs].map(([zone, [n, minutes]]): CrawlRow => [zone, n, minutes / n])
}
