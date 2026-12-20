// Level-series derivation for the leveling view (Task: honest "Level over time").
//
// WORLD MODEL (verified against the real log, Aug 2 2026):
//   • The ONLY level line family is `You have gained a level! Welcome to level N!`
//     (src/main/log/parser.ts LEVEL_RE). There is NO loadout-swap / class-change line —
//     every "loadout"/"swap" string in the log is another player's chat.
//   • EQ Legends gives a character ONE level shared by a THREE-class loadout, not three
//     concurrent levels: the self `/who` line reads `[50 PAL/MNK/ENC] Primitive (Dark Elf)`
//     — one number, three classes. Swapping a class into the loadout drops that single
//     level back to the new class's (level 10).
//   • Those `/who` lines are user-typed and sparse (11 in 985k lines, none anywhere near
//     the observed swap), so the ACTIVE CLASS TRIO IS NOT DERIVABLE at a level-up. We
//     therefore model one honest series and label the discontinuities, rather than
//     inventing per-class lines the log cannot support (world-model law #1/#6).
//
// The consequence for display: the series legitimately goes DOWN, and the drop itself is
// NEVER logged — we only ever see the first ding of the new loadout (…50, then 11). So:
//   • "current level" is the LATEST reported level, never max() (max is the pre-swap peak).
//   • the chart is drawn as disjoint step segments; nothing is interpolated across a swap.
//   • the elapsed time between the last pre-swap ding and the first post-swap ding is NOT
//     "how long that level took" — it spans the unobserved swap — so it is suppressed.

import type { LevelEvent } from '@shared/types'

export interface LevelPoint {
  ts: number
  level: number
}

/** One loadout's run of dings — monotonically non-decreasing by construction. */
export interface LevelSegment {
  points: LevelPoint[]
  /**
   * True when this segment opens after a class swap, i.e. its first level is BELOW the
   * previous segment's last. The drop has no log line, so the segment simply starts lower;
   * the chart marks the boundary instead of drawing a cliff through it.
   */
  afterSwap: boolean
  /**
   * True when the drop that opens this segment follows a REINCARNATION (its time lies between the
   * previous segment's last ding and this segment's first): every class went back to level 1, so the
   * break is a reset, not a class swap. Absent on every other segment.
   */
  reincarnated?: true
}

export interface LevelFeedEntry {
  ts: number
  level: number
  afterSwap: boolean
  /** The drop before this ding follows a reincarnation (see `LevelSegment.reincarnated`). */
  reincarnated: boolean
  /** ms since the previous ding — null for the first ding and for post-swap dings. */
  sinceMs: number | null
}

/** Sort a level list by time (ascending). Input order is log order, but be explicit. */
export function sortLevels(levels: readonly LevelEvent[]): LevelPoint[] {
  // eslint-disable-next-line eqc/no-domain-munging -- JOS-459 cutover ledger item 3: no served view source answers this yet, so the renderer still derives LevelEvent. Becomes a view descriptor when the source lands.
  return [...levels].sort((a, b) => a.ts - b.ts).map((l) => ({ ts: l.ts, level: l.level }))
}

/** The highest level ever reported (a real, separate fact — labeled as "peak", not current). */
export function peakLevel(sorted: readonly LevelPoint[]): number | null {
  return sorted.length ? sorted.reduce((m, p) => (p.level > m ? p.level : m), sorted[0].level) : null
}

/** A reincarnation at some instant in `(after, upTo]`: the drop between those two dings is its reset. */
function reincarnatedBetween(reincarnationTs: readonly number[], after: number, upTo: number): boolean {
  return reincarnationTs.some((t) => t > after && t <= upTo)
}

/**
 * Split the series at every downward transition. Each break is a class swap, or, when a
 * reincarnation (`reincarnationTs`, from `shared/reincarnationClimbs.ts` `reincarnations`) lies
 * inside the drop, a reincarnation's reset (both players' logs, 2026-12-05: Malkil's 21 breaks were
 * 16 swaps and 5 reincarnations).
 */
export function buildLevelSegments(sorted: readonly LevelPoint[], reincarnationTs: readonly number[] = []): LevelSegment[] {
  const segs: LevelSegment[] = []
  for (const p of sorted) {
    const cur = segs[segs.length - 1]
    const last = cur?.points[cur.points.length - 1]
    if (!cur || !last || p.level < last.level) {
      const reset = last !== undefined && reincarnatedBetween(reincarnationTs, last.ts, p.ts)
      segs.push(reset ? { points: [p], afterSwap: true, reincarnated: true } : { points: [p], afterSwap: segs.length > 0 })
    } else {
      cur.points.push(p)
    }
  }
  return segs
}

/** The breaks in the series: class swaps, and reincarnations (each a reset to level 1, never a swap). */
export interface LevelBreaks {
  swaps: number
  reincarnations: number
}

export function breakCounts(segments: readonly LevelSegment[]): LevelBreaks {
  let swaps = 0
  let reincarnations = 0
  for (const s of segments) {
    if (s.reincarnated) reincarnations++
    else if (s.afterSwap) swaps++
  }
  return { swaps, reincarnations }
}

const plural = (n: number, word: string): string => `${String(n)} ${word}${n === 1 ? '' : 's'}`

/**
 * '349 level-ups logged · peak 50 · 16 class swaps', or with reincarnations the shorter
 * '349 level-ups · peak 50 · 16 swaps · 5 reincarnations': measured in the app on a second player's
 * log (2026-12-05), the long form wrapped the caption a line taller at 1073 and 900 px, and the
 * short one keeps the old height at every width (LevelingHeroes: a taller caption pushes the tab's band down, JOS-192).
 */
export function levelCaption(levelCount: number, peak: number | null, { swaps, reincarnations }: LevelBreaks): string {
  if (!levelCount) return 'no level-ups in log'
  const top = `peak ${String(peak ?? '-')}`
  if (reincarnations === 0) return `${String(levelCount)} level-ups logged` + (swaps > 0 ? ` · ${top} · ${plural(swaps, 'class swap')}` : '')
  return [`${String(levelCount)} level-ups`, top, ...(swaps > 0 ? [plural(swaps, 'swap')] : []), plural(reincarnations, 'reincarnation')].join(' · ')
}

/**
 * Feed entries for the progress list. A post-swap ding carries NO elapsed-time delta: the
 * gap to the previous ding spans an unlogged loadout swap, so `+38.9h` there would be a
 * fabricated "time to level".
 */
export function levelFeedEntries(sorted: readonly LevelPoint[], reincarnationTs: readonly number[] = []): LevelFeedEntry[] {
  return sorted.map((p, i) => {
    const prev = i > 0 ? sorted[i - 1] : null
    const afterSwap = prev != null && p.level < prev.level
    return {
      ts: p.ts,
      level: p.level,
      afterSwap,
      reincarnated: prev != null && afterSwap && reincarnatedBetween(reincarnationTs, prev.ts, p.ts),
      sinceMs: prev && !afterSwap ? p.ts - prev.ts : null
    }
  })
}
