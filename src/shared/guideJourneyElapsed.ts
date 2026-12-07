import type { GuideData, GoldRow, GuideMode } from './levelingGuide'
import { lastAtOrBefore, levelSpans, type LevelSpan } from './levelingGuideSpans'
import { floorOfAll } from './progressionFloors'
import type { ProgressionSnap } from './progressionTypes'
import { reincarnations } from './reincarnationClimbs'
import type { AASpendEvent, LevelEvent } from './types'

export interface GuideJourneyElapsedInput {
  snap: ProgressionSnap
  dings: readonly LevelEvent[]
  spends: readonly AASpendEvent[]
  from: number
  to?: number
}

/** Only boundary instants matter: no per-second expansion or zone/sample cross product. */
function boundaries(snap: ProgressionSnap, spans: readonly LevelSpan[], from: number, to: number): number[] {
  const points = new Set([from, to])
  const columns = [snap.zoneStart, snap.zoneEnd, snap.offlineStart, snap.offlineEnd, snap.expTs]
  // zoneEnd's final zero is an open sentinel, so that one column is not sorted.
  for (const column of columns) {
    for (const ts of column) if (ts > from && ts < to) points.add(ts)
  }
  for (const span of spans) {
    if (span.t0 > from && span.t0 < to) points.add(span.t0)
    if (span.t1 > from && span.t1 < to) points.add(span.t1)
  }
  return [...points].sort((a, b) => a - b)
}

function zoneAt(snap: ProgressionSnap, ts: number): string | null {
  const i = lastAtOrBefore(snap.zoneStart, ts)
  if (i < 0 || ts >= (snap.zoneEnd[i] || Infinity)) return null
  return snap.zoneName[i] || null
}

function offlineAt(snap: ProgressionSnap, ts: number): boolean {
  const i = lastAtOrBefore(snap.offlineStart, ts)
  return i >= 0 && ts < snap.offlineEnd[i]
}

/** Match the Guide's latest-XP mode, including its first-sample fallback before the first XP. */
function modeAt(snap: ProgressionSnap, ts: number): GuideMode {
  const i = Math.max(0, lastAtOrBefore(snap.expTs, ts))
  return ((snap.expFlag[i] ?? 0) & 2) === 0 ? 'S' : 'G'
}

/** Zone-presence time includes idle/preparation, excluding recorded offline intervals. The gold
 * hours slot carries elapsed hours only; this dataset never supplies XP, currency or loot rates.
 * Unknown levels are omitted using the same level spans as active journey time. Open stays stop
 * at the last log event: wall-clock silence is not evidence that the player is still present. */
export function guideJourneyElapsed(input: GuideJourneyElapsedInput): GuideData {
  const { snap } = input
  const from = Math.max(input.from, floorOfAll(snap, ['zone', 'offline', 'exp']))
  const to = Math.min(input.to ?? snap.lastTs, snap.lastTs)
  const empty: GuideData = { levels: [], gold: [], motes: [], dc: [] }
  if (!(from < to)) return empty
  const reinc = reincarnations(input.dings, input.spends).map((r) => r.ts).sort((a, b) => a - b)
  const spans = levelSpans(input.dings, reinc, snap)
  const starts = spans.map((s) => s.t0)
  const points = boundaries(snap, spans, from, to)
  const rows = new Map<string, GoldRow>()
  for (let i = 0; i + 1 < points.length; i++) {
    const ts = points[i]
    const zone = zoneAt(snap, ts)
    const span = spans[lastAtOrBefore(starts, ts)]
    if (zone === null || span === undefined || ts >= span.t1 || offlineAt(snap, ts)) continue
    const mode = modeAt(snap, ts)
    const key = `${mode}|${String(span.level)}|${zone}`
    const hours = (points[i + 1] - ts) / 3_600_000
    rows.set(key, [zone, span.level, mode, (rows.get(key)?.[3] ?? 0) + hours, 0, 0])
  }
  return { ...empty, gold: [...rows.values()] }
}
