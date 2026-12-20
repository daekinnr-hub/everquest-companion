// shared/levelingGuideSpans.ts — the level the player was at, stretch by stretch, for the Leveling
// guide's farm rows (moved out of levelingGuideLog.ts, which re-exports it; the method and its traps
// are documented there and below). Pure.

import type { LevelEvent } from './types'
import type { ProgressionSnap } from './progressionTypes'
import { levelCapOn } from './planner/statCaps'

/** Index of the last value <= t in an ascending array, or -1. */
export function lastAtOrBefore(xs: readonly number[], t: number): number {
  let lo = 0
  let hi = xs.length - 1
  let ans = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (xs[mid] <= t) {
      ans = mid
      lo = mid + 1
    } else hi = mid - 1
  }
  return ans
}

// ---- the level a player was at ----------------------------------------------------------------

export interface LevelSpan {
  t0: number
  t1: number
  level: number
}

/**
 * The split of a stretch between two dings that are not one level apart (a loadout swap or a
 * reincarnation): a reincarnation in it, else, from the cap, the latest of the three moments below,
 * else (below the cap) `swapBetween`; null when nothing says when the level changed. The cap is the
 * one on the day of the stretch's starting ding (50, 55 from Rulers of Kunark: `levelCapOn`).
 *
 * A LOADOUT SWAP PRINTS NOTHING (owner's log, 2026-11-25: dings 10 then 2 in New Sebilis, no line
 * between), and THE CAP CAN STATE A PERCENT: on 2026-11-22 the owner dinged 50, farmed The Plane of
 * Hate 4 (Refined) for four hours on `(0.943%)` party lines, logged out, and dinged 29 on another
 * loadout the next evening. Splitting at the first stated percent, a minute after the 50 ding, filed
 * the night's motes at level 28 (owner, 2026-11-29: "i've been in hate at level 50?"). Each moment
 * below is no later than the swap, but the last login, which is late only by time on the lower
 * loadout before its ding:
 *   1. the first stated percent (a cap that printed none ends no earlier);
 *   2. the last login before the lower ding (a swap made at character select);
 *   3. one level back: summed backwards from the lower ding, the line where the stated percents pass
 *      100 is the cap's (the lower loadout earned at most one level before dinging).
 */
function splitAt(o: { t0: number; t1: number; from: number; reinc: readonly number[]; snap: ProgressionSnap }): number | null {
  const r = [...o.reinc].reverse().find((t) => t > o.t0 && t < o.t1)
  if (r !== undefined) return r
  if (o.from < levelCapOn(o.t0)) return swapBetween(o)
  const { expTs, offlineEnd } = o.snap
  const stated = statedOf(o.snap)
  const lo = lastAtOrBefore(expTs, o.t0) + 1
  const hi = lastAtOrBefore(expTs, o.t1 - 1)
  const at: number[] = []
  for (let i = lo; i <= hi; i++) {
    if (stated(i) >= 0) {
      at.push(expTs[i])
      break
    }
  }
  const k = lastAtOrBefore(offlineEnd, o.t1 - 1)
  if (k >= 0 && offlineEnd[k] > o.t0) at.push(offlineEnd[k])
  let sum = 0
  for (let i = hi; i >= lo; i--) {
    sum += Math.max(0, stated(i))
    if (sum > 100) {
      at.push(expTs[i] + 1)
      break
    }
  }
  return at.length === 0 ? null : Math.max(...at)
}

/** A line's stated percent, or -1 when it printed none. */
const statedOf =
  ({ expFlag, expPct }: ProgressionSnap) =>
  (i: number): number =>
    (expFlag[i] & 1) === 0 && expPct[i] >= 0 ? expPct[i] : -1

/**
 * A SILENT SWAP BETWEEN TWO LOADOUTS BELOW THE CAP (owner's Dec 5 night: ding 35 at 21:52 in The Lair
 * of the Splitpaw, kills to 22:11, the New Sebilis hub, back in Splitpaw at 22:53 on a level-25
 * loadout, ding 26 at 23:13; no line says when). Below the cap every line states a percent, and each
 * side of the swap earned less than one level of them, which bounds it:
 *   * summed forwards from the first ding, the line where the stated percents reach 100 is past the
 *     swap (the first loadout would have dinged), so the swap is before it;
 *   * summed backwards from the second ding, the line where they pass 100 is before the swap (the
 *     second loadout earned at most one level before dinging), so the swap is after it.
 * Inside the bounds the swap must show twice: at the longest pause between experience lines (a swap
 * stops the killing) and, within one line of it, at the best split of the percents per kill into
 * two groups (least squares on their logs: a loadout's level sets what a kill pays). The second
 * loadout runs from the first line after the pause. Null, the stretch at no known level, when the two
 * disagree (the owner's Aug 16 ding 24 to Aug 17 ding 45: the longest pause is a night's logout, the
 * percents change 1.5 hours before it, from Befallen at 1.9% a kill to The Estate of Unrest at
 * 0.05%), when the bounds cross (more than two levels of percents: a ding missing from the log), with
 * no line at all, or with any line that states no percent: that is the cap's shape (a loadout below
 * the cap states one), so a third loadout played in between (the owner's Nov 29 ding 9 to Dec 1 ding
 * 47 holds Plane of Hate 4 party lines with no percent: a level-50 loadout, which one swap would file
 * at 9 or 46). Before 2026-12-06 every such stretch was left out, the Dec 5 night's 40 kills at 25 with it.
 */
function swapBetween(o: { t0: number; t1: number; snap: ProgressionSnap }): number | null {
  const { expTs } = o.snap
  const stated = statedOf(o.snap)
  const lo = lastAtOrBefore(expTs, o.t0) + 1
  const hi = lastAtOrBefore(expTs, o.t1 - 1)
  if (hi < lo) return null
  for (let i = lo; i <= hi; i++) if (stated(i) < 0) return null
  const { jMin, jMax } = percentBounds(stated, lo, hi)
  if (jMin > jMax) return null
  const pause = (j: number): number => (j > hi ? o.t1 : expTs[j]) - (j === lo ? o.t0 : expTs[j - 1])
  let best = jMin
  for (let j = jMin + 1; j <= jMax; j++) if (pause(j) > pause(best)) best = j
  const shift = percentShift(stated, lo, hi, { from: Math.max(jMin, lo + 1), to: Math.min(jMax, hi) })
  if (shift === null || Math.abs(shift - best) > 1) return null
  return best > hi ? o.t1 : expTs[best]
}

/** The bounds on the second loadout's first line `j`, lo..hi + 1 (hi + 1: none before the ding): after
 *  the line where the stated percents summed back from the second ding pass 100, and no later than the
 *  one where they summed from the first ding reach 100. */
function percentBounds(stated: (i: number) => number, lo: number, hi: number): { jMin: number; jMax: number } {
  let jMin = lo
  let sum = 0
  for (let i = hi; i >= lo; i--) {
    sum += Math.max(0, stated(i))
    if (sum > 100) {
      jMin = i + 1
      break
    }
  }
  let jMax = hi + 1
  sum = 0
  for (let i = lo; i <= hi; i++) {
    sum += Math.max(0, stated(i))
    if (sum >= 100) {
      jMax = i
      break
    }
  }
  return { jMin, jMax }
}

/** The line `j` in [from, to] that best splits the stated percents of lines lo..hi into two groups,
 *  lo..j-1 and j..hi: the least squared distance of their logs from each group's mean. */
function percentShift(stated: (i: number) => number, lo: number, hi: number, range: { from: number; to: number }): number | null {
  const sum = [0]
  const sq = [0]
  for (let i = lo; i <= hi; i++) {
    const x = Math.log(Math.max(stated(i), 0.001))
    sum.push((sum.at(-1) ?? 0) + x)
    sq.push((sq.at(-1) ?? 0) + x * x)
  }
  // the squared distance from their mean of the logs of lines a..b-1, counted from lo
  const spread = (a: number, b: number): number => (b <= a ? 0 : sq[b] - sq[a] - (sum[b] - sum[a]) ** 2 / (b - a))
  let at: number | null = null
  let least = Infinity
  for (let j = range.from; j <= range.to; j++) {
    const cost = spread(0, j - lo) + spread(j - lo, hi - lo + 1)
    if (cost < least) [least, at] = [cost, j]
  }
  return at
}

/**
 * THE SILENT SWAP UP before a reincarnation: a reincarnation needs a level-50 loadout, so play after
 * a lower last ding (owner's log: 20 on Nov 7, then Hate 4 on Nov 8 and 11 before the Nov 12
 * reincarnation; 36 on Nov 23, then Permafrost Caverns - Group on Nov 24) was at the cap from the
 * swap on. A swap prints nothing (the trap at `splitAt`), so the swap is taken at the EARLIEST of:
 *   1. the first experience line with no stated percent (the cap's shape: a lower loadout states one);
 *   2. the first login after the ding (a swap made at character select);
 *   3. the line where the stated percents since the ding pass 100 (the lower loadout would have dinged).
 * None of them, and the stretch stays at the ding's level (it earned XP that fits it). Null at or
 * above the day's cap.
 */
function swapUpAt(o: { t0: number; t1: number; level: number; snap: ProgressionSnap }): number | null {
  if (o.level >= levelCapOn(o.t0)) return null
  const { expTs, expFlag, expPct, offlineEnd } = o.snap
  const at: number[] = []
  let sum = 0
  for (let i = lastAtOrBefore(expTs, o.t0) + 1; i < expTs.length && expTs[i] < o.t1; i++) {
    const stated = (expFlag[i] & 1) === 0 && expPct[i] >= 0
    sum += stated ? expPct[i] : 0
    if (!stated || sum > 100) {
      at.push(expTs[i])
      break
    }
  }
  const k = lastAtOrBefore(offlineEnd, o.t0) + 1
  if (k < offlineEnd.length && offlineEnd[k] < o.t1) at.push(offlineEnd[k])
  return at.length === 0 ? null : Math.min(...at)
}

/** The stretch from a ding at `level` to the reincarnation at `t1`: at the cap from a swap up on. */
function toReincarnation(t0: number, t1: number, level: number, snap: ProgressionSnap): LevelSpan[] {
  const s = swapUpAt({ t0, t1, level, snap })
  return s === null ? [{ t0, t1, level }] : [{ t0, t1: s, level }, { t0: s, t1, level: levelCapOn(t0) }]
}

/** The level the player was at, stretch by stretch; time at no known level is absent. */
export function levelSpans(dings: readonly LevelEvent[], reinc: readonly number[], snap: ProgressionSnap): LevelSpan[] {
  const d = [...dings].sort((a, b) => a.ts - b.ts)
  const first = d[0]
  if (first === undefined) return []
  const before = [...reinc].reverse().find((t) => t < first.ts) ?? -Infinity
  const out: LevelSpan[] = first.level >= 2 ? [{ t0: before, t1: first.ts, level: first.level - 1 }] : []
  for (let i = 0; i + 1 < d.length; i++) {
    const p = d[i]
    const n = d[i + 1]
    if (n.level === p.level + 1) {
      out.push({ t0: p.ts, t1: n.ts, level: p.level })
      continue
    }
    // any other next ding is a loadout swap (up or down) or a reincarnation in between
    const s = splitAt({ t0: p.ts, t1: n.ts, from: p.level, reinc, snap })
    if (s === null) continue
    const head = reinc.includes(s) ? toReincarnation(p.ts, s, p.level, snap) : [{ t0: p.ts, t1: s, level: p.level }]
    out.push(...head, { t0: s, t1: n.ts, level: Math.max(1, n.level - 1) })
  }
  const last = d[d.length - 1]
  const after = reinc.find((t) => t > last.ts)
  if (after === undefined) out.push({ t0: last.ts, t1: Infinity, level: last.level })
  else out.push(...toReincarnation(last.ts, after, last.level, snap), { t0: after, t1: Infinity, level: 1 })
  return out
}

/** The level at an instant, over spans in time order. */
export function levelLookup(spans: readonly LevelSpan[]): (t: number) => number | null {
  const starts = spans.map((s) => s.t0)
  return (t) => {
    const s = spans[lastAtOrBefore(starts, t)]
    return s !== undefined && t < s.t1 ? s.level : null
  }
}
