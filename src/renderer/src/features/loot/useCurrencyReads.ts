// useCurrencyReads — the currency window's screen reads as ONE module-scope store per character (lib/characterLocalStore.ts:
// localStorage, the onCharacter re-key, the getCharacter bootstrap for a cold start). The pure half is
// currencyReads.ts. `recordCurrencyRead` is callable from outside a render, so the screen-read path can write it.

import { currencyReadCounts, type CurrencyShotReply } from '@shared/currencyWindow'
import { itemCountKey } from '../../lib/itemName'
import { characterLocalStore } from '../../lib/characterLocalStore'
import { currencyReadsStorageKey, joinCurrencyReads, mergeCurrencyRead, parseCurrencyReads, type CurrencyReads } from './currencyReads'

const store = characterLocalStore<CurrencyReads>({
  storageKey: currencyReadsStorageKey,
  parse: parseCurrencyReads,
  empty: {},
  join: joinCurrencyReads,
  isEmpty: (r) => Object.keys(r).length === 0
})

/** Store one read of the currency window (item key → count), only the rows it saw. */
export function recordCurrencyRead(seen: Readonly<Record<string, number>>, at: number): void {
  store.record((prev) => mergeCurrencyRead(prev, seen, at))
}

/** A screen read of the currency window (a paste, or a capture's): its named rows stored; how many were. */
export function recordCurrencyShot(read: CurrencyShotReply, at: number): number {
  const counts = currencyReadCounts(read.rows, itemCountKey)
  const n = Object.keys(counts).length
  if (n > 0) recordCurrencyRead(counts, at)
  return n
}

/** Whose reads they are (`<name>_<server>`); null until the character is known. */
export const useCurrencyReadsOwner = (): string | null => store.useOwner()

/** The current character's reads. */
export const useCurrencyReads = (): CurrencyReads => store.useValue()
