// shared/respawnLate.ts - how much later than its estimate a mob can still be, when you were out of
// its zone (fork #33), and the far end of the range the clocks draw for it. The engine carries the
// time out on the row (`respawn_away.rs`); `respawn.ts respawnReading` reads this. Pure;
// tests/respawnLate.test.mts.

import type { RespawnReading, RespawnRow } from './respawn'

/**
 * A ZONE NOBODY IS IN RUNS ITS RESPAWNS SLOWER (fork #33, measured 2026-12-16: MEASURED.md, "A zone
 * nobody is in runs its respawns slower"): a respawn came 0.27 of the time away later, in an instance
 * and in the open tiers alike. The log cannot say whether somebody else stayed, so this is how late
 * the mob CAN be, never how late it is.
 */
export const RESPAWN_EMPTY_LATE = 0.27
/** Measured on a 12 minute respawn and up to 15 minutes away, so a long respawn is left alone. */
export const RESPAWN_LATE_MAX_ESTIMATE_MS = 60 * 60_000
/** A shorter spread than this is not worth a second number: about a minute away. */
const RESPAWN_LATE_MIN_MS = 15_000

export function respawnLateMs(row: RespawnRow, estimateMs: number, nowMs: number): number {
  if (estimateMs >= RESPAWN_LATE_MAX_ESTIMATE_MS) return 0
  const open = row.awaySince === undefined ? 0 : Math.max(0, nowMs - row.awaySince)
  // Out for the whole of it is the latest it can be: time away after the mob is up adds nothing.
  const most = (estimateMs * RESPAWN_EMPTY_LATE) / (1 - RESPAWN_EMPTY_LATE)
  const late = Math.min(most, ((row.awayMs ?? 0) + open) * RESPAWN_EMPTY_LATE)
  return late >= RESPAWN_LATE_MIN_MS ? Math.round(late) : 0
}

/** Beside a clock drawn as a range: what the later time is for. */
export const RESPAWN_LATE_LABEL = 'later if the zone was empty'

export function respawnIsRange(r: RespawnReading): boolean {
  return !r.seen && !r.stale && respawnLatestMs(r) !== undefined
}

/**
 * The far end of the range, counted down like the near one: `undefined` when the clock is one number,
 * because you never left, or because the latest time has passed too.
 */
export function respawnLatestMs(r: RespawnReading): number | undefined {
  if (r.lateMs === undefined) return undefined
  const left = (r.due ? -r.overdueMs : (r.remainingMs ?? 0)) + r.lateMs
  return left > 0 ? left : undefined
}

/** `m:ss`, the minutes uncapped: a range is two times on one line, so each is as short as it goes. */
export function clockMmSs(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  return `${String(Math.floor(s / 60))}:${String(s % 60).padStart(2, '0')}`
}

/** `4:27 to 7:09`, then `now to 2:38` once the first time has passed; undefined for one number. */
export function respawnRangeText(r: RespawnReading): string | undefined {
  const latest = respawnLatestMs(r)
  if (latest === undefined) return undefined
  return `${r.due ? 'now' : clockMmSs(r.remainingMs ?? 0)} to ${clockMmSs(latest)}`
}
