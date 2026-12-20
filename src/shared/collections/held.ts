// shared/collections/held.ts — WHERE THE CHARACTER IN PLAY HOLDS EACH COLLECTION ITEM, from the
// ownership index of their newest `/outputfile inventory` dump (shared/planner/ownership.ts).
//
// JOINED BY THE GAME'S ITEM ID, not by name: the dump's ID column and `CollectionItems.txt` carry
// the same id, and a `+N` item keeps its base id (measured 2026-12-02: Apothic Robe +1 is 1240 in
// both). A row with no id (0) falls back to the name key.
//
// ONE CHARACTER, ON PURPOSE (owner, 2026-12-02): one character per server and no item moves between
// servers, so another character's copies can never go into this character's collection.
//
// A SOCKETED ROW IS NOT A HELD COPY: an exaltation in an item is the socket's content, so
// `containment: 'socket'` rows are skipped. A bag's contents (`bag`) count.

import type { OwnershipRow } from '../planner/ownership'
import { ownershipKey } from '../planner/ownership'
import type { CollectionCatalogue } from './catalogue'

/** `collection`: the item is in the collection book (its page is complete), from the achievements export or
 *  the log, not the inventory dump. The player moves pieces into the Collections window from bags, bank, hoard
 *  and equipment, so they leave the dump (2026-12-08, Rune Etched Armor's 7 pieces left Bank10 at its page's
 *  completion line); they can be taken out again at will, so the item is still owned (owner, 2026-12-08). A
 *  piece taken back out prints no line but shows in the dump again, and then reads only there
 *  (`view.withCollected`). */
export type HeldPlace = 'collection' | 'worn' | 'bag' | 'bank' | 'sharedBank' | 'depot' | 'hoard' | 'keyring' | 'other'

/** The order a held item is named by: in the collection first, then what you wear, the farthest storage last. */
export const HELD_ORDER: readonly HeldPlace[] = ['collection', 'worn', 'bag', 'bank', 'sharedBank', 'depot', 'hoard', 'keyring', 'other']

export const HELD_LABELS: Readonly<Record<HeldPlace, string>> = {
  collection: 'In collection',
  worn: 'Wearing',
  bag: 'In bag',
  bank: 'In bank',
  sharedBank: 'In shared bank',
  depot: 'In depot',
  hoard: "In Dragon's Hoard",
  keyring: 'On key ring',
  other: 'Held'
}

export interface HeldCopy {
  place: HeldPlace
  /** the ` +N` the dump stated; absent when none */
  tier?: number
  count: number
  /** the key ring's category (`Equipment`), for a `keyring` copy only */
  keyRing?: string
  /** a `collection` copy only: the older export its `tier` is from (tierSeen.ts); absent: +N unknown */
  tierSeenAt?: string
  /** a `collection` copy only: its `tier` is the log's (`collectionLog`), `tierSeenAt` the line's time */
  tierFromLog?: true
}

export function heldPlaceOf(row: OwnershipRow): HeldPlace {
  switch (row.place) {
    case 'equipped':
      return 'worn'
    case 'inventory':
      return 'bag'
    case 'bank':
      return 'bank'
    case 'sharedBank':
      return 'sharedBank'
    case 'personalDepot':
      return 'depot'
    case 'keyring':
      return 'keyring'
    case 'collection':
      return 'collection'
    default:
      return /^Hoard\b/i.test(row.basePlace?.raw ?? row.location) ? 'hoard' : 'other'
  }
}

/** itemId -> every copy the dump names, for the catalogue's items only. */
export function heldByItem(catalogue: CollectionCatalogue, rows: Iterable<OwnershipRow>): Map<number, HeldCopy[]> {
  const ids = new Set(catalogue.items.map((i) => i.itemId))
  const byName = new Map(catalogue.items.map((i) => [ownershipKey(i.name), i.itemId]))
  const out = new Map<number, HeldCopy[]>()
  for (const row of rows) {
    if (row.containment === 'socket') continue
    const id = row.itemId > 0 && ids.has(row.itemId) ? row.itemId : row.itemId > 0 ? undefined : byName.get(row.key)
    if (id === undefined) continue
    const copy: HeldCopy = { place: heldPlaceOf(row), count: row.count }
    if (row.tier !== undefined) copy.tier = row.tier
    if (row.keyRingCategory) copy.keyRing = row.keyRingCategory
    if (row.tierSeenAt !== undefined) copy.tierSeenAt = row.tierSeenAt
    if (row.tierFromLog === true) copy.tierFromLog = true
    const list = out.get(id)
    if (list) list.push(copy)
    else out.set(id, [copy])
  }
  for (const list of out.values()) list.sort((a, b) => HELD_ORDER.indexOf(a.place) - HELD_ORDER.indexOf(b.place))
  return out
}

/** `heldByItem` over the ownership payload's `[key, rows]` entries. */
export function heldByItemFromEntries(catalogue: CollectionCatalogue, entries: readonly (readonly [string, readonly OwnershipRow[]])[]): Map<number, HeldCopy[]> {
  return heldByItem(catalogue, entries.flatMap(([, rows]) => rows))
}

/** Where an item counts as held: its first copy in `HELD_ORDER`, or null when none. */
export function heldPlace(copies: readonly HeldCopy[] | undefined): HeldPlace | null {
  return copies && copies.length > 0 ? copies[0].place : null
}

/** "Wearing +10, In bank +4" */
export function heldLine(copies: readonly HeldCopy[] | undefined): string {
  if (!copies || copies.length === 0) return 'Missing'
  return copies.map((c) => HELD_LABELS[c.place] + (c.tier ? ` +${c.tier}` : '')).join(', ')
}

/** Two or more copies: one can go into the collection while the other stays where it is. */
export function hasSpare(copies: readonly HeldCopy[] | undefined): boolean {
  return (copies?.reduce((n, c) => n + Math.max(1, c.count), 0) ?? 0) > 1
}

/** Where a held copy waits, said to the player: "your Dragon's Hoard", "your Equipment key ring". */
function placeWords(c: HeldCopy): string | null {
  switch (c.place) {
    case 'bag':
      return 'your bags'
    case 'bank':
      return 'your bank'
    case 'sharedBank':
      return 'your shared bank'
    case 'hoard':
      return "your Dragon's Hoard"
    case 'keyring':
      return c.keyRing ? `your ${c.keyRing} key ring` : 'your key ring'
    case 'depot':
      return 'your tradeskill depot'
    default:
      return null
  }
}

/**
 * THE "MOVE IT IN" HINT for a collection item the character holds but the book has not taken
 * (owner, 2026-12-08, the ask: "In your Dragon Hoard: move it into the collection window", and the
 * same for the Equipment key ring, bank, shared bank and bags). The game pulls nothing in by itself;
 * the player moves each piece in. A piece in the book is not in the inventory export, so a copy the
 * export still names is one the book has not taken (or a spare).
 *
 * Walks the copies in `HELD_ORDER`: a worn copy is passed over (a piece you wear is not told to come
 * off; a spare in storage still gets its hint), the first storage copy names the hint, and any other
 * place met first ends it with none: an `In collection` copy of a complete page sorts ahead of every
 * storage place, and a collected piece needs no move. The depot is not one of the places the owner
 * named, so its hint says to take the piece out first. `null` when there is nothing to say.
 *
 * THE WINDOW'S "Add All From Inventory" BUTTON takes only from your bags and your bank (owner,
 * 2026-12-08, with a screenshot of the window: "it will collect from BAGS on you or in bank, but not
 * equipment or tradeskill or dragon horde"). So a piece in bags or bank says the button picks it up,
 * and a piece in the Dragon's Hoard, on a key ring or in the shared bank (not named either way, so not
 * promised) says to drag it in by hand.
 */
export function moveInHint(copies: readonly HeldCopy[] | undefined): string | null {
  for (const c of copies ?? []) {
    if (c.place === 'worn') continue
    const where = placeWords(c)
    if (where === null) return null
    const at = `${c.place === 'keyring' ? 'On' : 'In'} ${where}`
    if (c.place === 'bag' || c.place === 'bank') return `${at}: Add All From Inventory picks it up`
    if (c.place === 'depot') return `${at}: take it out to your bags, then Add All From Inventory`
    return `${at}: Add All From Inventory skips it, so drag it into the collection window`
  }
  return null
}
