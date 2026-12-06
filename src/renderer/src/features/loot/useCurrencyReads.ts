// useCurrencyReads — the currency window's screen reads as ONE module-scope store per character (the useWeekClears.ts
// shape: localStorage, the onCharacter re-key, the getCharacter bootstrap for a cold start). The pure half is
// currencyReads.ts. `recordCurrencyRead` is callable from outside a render, so the screen-read path can write it.

import { useSyncExternalStore } from 'react'
import { currencyReadCounts, type CurrencyShotReply } from '@shared/currencyWindow'
import { itemCountKey } from '../../lib/itemName'
import { currencyReadsStorageKey, mergeCurrencyRead, parseCurrencyReads, type CurrencyReads } from './currencyReads'

interface Snapshot {
  reads: CurrencyReads
  character: string | null
}

let snapshot: Snapshot = { reads: {}, character: null }
const listeners = new Set<() => void>()
let watching = false
let sawPush = false

function read(character: string | null): CurrencyReads {
  try {
    return parseCurrencyReads(localStorage.getItem(currencyReadsStorageKey(character)))
  } catch {
    return {}
  }
}

function emit(next: Snapshot): void {
  snapshot = next
  for (const l of [...listeners]) l()
}

const keyOf = (c: { name: string; server: string } | null): string | null => (c ? `${c.name}_${c.server}` : null)

function watch(): void {
  if (watching) return
  watching = true
  void window.eq.getCharacter().then((c) => {
    if (sawPush) return
    const character = keyOf(c)
    emit({ character, reads: read(character) })
  })
  window.eq.onCharacter((c) => {
    sawPush = true
    const character = keyOf(c)
    emit({ character, reads: read(character) })
  })
}

function subscribe(listener: () => void): () => void {
  watch()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const getSnapshot = (): Snapshot => snapshot

/** Store one read of the currency window (item key → count), only the rows it saw. */
export function recordCurrencyRead(seen: Readonly<Record<string, number>>, at: number): void {
  watch()
  const next = mergeCurrencyRead(snapshot.reads, seen, at)
  try {
    localStorage.setItem(currencyReadsStorageKey(snapshot.character), JSON.stringify(next))
  } catch {
    /* a storage that won't take the write still updates the screen for this session */
  }
  emit({ ...snapshot, reads: next })
}

/** A screen read of the currency window (a paste, or a capture's): its named rows stored; how many were. */
export function recordCurrencyShot(read: CurrencyShotReply, at: number): number {
  const counts = currencyReadCounts(read.rows, itemCountKey)
  const n = Object.keys(counts).length
  if (n > 0) recordCurrencyRead(counts, at)
  return n
}

/** The current character's reads. */
export function useCurrencyReads(): CurrencyReads {
  return useSyncExternalStore(subscribe, getSnapshot).reads
}
