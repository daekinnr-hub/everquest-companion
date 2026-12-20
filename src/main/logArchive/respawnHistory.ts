// main/logArchive/respawnHistory.ts — THE LEARNED GAPS OF EVERY MOB, NOT ONLY THE WATCHED ONES
// (step 4.14).
//
// The respawn fold remembers up to 800 mobs, each with the gaps it measured between deaths, but
// publishes a clock row only for a mob the player watches (`respawn.rs collect`). So a segment's
// `respawn` snapshot holds the gaps of the mobs watched when it was captured, and a mob first
// watched after its log was archived started from nothing.
//
// The engine answers them on request: `respawn.history { keys }` cuts each remembered mob of those
// keys into the row a plain watch would give it, WITHOUT TOUCHING THE WATCH LIST (app review
// 2026-12-13, architecture-4). This used to swap the live `respawn.define` for batches of keys and
// put the player's list back afterwards, so every window watching the list (the Respawn overlay,
// Timers, the alert watcher) could see a batch of strangers for those seconds. The same reader runs
// against the throwaway engine of a refresh.
//
// WHICH MOBS: every mob in the `kills` snapshot, and every recent respawn candidate. A mob the fold
// saw die but the player never killed and that is no longer recent is not asked for.
//
// WHAT IS KEPT: rows that learned something (a gap, a bound or a sample). A row is at most a few
// hundred bytes; the measured log's 800-mob history is well under a megabyte.

import { RESPAWN_MAX_WATCHES, type RespawnRow } from '../../shared/respawn'

/** One request's keys: never empty, as the engine's bound requires. */
export type HistoryKeys = [string, ...string[]]

export interface RespawnHistoryDeps {
  /** The learned rows of these mob keys (`respawn.history`), or null when they cannot be read. */
  rows: (keys: HistoryKeys) => Promise<RespawnRow[] | null>
}

/** Keys per request: the engine's bound on one `respawn.history`, which is the watch list's cap. */
const BATCH = RESPAWN_MAX_WATCHES

function keysOf(map: unknown): string[] {
  return map !== null && typeof map === 'object' && !Array.isArray(map) ? Object.keys(map) : []
}

/** The mob keys to ask about: the kills snapshot's mobs and the respawn candidates, once each. */
export function historyKeys(kills: unknown, respawn: unknown): string[] {
  const mobs = keysOf((kills as { mobs?: unknown } | null)?.mobs)
  const recent: unknown = (respawn as { recent?: unknown } | null)?.recent
  const keyOf = (c: unknown): string[] => {
    const key = (c as { key?: unknown } | null)?.key
    return typeof key === 'string' ? [key] : []
  }
  const candidates = Array.isArray(recent) ? (recent as unknown[]).flatMap(keyOf) : []
  return [...new Set([...mobs, ...candidates].map((k) => k.toLowerCase()))].sort()
}

function learned(r: RespawnRow): boolean {
  return r.samples > 0 || (r.gapsMs?.length ?? 0) > 0 || r.observedMs !== undefined
}

/** The rows that learned something into `out`, by id. */
function keepLearned(rows: readonly RespawnRow[], out: Map<string, RespawnRow>): void {
  for (const r of rows) if (typeof r.id === 'string' && learned(r)) out.set(r.id, r)
}

/** Every learned row for `keys`, or null when the engine could not be read. */
export async function readRespawnHistory(keys: readonly string[], deps: RespawnHistoryDeps): Promise<RespawnRow[] | null> {
  if (keys.length === 0) return []
  const out = new Map<string, RespawnRow>()
  try {
    for (let i = 0; i < keys.length; i += BATCH) {
      const [first, ...rest] = keys.slice(i, i + BATCH)
      if (first === undefined) continue
      const rows = await deps.rows([first, ...rest])
      if (rows === null) return null
      keepLearned(rows, out)
    }
    return [...out.values()]
  } catch {
    return null
  }
}

/** The `respawn.history` reply's rows, as the respawn module publishes them; null for any other shape. */
export function historyRowsOf(reply: { respawnHistory?: unknown }): RespawnRow[] | null {
  return Array.isArray(reply.respawnHistory) ? (reply.respawnHistory as RespawnRow[]) : null
}
