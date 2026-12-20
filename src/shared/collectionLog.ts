// shared/collectionLog.ts — THE `collectionLog` MODULE'S SHAPE, and the key its readers join on.
//
// The engine folds it (`collection_log.rs`): each `You looted a <item> from <source> and stored it in your
// collections` line, and each `... and merged it in your collections to create a <item> +N` (the book held the piece
// and the new copy raised its tier; the row carries that created tier), of this character's log (the Loot window's Auto-collect, game 2026-12-08), one row per
// base name (` +N` stripped, case folded), the latest filing kept, oldest first.
//
// THE RULE: a piece the log says went into the book is In collection at once, without waiting for its
// page's achievement (`collections/view.ts collectedItems`, read by shared/owned.ts and the Collections
// tab). A copy in the inventory export still means it was taken back out (owner, 2026-12-08: pieces come
// out at will). The `Added N items to your collections.` line is not read (owner ruling). Pure, relative
// imports.

import { ownershipKey } from './planner/ownership'

export const COLLECTION_LOG_MODULE = 'collectionLog'

/** One filing: when the log said it, the base name as the line spelled it, and the ` +N` it stated. */
export interface CollectionLogRow {
  ts: number
  item: string
  tier?: number
}

/** The `collectionLog` module's published state, oldest filing first. */
export type CollectionLogSnap = CollectionLogRow[]

const NONE: ReadonlySet<string> = new Set()

/** The +N the log stated for a piece and when (a merge's created tier, or the filed piece's own ` +N`). */
export interface LoggedTier {
  tier: number
  ts: number
}

const NO_TIERS: ReadonlyMap<string, LoggedTier> = new Map()

/** The +N each filed piece went in at, by `ownershipKey`; a row with no ` +N` stated is left out (its +N is the
 *  export's or unknown). The newest filing wins (the fold keeps one row per piece already). */
export function loggedTiers(snap: readonly CollectionLogRow[] | null | undefined): ReadonlyMap<string, LoggedTier> {
  if (snap === null || snap === undefined || snap.length === 0) return NO_TIERS
  const out = new Map<string, LoggedTier>()
  for (const r of snap) if (r.tier !== undefined) out.set(ownershipKey(r.item), { tier: r.tier, ts: r.ts })
  return out
}

/** The pieces the log filed in the book, by `ownershipKey` (the key the catalogue's names join on). */
export function loggedCollected(snap: readonly CollectionLogRow[] | null | undefined): ReadonlySet<string> {
  if (snap === null || snap === undefined || snap.length === 0) return NONE
  return new Set(snap.map((r) => ownershipKey(r.item)))
}
