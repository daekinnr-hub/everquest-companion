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
//
// PROBABLY MOVED (AO1, owner 2026-12-07: "do what you think"; the case: 3 Red Dragon Scales in the bags in one export,
// moved into the Dragon's Hoard, gone from the next export, which had no Hoard rows, so the app read 0). When a new dump
// has NO Hoard and NO Depot rows, an item whose count fell in the storages both dumps saw (bags and worn, plus the bank
// and shared bank when the new dump has them), by more than the log's outflows between the two dumps explain (sold,
// destroyed, handed in, traded: `outflow`), keeps the unexplained copies in `movedUnseen`, marked "probably moved to
// your Dragon's Hoard or Depot". The next dump that has Hoard or Depot rows clears it. Held counts include it.
// Only for `eligible` items (the caller passes quest items): a tradeskill combine eats its materials and prints no line
// naming them, so for ordinary materials a fall in count is most often a combine, not a move.

import { heldCountsFromDump, type InventoryDump, type InventoryEntry } from './inventory'
import type { HeldCounts } from '../types'
import { itemTierFromName, itemTierKey } from '../itemStats'

/** A storage a field export may leave out. `carried` (worn, bags) and `keyring` (the held key rings: Equipment) are in
 *  every dump. The key ring is STORAGE, not on you (owner, 2026-12-08: items must be moved out of the Equipment key ring
 *  by hand, and the collection window's Add All skips it too). Snapshots stored before 2026-12-08 have the key ring
 *  inside `carried`; the next export read writes both apart, and an archive never fills `keyring` beside a live
 *  `carried` (archivedStorages.ts), so an old shape is never counted twice. */
export type HeldStorage = 'carried' | 'keyring' | 'bank' | 'sharedBank' | 'personalDepot' | 'hoard'

/** One storage's counts, as the newest dump that saw it wrote them. */
export interface StorageSnapshot {
  /** epoch ms that dump was generated (or read, when it cannot be dated) */
  at: number
  counts: HeldCounts
}

export type StorageSnapshots = Partial<Record<HeldStorage, StorageSnapshot>> & {
  /** copies that left the storages a dump saw with no log line saying where, while that dump had no Hoard or Depot rows:
   *  probably moved into one of them (AO1). `at` is when they were last seen. */
  movedUnseen?: StorageSnapshot
  /** items no storage names any more, by `itemTierKey`: the highest ` +N` (0 for none) the newest snapshot that still
   *  named them stated, and that snapshot's time. A piece moved into the collection book leaves every export, and its +N
   *  is read from here (shared/collections/tierSeen.ts; plan Q6, ruled 2026-12-08). Capped at TIERS_SEEN_CAP, newest kept. */
  tiersSeen?: Record<string, TierSeenAt>
  /** the pieces in the collection book (shared/owned.ts `withCollectionHeld`), added in the RENDERER from the page-done
   *  state and never persisted by main: the export never names them, yet they are owned (owner, 2026-12-08). */
  inCollection?: StorageSnapshot
}

/** One remembered +N: the tier and the epoch ms of the snapshot that stated it. */
export interface TierSeenAt {
  tier: number
  at: number
}

/** How many vanished items `tiersSeen` keeps (newest first): bounded, as sold and destroyed items vanish too. */
export const TIERS_SEEN_CAP = 3000

/** What a screen says about `movedUnseen` copies. */
export const MOVED_UNSEEN_NOTE = "probably moved to your Dragon's Hoard or Depot (not in this export)"

/** How many copies of an item (raw lowercased name, the held-count key) the log shows leaving between two dumps. */
export type OutflowSince = (key: string) => number

/** The probably-moved rule's inputs (AO1). Without them nothing is kept. */
export interface MovedRule {
  /** the log's sold, destroyed, handed-in and traded copies between the previous dump and this one */
  outflow: OutflowSince
  /** the items the rule applies to (quest items): a combine's eaten materials print no line */
  eligible: (key: string) => boolean
}

/** Reading order, and the words a screen uses for each. */
export const HELD_STORAGES: readonly HeldStorage[] = ['carried', 'keyring', 'bank', 'sharedBank', 'personalDepot', 'hoard']

export const HELD_STORAGE_LABEL: Record<HeldStorage, string> = {
  carried: 'Bags and worn',
  keyring: 'Equipment key ring',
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
  // the key ring table is in every dump, like the bags: always seen
  const rows: Partial<Record<HeldStorage, InventoryEntry[]>> = { carried: [], keyring: [] }
  for (const e of dump.items) (rows[storageOf(e)] ??= []).push(e)
  const counts: Partial<Record<HeldStorage, HeldCounts>> = {}
  for (const s of HELD_STORAGES) {
    const list = rows[s]
    if (list === undefined) continue
    // the one held-count fold, over this storage's rows; the held key rings are their own storage
    counts[s] = heldCountsFromDump({ ...dump, items: list, keyRing: s === 'keyring' ? dump.keyRing : [] })
  }
  return { counts, seen: HELD_STORAGES.filter((s) => rows[s] !== undefined) }
}

/** The storages a fall in count is judged over: bags and worn always, the banks when the new dump has them. */
const COMPARED: readonly HeldStorage[] = ['carried', 'keyring', 'bank', 'sharedBank']

function sumOver(src: Partial<Record<HeldStorage, HeldCounts | undefined>>, storages: readonly HeldStorage[]): HeldCounts {
  const out: HeldCounts = {}
  for (const st of storages) for (const [k, n] of Object.entries(src[st] ?? {})) out[k] = (out[k] ?? 0) + n
  return out
}

/** Each item's count over the storages both dumps saw: before (the previous dump) and after (this one). */
function comparedCounts(prev: StorageSnapshots, newCounts: Partial<Record<HeldStorage, HeldCounts>>, seen: readonly HeldStorage[]): { before: HeldCounts; after: HeldCounts } {
  const compared = COMPARED.filter((st) => seen.includes(st) && prev[st] !== undefined)
  return { before: sumOver(Object.fromEntries(compared.map((st) => [st, prev[st]?.counts])), compared), after: sumOver(newCounts, compared) }
}

/** The `movedUnseen` copies after a dump with no Hoard or Depot rows (AO1); undefined when there are none. */
function movedAfter(prev: StorageSnapshots, newCounts: Partial<Record<HeldStorage, HeldCounts>>, seen: readonly HeldStorage[], rule: MovedRule): StorageSnapshot | undefined {
  const { before, after } = comparedCounts(prev, newCounts, seen)
  const kept = prev.movedUnseen?.counts ?? {}
  const moved: HeldCounts = {}
  const at = (c: HeldCounts, k: string): number => c[k] ?? 0
  for (const k of new Set([...Object.keys(before), ...Object.keys(kept)])) {
    // a negative fall: copies came back into view
    const n = rule.eligible(k) ? at(kept, k) + at(before, k) - at(after, k) - rule.outflow(k) : 0
    if (n > 0) moved[k] = n
  }
  if (Object.keys(moved).length === 0) return undefined
  return { at: prev.movedUnseen?.at ?? prev.carried?.at ?? 0, counts: moved }
}

/** The `movedUnseen` copies after a dump with no Hoard or Depot rows and NO rule: the log was unreadable, or so much
 *  was written since the previous dump that its window cannot be read (the same export re-read at launch or by the
 *  reload button is the common case; review of 0.1.66). Nothing new is guessed, but a guess already made stays, less
 *  any copies that came back into view in the storages both dumps saw. */
function movedKept(prev: StorageSnapshots, newCounts: Partial<Record<HeldStorage, HeldCounts>>, seen: readonly HeldStorage[]): StorageSnapshot | undefined {
  const kept = prev.movedUnseen
  if (kept === undefined) return undefined
  const { before, after } = comparedCounts(prev, newCounts, seen)
  const moved: HeldCounts = {}
  for (const [k, n] of Object.entries(kept.counts)) {
    const left = n - Math.max(0, (after[k] ?? 0) - (before[k] ?? 0))
    if (left > 0) moved[k] = left
  }
  return Object.keys(moved).length === 0 ? undefined : { at: kept.at, counts: moved }
}

/** The stored snapshots after a new dump: the storages it saw replaced, the rest kept as they were. `rule` feeds the
 *  probably-moved rule (AO1); without it no new copy is guessed, and an earlier guess is carried forward. */
export function mergeStorageSnapshots(prev: StorageSnapshots | undefined, dump: InventoryDump, at: number, rule?: MovedRule): StorageSnapshots {
  const { counts, seen } = countsByStorage(dump)
  const next: StorageSnapshots = { ...(prev ?? {}) }
  for (const s of seen) next[s] = { at, counts: counts[s] ?? {} }
  delete next.movedUnseen
  delete next.tiersSeen
  delete next.inCollection
  // a dump with Hoard or Depot rows shows where everything is: no guess left to keep
  if (prev?.carried !== undefined && !seen.includes('hoard') && !seen.includes('personalDepot')) {
    const moved = rule !== undefined ? movedAfter(prev, counts, seen, rule) : movedKept(prev, counts, seen)
    if (moved !== undefined) next.movedUnseen = moved
  }
  const tiers = vanishedTiers(prev, next)
  if (tiers !== undefined) next.tiersSeen = tiers
  return next
}

/** Every item key a snapshot set names, with the highest +N and the newest time it was named at. */
export function namedTiers(s: StorageSnapshots | undefined): Map<string, TierSeenAt> {
  const out = new Map<string, TierSeenAt>()
  for (const [key, seen] of Object.entries(s?.tiersSeen ?? {})) out.set(key, seen)
  const snaps = [...HELD_STORAGES.map((st) => s?.[st]), s?.movedUnseen]
  for (const snap of snaps) {
    if (snap === undefined) continue
    for (const name of Object.keys(snap.counts)) {
      const key = itemTierKey(name)
      const tier = itemTierFromName(name) ?? 0
      const had = out.get(key)
      if (had === undefined || snap.at > had.at || (snap.at === had.at && tier > had.tier)) out.set(key, { tier, at: snap.at })
    }
  }
  return out
}

/** What `prev` named (its snapshots and its own `tiersSeen`) that `next`'s snapshots no longer name; undefined for none. */
function vanishedTiers(prev: StorageSnapshots | undefined, next: StorageSnapshots): Record<string, TierSeenAt> | undefined {
  if (prev === undefined) return undefined
  const { tiersSeen: _old, ...snapshots } = next
  const now = namedTiers(snapshots)
  const gone = [...namedTiers(prev)].filter(([key]) => !now.has(key)).sort((a, b) => b[1].at - a[1].at).slice(0, TIERS_SEEN_CAP)
  return gone.length === 0 ? undefined : Object.fromEntries(gone)
}

/** Every storage's counts summed: the held counts the model reads. */
export function flattenStorageSnapshots(s: StorageSnapshots): HeldCounts {
  const out: HeldCounts = {}
  for (const st of HELD_STORAGES) {
    const snap = s[st]
    if (snap === undefined) continue
    for (const [k, n] of Object.entries(snap.counts)) out[k] = (out[k] ?? 0) + n
  }
  for (const [k, n] of Object.entries(s.movedUnseen?.counts ?? {})) out[k] = (out[k] ?? 0) + n
  for (const [k, n] of Object.entries(s.inCollection?.counts ?? {})) out[k] = (out[k] ?? 0) + n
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
