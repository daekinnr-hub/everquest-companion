// chat/useChatMentions.ts — the Chat tab's name quick filters (Mentions item / NPC / zone), asked of main lazily
// (owner, 2026-12-06: "Quick Filters: (Mentions Item) (Mentions NPC) (Mentions Zone) etc?"; and on the item links
// before it, "no reason to create a huge memory hog").
//
// HOW IT STAYS CHEAP. Nothing is asked until a name chip is switched on. Then the messages of the current selection
// are sent to main in chunks of 2,000 (main/chatMentions.ts holds the name indexes), one chunk at a time with a
// yield between, so neither process blocks for long; each answer is three bits (item, NPC, zone) kept per distinct
// message text for the session, so a chip switched off and on, another source or another channel asks only for the
// texts not yet answered, and a spam line said 500 times is asked once. The NPC/zone highlight of the rows on screen
// is a second, small ask (useChatMentionSpans), the item links' pattern.

import { useEffect, useSyncExternalStore } from 'react'
import type { MentionSpan } from '@shared/chatMentions'
import { askInChunks, TEXT_ASK_CHUNK } from './askInChunks'

/** Texts per ask: main's cap (main/chatMentions.ts MENTION_ASK_MAX). */
const CHUNK = 2000

const known = new Map<string, number>()
const queued = new Set<string>()
let queue: string[] = []
let walking = false
let version = 0
const listeners = new Set<() => void>()

function notify(): void {
  version++
  for (const l of listeners) l()
}

const yieldTurn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

/** One chunk's answer from main; an error or a missing bridge answers "no names" rather than stalling the walk. */
async function askChunk(chunk: readonly string[]): Promise<number[]> {
  const ask = window.eq?.chatMentionBits
  if (typeof ask !== 'function') return []
  try {
    return await ask([...chunk])
  } catch {
    return []
  }
}

async function walk(): Promise<void> {
  walking = true
  try {
    while (queue.length > 0) {
      const chunk = queue.slice(0, CHUNK)
      queue = queue.slice(CHUNK)
      const answer = await askChunk(chunk)
      chunk.forEach((t, i) => {
        known.set(t, answer[i] ?? 0)
        queued.delete(t)
      })
      notify()
      await yieldTurn()
    }
  } finally {
    walking = false
  }
}

function enqueue(texts: readonly string[]): void {
  let added = false
  for (const t of texts) {
    if (known.has(t) || queued.has(t)) continue
    queued.add(t)
    queue.push(t)
    added = true
  }
  if (added) notify()
  if (added && !walking) void walk()
}

function subscribe(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

const snapshot = (): number => version

export interface ChatNameBits {
  /** a text's name bits (NAME_BIT), or undefined while main has not answered it */
  bitsOf: (text: string) => number | undefined
  /** texts still waiting for main */
  pending: number
  /** moves whenever answers land: a memo key */
  version: number
}

const bitsOf = (text: string): number | undefined => known.get(text)

/** The name bits of `texts`, asked of main only while `wanted` (a name chip is on). */
export function useChatNameBits(texts: readonly string[], wanted: boolean): ChatNameBits {
  const v = useSyncExternalStore(subscribe, snapshot)
  useEffect(() => {
    if (wanted) enqueue(texts)
  }, [texts, wanted])
  return { bitsOf, pending: queued.size, version: v }
}

// ---- the NPC/zone names of the rows on screen, for the highlight ----

const SPAN_CACHE_MAX = 2000
const spanAnswers = new Map<string, readonly MentionSpan[]>()
const spanWaiting = new Set<string>()
let spanQueued: string[] = []
const NONE: readonly MentionSpan[] = []

function rememberSpans(text: string, spans: readonly MentionSpan[]): void {
  spanAnswers.delete(text)
  spanAnswers.set(text, spans.length === 0 ? NONE : spans)
  if (spanAnswers.size > SPAN_CACHE_MAX) {
    const oldest = spanAnswers.keys().next().value
    if (oldest !== undefined) spanAnswers.delete(oldest)
  }
}

function flushSpans(): void {
  const texts = spanQueued
  spanQueued = []
  if (texts.length === 0) return
  const ask = window.eq?.chatMentionSpans
  if (typeof ask !== 'function') {
    for (const t of texts) spanWaiting.delete(t)
    return
  }
  // in main's chunks (SPAN_ASK_MAX); a text main did not answer is not cached, so a later paint asks again
  void askInChunks(texts, { cap: TEXT_ASK_CHUNK, ask, fallback: NONE, remember: rememberSpans })
    .catch(() => 0)
    .then((remembered) => {
      for (const t of texts) spanWaiting.delete(t)
      if (remembered > 0) notify()
    })
}

/** The NPC and zone names in `text` while `enabled` (an NPC or zone chip is on); empty otherwise. */
export function useChatMentionSpans(text: string, enabled: boolean): readonly MentionSpan[] {
  useSyncExternalStore(subscribe, snapshot)
  if (!enabled) return NONE
  const hit = spanAnswers.get(text)
  if (hit !== undefined) return hit
  if (!spanWaiting.has(text)) {
    spanWaiting.add(text)
    spanQueued.push(text)
    // one ask per paint, as the item links do
    if (spanQueued.length === 1) setTimeout(flushSpans, 0)
  }
  return NONE
}
