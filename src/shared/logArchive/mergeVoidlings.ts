// shared/logArchive/mergeVoidlings.ts — the `voidlings` module across an archive and the live log.
//
// Visits oldest first, capped at VOIDLINGS_CAP, as the fold (`voidlings.rs`) keeps them. A visit is a stretch of
// lines, so one log never holds it twice; the same visit on both sides (an archive overlapping the live log, or
// two archives of one stretch) is one row, the newer side's. The cap then drops the oldest.

import { VOIDLINGS_CAP, type VoidlingVisit, type VoidlingsSnap } from '../voidlings'

function isVisit(x: unknown): x is VoidlingVisit {
  if (x === null || typeof x !== 'object') return false
  const r = x as { zone?: unknown; ts?: unknown; last?: unknown; n?: unknown }
  return typeof r.zone === 'string' && typeof r.ts === 'number' && typeof r.last === 'number' && typeof r.n === 'number'
}

function isVoidlingsSnap(x: unknown): x is VoidlingsSnap {
  return Array.isArray(x) && x.every(isVisit)
}

const visitKey = (v: VoidlingVisit): string => `${v.zone}\u0000${String(v.ts)}`

/** `older` then `newer`, or null when either is not a visit list. */
export function mergeVoidlings(older: unknown, newer: unknown): VoidlingsSnap | null {
  if (!isVoidlingsSnap(older) || !isVoidlingsSnap(newer)) return null
  const newerKeys = new Set(newer.map(visitKey))
  const rows = [...older.filter((v) => !newerKeys.has(visitKey(v))), ...newer].sort((a, b) => a.ts - b.ts)
  return rows.slice(Math.max(0, rows.length - VOIDLINGS_CAP)).map((v) => ({ ...v }))
}
