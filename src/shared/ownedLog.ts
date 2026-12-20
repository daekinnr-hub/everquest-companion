// shared/ownedLog.ts — THE `ownedLog` MODULE'S SHAPE, and the readers that move between exports (owner, 2026-12-08:
// "analyze all the stuff from my log, anything else we need to address?").
//
// The engine folds it (`owned_log.rs`) from the character's own lines:
//   - `You have finished scribing <spell>.` / `You already have scribed the Spell: <spell> in your book.` -> `scribed`
//   - `<item> has been added to your key ring.` -> `keyRing`
//   - `You have deposited <n> <item> to your personal depot.` / `You have taken <n> <item> from your personal depot.`
//     -> `depot` (n positive for a deposit, negative for a take)
//
// THE RULE, the same for all three: a line counts only when it is NEWER than the export it would change (the spellbook
// dump's mtime, the inventory export's storage time), so an export written after the line stays the authority. Pure,
// relative imports.

import type { HeldStorage, StorageSnapshots } from './outputs/storageSnapshots'
import type { HeldCounts } from './types'
import { ownershipKey, type OwnershipEntry, type OwnershipPayload, type OwnershipRow } from './planner/ownership'

export const OWNED_LOG_MODULE = 'ownedLog'

/** One spell or key: when the latest line named it, and the name as the line spelled it. */
export interface OwnedLogNamed {
  ts: number
  name: string
}

/** One personal depot move: deposited (n > 0) or taken (n < 0). */
export interface OwnedLogDepotMove {
  ts: number
  item: string
  n: number
}

/** The `ownedLog` module's published state, each list oldest first. */
export interface OwnedLogSnap {
  scribed: OwnedLogNamed[]
  keyRing: OwnedLogNamed[]
  depot: OwnedLogDepotMove[]
}

/** The names the log saw after `since` (epoch ms; null or undefined: every one). */
function namedAfter(rows: readonly OwnedLogNamed[] | undefined, since: number | null | undefined): string[] {
  if (rows === undefined) return []
  return rows.filter((r) => since === null || since === undefined || r.ts > since).map((r) => r.name)
}

/** The spells the log saw scribed (or already in the book) after `since`: the spellbook dump's time, or every one. */
export function scribedSince(snap: OwnedLogSnap | null | undefined, since?: number | null): string[] {
  return namedAfter(snap?.scribed, since)
}

/** The spellbook dump's names with every spell the log saw scribed after the dump; the same list when none. */
export function bookWithScribed<B extends { names: string[]; at: string }>(book: B | null, snap: OwnedLogSnap | null | undefined): B | null {
  if (book === null) return null
  const at = Date.parse(book.at)
  const have = new Set(book.names.map((n) => n.toLowerCase()))
  const added = scribedSince(snap, Number.isNaN(at) ? null : at).filter((n) => !have.has(n.toLowerCase()))
  return added.length === 0 ? book : { ...book, names: [...book.names, ...added] }
}

/** One move a line makes: `n` of `key` from one storage to another, at `ts`. */
interface StorageMove {
  ts: number
  key: string
  from: HeldStorage
  to: HeldStorage
  n: number
}

/** The moves the log's depot and key ring lines make. A key the key ring already holds, or one put there before the key
 *  ring's own export, moves nothing. */
function storageMoves(snap: OwnedLogSnap, storages: StorageSnapshots | undefined): StorageMove[] {
  const out: StorageMove[] = []
  for (const m of snap.depot) {
    const key = m.item.toLowerCase()
    out.push(m.n > 0 ? { ts: m.ts, key, from: 'carried', to: 'personalDepot', n: m.n } : { ts: m.ts, key, from: 'personalDepot', to: 'carried', n: -m.n })
  }
  const ring = storages?.keyring
  for (const k of snap.keyRing) {
    const key = k.name.toLowerCase()
    if (ring !== undefined && (k.ts <= ring.at || (ring.counts[key] ?? 0) > 0)) continue
    out.push({ ts: k.ts, key, from: 'carried', to: 'keyring', n: 1 })
  }
  return out
}

/** The counts with no zero left in them. */
function positive(counts: HeldCounts): HeldCounts {
  return Object.fromEntries(Object.entries(counts).filter(([, n]) => n > 0))
}

/**
 * The per-storage counts with the log's moves after each storage's own export (the "where" hover): a deposit moves
 * copies from the bags to the personal depot, a take moves them back, and a key added to the key ring leaves the bags
 * for the key ring. A storage no export saw starts empty at `newest` (the newest export's time). The same object back
 * when no line is newer than the export it would change.
 */
export function withLoggedStorages(storages: StorageSnapshots | undefined, snap: OwnedLogSnap | null | undefined, newest: number | undefined): StorageSnapshots | undefined {
  if (snap === null || snap === undefined) return storages
  const storageAt = (st: HeldStorage): number => storages?.[st]?.at ?? newest ?? 0
  const copies = new Map<HeldStorage, HeldCounts>()
  const counts = (st: HeldStorage): HeldCounts => {
    const have = copies.get(st)
    if (have !== undefined) return have
    const fresh = { ...(storages?.[st]?.counts ?? {}) }
    copies.set(st, fresh)
    return fresh
  }
  for (const m of storageMoves(snap, storages)) {
    if (m.ts > storageAt(m.from)) counts(m.from)[m.key] = Math.max(0, (counts(m.from)[m.key] ?? 0) - m.n)
    if (m.ts > storageAt(m.to)) counts(m.to)[m.key] = (counts(m.to)[m.key] ?? 0) + m.n
  }
  if (copies.size === 0) return storages
  const out: StorageSnapshots = { ...(storages ?? {}) }
  for (const [st, c] of copies) out[st] = { at: storageAt(st), counts: positive(c) }
  return out
}

/** One `keyring` ownership row for a key the log put on the key ring after the export. The line names no key ring
 *  category, so the row has none ("your key ring"). */
function loggedKeyRow(name: string): OwnershipRow {
  return {
    key: ownershipKey(name),
    name,
    rawName: name,
    place: 'keyring',
    location: '',
    count: 1,
    section: 'KeyRing',
    exaltation: false,
    containment: 'top',
    itemId: 0,
    line: 0
  }
}

/**
 * The ownership payload with each key the log put on the key ring after the export (`loadedAt`): a bag row of it becomes
 * its key ring row (it moved), else a key ring row is added. A key the export already lists on the key ring is left
 * alone. The same payload back when there is nothing to change.
 */
export function withLoggedKeys(payload: OwnershipPayload, snap: OwnedLogSnap | null | undefined): OwnershipPayload {
  const since = payload.loadedAt === null ? null : Date.parse(payload.loadedAt)
  const keys = (snap?.keyRing ?? []).filter((k) => since === null || Number.isNaN(since) || k.ts > since)
  if (keys.length === 0) return payload
  const byKey = new Map<string, OwnershipRow[]>(payload.entries.map(([k, rows]) => [k, [...rows]]))
  let changed = false
  for (const k of keys) {
    const key = ownershipKey(k.name)
    const rows = byKey.get(key) ?? []
    if (rows.some((r) => r.place === 'keyring')) continue
    const bag = rows.findIndex((r) => r.place === 'inventory' && r.containment !== 'socket')
    if (bag >= 0) rows[bag] = { ...rows[bag], place: 'keyring', location: '' }
    else rows.push(loggedKeyRow(k.name))
    byKey.set(key, rows)
    changed = true
  }
  if (!changed) return payload
  const entries: OwnershipEntry[] = [...byKey]
  return { ...payload, entries }
}
