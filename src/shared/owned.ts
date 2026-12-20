// shared/owned.ts — ITEMS IN THE COLLECTION STILL COUNT AS OWNED (plans/2026-12-08-collections-owned-items.md,
// requirements/owned-items.md). The one seam every "you own X, use it" reader goes through.
//
// The owner, 2026-12-08: collected items "can be take out and put back in at will", so a piece on a completed
// collection page is owned and usable; recommendations should say, in effect, "you have this item, we know
// because of the achievement, go ahead and use it on you or your pet as it's better than what you got".
// Taking a piece out un-completes the page in game, but the achievement stays.
//
// The inventory export never names a piece that is in the book, so the collected pieces (`collectedItems`
// in shared/collections/view.ts: a done page's pieces, and the pieces the log says Auto-collect stored in the
// book (`collectionLog`, 2026-12-08), that the export names nowhere) are added here as rows:
//   - `withCollection(payload, collected)`: the ownership payload (Gear, BiS, Plan, Effects, Gaps,
//     Collections) with one `collection` row per piece;
//   - `collectionCarryRows(entries)`: those rows as carry rows in a `collection` lane (Pets).
// And the words, so every screen says it the same way (RULES.md rule 21): `ownedNote`. The +N is the newest older
// export's that named the piece, or unknown (collections/tierSeen.ts; plan Q6, ruled 2026-12-08).

import type { CarryRow } from './carryAll'
import type { CollectedItem } from './collections/view'
import { seenExportWords, seenLogWords } from './collections/tierSeen'
import { parseItemName } from './outputs/inventory'
import type { HeldCounts, ProgressState } from './types'
import { ownershipKey, type OwnershipEntry, type OwnershipPayload, type OwnershipRow } from './planner/ownership'

/** The place's name on every screen. */
export const IN_COLLECTION = 'In collection'
/** What to do before using the piece. */
export const TAKE_OUT_OF_COLLECTION = 'take it out of the collection window'
/** The lane a collected piece rides in carry rows. */
export const COLLECTION_LANE = 'collection'
/** A collected piece's row section: no export table names it. */
export const COLLECTION_SECTION = 'Collection'

/** What a screen says about a piece from a place that needs words of its own (only the collection, today). */
export interface OwnedNote {
  /** the From / where words: "In collection" */
  source: string
  /** the step before using it: "take it out of the collection window" */
  action: string
  /** the hover sentence: why the app says you own it, and what to do */
  why: string
}

const COLLECTION_NOTE: OwnedNote = {
  source: IN_COLLECTION,
  action: TAKE_OUT_OF_COLLECTION,
  why: `This piece is in your collection book (its page's achievement, or the log's Auto-collect loot line, says so), so you own it even though your inventory export does not list it. Pieces come out and go back in at will: ${TAKE_OUT_OF_COLLECTION} to use it on you or your pet.`
}

/** The words for a place (an `OwnershipPlace` or a carry lane); null for the export's own places, which say
 *  where they are already. Every screen that recommends an owned piece reads this, so they all say the same.
 *  `copy`, when given, is the piece's row: its +N and the older export that stated it go into the hover. */
export function ownedNote(place: string, copy?: { tier?: number; tierSeenAt?: string; tierFromLog?: true }): OwnedNote | null {
  if (place !== 'collection' && place !== COLLECTION_LANE) return null
  if (copy === undefined) return COLLECTION_NOTE
  return { ...COLLECTION_NOTE, why: `${COLLECTION_NOTE.why} ${tierSentence(copy)}` }
}

/** The hover line for a piece whose first copy is in the book (Collections tab): its +N and where it is from. */
export function collectionCopyLine(copies: readonly { place: string; tier?: number; tierSeenAt?: string; tierFromLog?: true }[] | undefined): string | null {
  const first = copies?.[0]
  return first?.place === 'collection' ? tierSentence(first) : null
}

/** "Its +8 is from your inventory export of ..., the last that listed it." or "Its +N is unknown: ...". */
export function tierSentence(copy: { tier?: number; tierSeenAt?: string; tierFromLog?: true }): string {
  if (copy.tierSeenAt === undefined || copy.tier === undefined) return 'Its +N is unknown: no inventory export this app read listed it.'
  if (copy.tierFromLog === true) return `Its +${String(copy.tier)} is from your log of ${seenLogWords(copy.tierSeenAt)}, when it went into the collection.`
  return `Its +${String(copy.tier)} is from ${seenExportWords(copy.tierSeenAt)}, the last that listed it.`
}

/** The action as a sentence start: "Take it out of the collection window". */
export function actionSentence(note: OwnedNote): string {
  return note.action.charAt(0).toUpperCase() + note.action.slice(1)
}

/** One `collection` ownership row for a collected piece. */
export function collectionRow(c: CollectedItem): OwnershipRow {
  return {
    key: ownershipKey(c.name),
    name: c.name,
    rawName: c.name,
    place: 'collection',
    location: `${COLLECTION_SECTION}: ${c.pageTitle}`,
    count: 1,
    section: COLLECTION_SECTION,
    exaltation: false,
    containment: 'top',
    itemId: c.itemId,
    line: 0,
    ...(c.tier === undefined ? {} : { tier: c.tier }),
    ...(c.tierSeenAt === undefined ? {} : { tierSeenAt: c.tierSeenAt }),
    ...(c.tierFromLog === true ? { tierFromLog: true as const } : {})
  }
}

/** The payload with one `collection` row per collected piece, filed under its key beside the export's rows.
 *  The same payload object back when there is nothing to add, so a reader memoized on it does not move. */
export function withCollection(payload: OwnershipPayload, collected: readonly CollectedItem[]): OwnershipPayload {
  if (collected.length === 0) return payload
  const byKey = new Map<string, OwnershipRow[]>(payload.entries.map(([k, rows]) => [k, [...rows]]))
  for (const c of collected) {
    const row = collectionRow(c)
    const rows = byKey.get(row.key)
    if (rows) rows.push(row)
    else byKey.set(row.key, [row])
  }
  const entries: OwnershipEntry[] = [...byKey]
  return { ...payload, entries }
}

/** A `collection` lane carry row's +N and its export, for `ownedNote`: the +N rides the name (` +8`). */
export function carryCopy(c: CarryRow): { tier?: number; tierSeenAt?: string; tierFromLog?: true } {
  if (c.tierSeenAt === undefined) return {}
  return { tier: parseItemName(c.name).tier ?? 0, tierSeenAt: c.tierSeenAt, ...(c.tierFromLog === true ? { tierFromLog: true as const } : {}) }
}

/** The held counts' key for a collected piece: the export's spelling, lowercased, with its remembered ` +N`. */
function heldKey(c: CollectedItem): string {
  return (c.tier === undefined || c.tier === 0 ? c.name : `${c.name} +${String(c.tier)}`).toLowerCase()
}

/** The progress with the collection book's pieces added to the held counts (`inventory`) and as an `inCollection`
 *  storage beside the export's (path B: Quests, Sky, World map, planner progress, the "where" hovers). Read-only: the
 *  renderer never writes this back; main's stored progress stays the export's. The same object back for no piece. */
export function withCollectionHeld(p: ProgressState, collected: readonly CollectedItem[]): ProgressState {
  if (collected.length === 0) return p
  const counts: HeldCounts = {}
  for (const c of collected) counts[heldKey(c)] = (counts[heldKey(c)] ?? 0) + 1
  const inventory: HeldCounts = { ...(p.inventory ?? {}) }
  for (const [k, n] of Object.entries(counts)) inventory[k] = (inventory[k] ?? 0) + n
  const at = p.inventorySource?.generatedAt ?? p.inventorySource?.readAt ?? 0
  return { ...p, inventory, inventoryStorages: { ...(p.inventoryStorages ?? {}), inCollection: { at, counts } } }
}

/** The payload's `collection` rows (`withCollection`) as carry rows in the `collection` lane, for readers that
 *  walk carry rows (Pets). Lines count down from -1 so none meets an export line. */
export function collectionCarryRows(entries: readonly OwnershipEntry[]): CarryRow[] {
  const out: CarryRow[] = []
  for (const [, rows] of entries) {
    for (const r of rows) {
      if (r.place !== 'collection') continue
      const name = r.tier === undefined || r.tier === 0 ? r.name : `${r.name} +${String(r.tier)}`
      out.push({ name, searchKey: name.toLowerCase(), location: r.location, count: r.count, lane: COLLECTION_LANE, line: -(out.length + 1), ...(r.tierSeenAt === undefined ? {} : { tierSeenAt: r.tierSeenAt }), ...(r.tierFromLog === true ? { tierFromLog: true as const } : {}) })
    }
  }
  return out
}
