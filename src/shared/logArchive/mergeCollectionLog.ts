// shared/logArchive/mergeCollectionLog.ts — the `collectionLog` module across an archive and the live log.
//
// The fold (`collection_log.rs`) keeps one row per base name (case folded), the latest filing, oldest first.
// So the rows join older first and a piece filed again later moves to its newer row, as the fold does: a
// piece auto-collected in a log since archived still reads In collection.

import type { CollectionLogRow, CollectionLogSnap } from '../collectionLog'
import { ownershipKey } from '../planner/ownership'

function isRow(x: unknown): x is CollectionLogRow {
  if (x === null || typeof x !== 'object') return false
  const r = x as { ts?: unknown; item?: unknown; tier?: unknown }
  return typeof r.ts === 'number' && typeof r.item === 'string' && (r.tier === undefined || typeof r.tier === 'number')
}

function isLogSnap(x: unknown): x is CollectionLogSnap {
  return Array.isArray(x) && x.every(isRow)
}

/** `older` then `newer`, a piece in both kept at its latest filing; null when either is not a list. */
export function mergeCollectionLog(older: unknown, newer: unknown): CollectionLogSnap | null {
  if (!isLogSnap(older) || !isLogSnap(newer)) return null
  const byKey = new Map<string, CollectionLogRow>()
  for (const row of [...older, ...newer]) {
    const key = ownershipKey(row.item)
    byKey.delete(key)
    byKey.set(key, { ...row })
  }
  return [...byKey.values()]
}
