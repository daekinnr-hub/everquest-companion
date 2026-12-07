// shared/outputs/storageSnapshots.ts — FIELD EXPORTS: each storage keeps the newest export that actually saw it.
// Pure (tests/storageSnapshots.test.mts).
//
// Owner, 2026-12-06: "if someone does outputfile inventory without their bank open, we should not penalize them and
// REMOVE items from their possession that are in their bank. That way they can do 'field' exports whenever, and a
// full bank one later."
//
// An `/outputfile inventory` dump writes a storage only when the game has it loaded (MEASURED.md "What /outputfile
// inventory holds": the Dragon's Hoard and the Tradeskill Depot only with their window open; baseline.ts: "a storage
// MISSING from a dump means 'this dump does not say', not 'empty'"). So the held counts are built per STORAGE: a new
// dump replaces the storages it has rows for (an `Empty` row is still a row: an empty bank is a real state) and every
// other storage keeps the counts of the newest dump that did see it, with that dump's time, so a screen can say
// "Bank: from the 01:06 export".
//
// What this cannot see: an item moved from a carried-over storage into the bags between the two dumps is in both until
// the next full export (the older bank snapshot still holds it). That reads high, never low, which is the side the
// owner asked to err on.

import { heldCountsFromDump, type InventoryDump, type InventoryEntry } from './inventory'
import type { HeldCounts } from '../types'

/** A storage a field export may leave out. `carried` (worn, bags, keyrings) is in every dump. */
export type HeldStorage = 'carried' | 'bank' | 'sharedBank' | 'personalDepot' | 'hoard'

/** One storage's counts, as the newest dump that saw it wrote them. */
export interface StorageSnapshot {
  /** epoch ms that dump was generated (or read, when it cannot be dated) */
  at: number
  counts: HeldCounts
}

export type StorageSnapshots = Partial<Record<HeldStorage, StorageSnapshot>>

/** Reading order, and the words a screen uses for each. */
export const HELD_STORAGES: readonly HeldStorage[] = ['carried', 'bank', 'sharedBank', 'personalDepot', 'hoard']

export const HELD_STORAGE_LABEL: Record<HeldStorage, string> = {
  carried: 'Bags and worn',
  bank: 'Bank',
  sharedBank: 'Shared Bank',
  personalDepot: 'Tradeskill Depot',
  hoard: "Dragon's Hoard"
}

/** The storage a top-level row belongs to. A `Hoard N` row parses as `unknown` (MEASURED.md), so it is read by name. */
function storageOf(e: InventoryEntry): HeldStorage {
  if (e.place.kind === 'container') {
    if (e.place.container === 'bank') return 'bank'
    if (e.place.container === 'sharedBank') return 'sharedBank'
    if (e.place.container === 'personalDepot') return 'personalDepot'
    return 'carried'
  }
  if (e.place.kind === 'unknown' && /^hoard\b/i.test(e.place.raw)) return 'hoard'
  return 'carried'
}

/** The dump's held counts split by storage, and the storages it has rows for (`carried` always). */
export function countsByStorage(dump: InventoryDump): { counts: Partial<Record<HeldStorage, HeldCounts>>; seen: HeldStorage[] } {
  const rows: Partial<Record<HeldStorage, InventoryEntry[]>> = { carried: [] }
  for (const e of dump.items) (rows[storageOf(e)] ??= []).push(e)
  const counts: Partial<Record<HeldStorage, HeldCounts>> = {}
  for (const s of HELD_STORAGES) {
    const list = rows[s]
    if (list === undefined) continue
    // the one held-count fold, over this storage's rows; the keyrings travel with `carried`
    counts[s] = heldCountsFromDump({ ...dump, items: list, keyRing: s === 'carried' ? dump.keyRing : [] })
  }
  return { counts, seen: HELD_STORAGES.filter((s) => rows[s] !== undefined) }
}

/** The stored snapshots after a new dump: the storages it saw replaced, the rest kept as they were. */
export function mergeStorageSnapshots(prev: StorageSnapshots | undefined, dump: InventoryDump, at: number): StorageSnapshots {
  const { counts, seen } = countsByStorage(dump)
  const next: StorageSnapshots = { ...(prev ?? {}) }
  for (const s of seen) next[s] = { at, counts: counts[s] ?? {} }
  return next
}

/** Every storage's counts summed: the held counts the model reads. */
export function flattenStorageSnapshots(s: StorageSnapshots): HeldCounts {
  const out: HeldCounts = {}
  for (const st of HELD_STORAGES) {
    const snap = s[st]
    if (snap === undefined) continue
    for (const [k, n] of Object.entries(snap.counts)) out[k] = (out[k] ?? 0) + n
  }
  return out
}

/** The storages carried over from an older dump than `newest`, oldest first: the stale ones. */
export function carriedStorages(s: StorageSnapshots | undefined, newest: number | undefined): { storage: HeldStorage; at: number }[] {
  if (s === undefined || newest === undefined) return []
  const out: { storage: HeldStorage; at: number }[] = []
  for (const st of HELD_STORAGES) {
    const snap = s[st]
    if (snap !== undefined && snap.at < newest) out.push({ storage: st, at: snap.at })
  }
  return out.sort((a, b) => a.at - b.at)
}
