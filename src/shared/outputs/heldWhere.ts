// shared/outputs/heldWhere.ts — WHERE THE COPIES ARE, said on the hover of a held count. Pure (tests/heldWhere.test.mts).
//
// Owner, 2026-12-07, after asking where his 385 Fresh Fish were (the export listed them in `Personal-Depot57`): "can we
// say on hover where they are please?" One builder for every screen that shows a held count (the Quests Have column and
// step counts, the Plan's items, the Loot ledger, the Tradeskills materials, the Plane of Sky counts, the Currencies
// tokens), from the per-storage state the field-export work keeps (storageSnapshots.ts): "Tradeskill Depot 385 · Bank 2
// · Bags and worn 1", a storage carried over from an older export with that export's time ("Dragon's Hoard 3 (from the
// Dec 6, 20:12 export)"), the probably-moved copies (AO1), and what the log added after the export ("since your export
// +2"). Storages ordered by count, largest first; one line.

import { HELD_STORAGES, HELD_STORAGE_LABEL, type HeldStorage, type StorageSnapshots } from './storageSnapshots'
import { IN_COLLECTION, TAKE_OUT_OF_COLLECTION } from '../owned'

/** Where some copies of one item are: a storage (or the probably-moved bucket), how many, and that export's time. */
export interface WhereEntry {
  storage: HeldStorage | 'moved' | 'collection'
  count: number
  at: number
}

/** Each item's storages, by the caller's counting key (`fold`: the Quests tab's `questCountKey`, elsewhere
 *  `itemCountKey`). Empty when no export has been loaded. */
export type WhereIndex = ReadonlyMap<string, readonly WhereEntry[]>

const EMPTY: WhereIndex = new Map()

/** The index over every storage the snapshots hold, with copies under one folded key summed per storage. */
export function heldWhereIndex(s: StorageSnapshots | undefined, fold: (name: string) => string): WhereIndex {
  if (s === undefined) return EMPTY
  const out = new Map<string, WhereEntry[]>()
  const add = (storage: WhereEntry['storage'], at: number, counts: Record<string, number>): void => {
    for (const [name, n] of Object.entries(counts)) {
      if (n <= 0) continue
      const key = fold(name)
      const list = out.get(key) ?? []
      const same = list.find((e) => e.storage === storage)
      if (same) same.count += n
      else list.push({ storage, count: n, at })
      out.set(key, list)
    }
  }
  for (const st of HELD_STORAGES) {
    const snap = s[st]
    if (snap !== undefined) add(st, snap.at, snap.counts)
  }
  if (s.movedUnseen !== undefined) add('moved', s.movedUnseen.at, s.movedUnseen.counts)
  if (s.inCollection !== undefined) add('collection', s.inCollection.at, s.inCollection.counts)
  return out
}

/** The newest export time the index holds: a storage older than it was carried over from an earlier export. */
function newestAt(entries: readonly WhereEntry[], newest: number | undefined): number | undefined {
  if (newest !== undefined) return newest
  const ats = entries.filter((e) => e.storage !== 'moved' && e.storage !== 'collection').map((e) => e.at)
  return ats.length === 0 ? undefined : Math.max(...ats)
}

export interface WhereLineOptions {
  /** copies the log added after the export ("since your export +2"); absent or 0 says nothing */
  sinceExport?: number
  /** the newest export's time; a storage seen only in an older one says so */
  newest?: number
  /** an export time in the screen's words ("Dec 6, 20:12") */
  time: (ms: number) => string
}

/**
 * "Where: Tradeskill Depot 385 · Bank 2 · Bags and worn 1", or '' when the index has no copy of it and nothing came after
 * the export. `key` is already folded the way the index was built.
 */
export function heldWhereLine(index: WhereIndex, key: string, opts: WhereLineOptions): string {
  const entries = index.get(key) ?? []
  const newest = newestAt(entries, opts.newest)
  const parts = [...entries]
    .sort((a, b) => b.count - a.count)
    .map((e) => {
      if (e.storage === 'moved') return `probably moved to Hoard or Depot ${String(e.count)}`
      if (e.storage === 'collection') return `${IN_COLLECTION} ${String(e.count)} (${TAKE_OUT_OF_COLLECTION} to use it)`
      const old = newest !== undefined && e.at < newest ? ` (from the ${opts.time(e.at)} export)` : ''
      return `${HELD_STORAGE_LABEL[e.storage]} ${String(e.count)}${old}`
    })
  const since = opts.sinceExport ?? 0
  if (since > 0) parts.push(`since your export +${String(since)}`)
  return parts.length === 0 ? '' : `Where: ${parts.join(' · ')}`
}

/** Two hover texts as one: the existing words, then the where line, each kept when the other is empty. */
export function withWhere(hover: string | undefined, where: string): string | undefined {
  if (where === '') return hover
  return hover === undefined || hover === '' ? where : `${hover.replace(/[.\s]+$/, '')}. ${where}`
}
