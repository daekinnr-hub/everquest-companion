// chat/useChatItemSpans.ts — the item names inside one chat message, asked for only while the message is drawn.
//
// Owner, 2026-12-06 (T1): "attempt to link all, but only do it for actively shown text, no reason to create a huge
// memory hog, can we somehow dynamically make the links shown". The table already mounts only its visible rows
// (useWindowedRows), so a message asks here only when its row is on screen. The asks of one paint go to main
// together, in chunks of main's cap (askInChunks.ts; main holds the item names: shared/itemTextMatch.ts,
// src/main/itemLookup.ts `itemSpansInTexts`), and the answers sit in a small cache keyed by the message text,
// capped, oldest dropped: scrolling back is free, and the history is never matched as a whole.

import { useSyncExternalStore } from 'react'
import type { ItemSpan } from '@shared/itemTextMatch'
import { askInChunks, TEXT_ASK_CHUNK } from './askInChunks'

/** Messages kept answered; a screen is ~40 rows, so this is many screens of scrolling back. */
const CACHE_MAX = 2000

const answered = new Map<string, readonly ItemSpan[]>()
const waiting = new Set<string>()
const listeners = new Set<() => void>()
let queued: string[] = []
let version = 0

const NONE: readonly ItemSpan[] = []

function remember(text: string, spans: readonly ItemSpan[]): void {
  answered.delete(text)
  answered.set(text, spans.length === 0 ? NONE : spans)
  if (answered.size > CACHE_MAX) {
    const oldest = answered.keys().next().value
    if (oldest !== undefined) answered.delete(oldest)
  }
}

function flush(): void {
  const texts = queued
  queued = []
  if (texts.length === 0) return
  const ask = window.eq?.itemsInText
  if (typeof ask !== 'function') {
    for (const t of texts) waiting.delete(t)
    return
  }
  // in main's chunks; a text main did not answer is left unremembered, so a later paint asks for it again
  void askInChunks(texts, { cap: TEXT_ASK_CHUNK, ask, fallback: NONE, remember })
    .catch(() => 0)
    .then((remembered) => {
      for (const t of texts) waiting.delete(t)
      if (remembered === 0) return
      version++
      for (const l of listeners) l()
    })
}

function request(text: string): void {
  if (answered.has(text) || waiting.has(text)) return
  waiting.add(text)
  queued.push(text)
  // one call per paint: every row that asks in this turn of the event loop rides the same IPC
  if (queued.length === 1) setTimeout(flush, 0)
}

function subscribe(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

const snapshot = (): number => version

/** The item names in `text` (empty until main answers, and for a text with none). */
export function useChatItemSpans(text: string): readonly ItemSpan[] {
  useSyncExternalStore(subscribe, snapshot)
  const hit = answered.get(text)
  if (hit !== undefined) return hit
  request(text)
  return NONE
}
