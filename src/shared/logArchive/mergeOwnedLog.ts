// shared/logArchive/mergeOwnedLog.ts — the `ownedLog` module across an archive and the live log.
//
// The fold (`owned_log.rs`) keeps one scribed row per spell and one key ring row per item (case folded, the latest
// line), and every depot move, each list oldest first. So the lists join older first: a spell or key seen again later
// moves to its newer row, and the depot moves are the older ones then the newer ones, as the fold would keep them.

import type { OwnedLogDepotMove, OwnedLogNamed, OwnedLogSnap } from '../ownedLog'

function isNamed(x: unknown): x is OwnedLogNamed {
  if (x === null || typeof x !== 'object') return false
  const r = x as { ts?: unknown; name?: unknown }
  return typeof r.ts === 'number' && typeof r.name === 'string'
}

function isMove(x: unknown): x is OwnedLogDepotMove {
  if (x === null || typeof x !== 'object') return false
  const r = x as { ts?: unknown; item?: unknown; n?: unknown }
  return typeof r.ts === 'number' && typeof r.item === 'string' && typeof r.n === 'number'
}

function isSnap(x: unknown): x is OwnedLogSnap {
  if (x === null || typeof x !== 'object') return false
  const s = x as { scribed?: unknown; keyRing?: unknown; depot?: unknown }
  return Array.isArray(s.scribed) && s.scribed.every(isNamed) && Array.isArray(s.keyRing) && s.keyRing.every(isNamed) && Array.isArray(s.depot) && s.depot.every(isMove)
}

function joinNamed(older: readonly OwnedLogNamed[], newer: readonly OwnedLogNamed[]): OwnedLogNamed[] {
  const byKey = new Map<string, OwnedLogNamed>()
  for (const row of [...older, ...newer]) {
    const key = row.name.toLowerCase()
    byKey.delete(key)
    byKey.set(key, { ...row })
  }
  return [...byKey.values()]
}

/** `older` then `newer`; null when either is not the module's shape. */
export function mergeOwnedLog(older: unknown, newer: unknown): OwnedLogSnap | null {
  if (!isSnap(older) || !isSnap(newer)) return null
  return {
    scribed: joinNamed(older.scribed, newer.scribed),
    keyRing: joinNamed(older.keyRing, newer.keyRing),
    depot: [...older.depot, ...newer.depot].map((m) => ({ ...m }))
  }
}
