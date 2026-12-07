// shared/progressionAt.ts — what the progression snapshot says about ONE instant: the zone stay it
// falls in, solo or group, logged out or not. One copy: the Leveling guide's log rows
// (levelingGuideLog `whereOf`), its crawl timing (levelingGuideClimbs) and the run's real time
// (guideJourneyElapsed) each had their own. Pure.

import type { GuideMode } from './levelingGuide'
import { lastAtOrBefore } from './levelingGuideSpans'
import type { ProgressionSnap } from './progressionTypes'

/** The zone stay holding `ts`, or -1 outside every stay. A stay's end of 0 is the open last one. */
export function stayIndexAt(snap: ProgressionSnap, ts: number): number {
  const i = lastAtOrBefore(snap.zoneStart, ts)
  if (i < 0) return -1
  return ts < (snap.zoneEnd[i] || Infinity) ? i : -1
}

/** Solo or group at `ts`: the latest XP line's group flag (the first line's before any). */
export function guideModeAt(snap: ProgressionSnap, ts: number): GuideMode {
  const i = Math.max(0, lastAtOrBefore(snap.expTs, ts))
  return ((snap.expFlag[i] ?? 0) & 2) !== 0 ? 'G' : 'S'
}

/** Logged out at `ts`: inside a recorded offline stretch. */
export function offlineAt(snap: ProgressionSnap, ts: number): boolean {
  const i = lastAtOrBefore(snap.offlineStart, ts)
  return i >= 0 && ts < snap.offlineEnd[i]
}
