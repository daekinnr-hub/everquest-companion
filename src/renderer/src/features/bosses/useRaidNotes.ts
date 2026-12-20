// bosses/useRaidNotes.ts — the Raid Targets notepad's window-side store: every boss note (shared/raidNotes.ts),
// read once from main, edited locally at once, and saved per boss after a short pause in typing (the editor
// "saves as you type" without one IPC write per key). A blur or a close flushes at once; so does leaving
// the window. One store for the window, so the row's icon, the popover and the panel never disagree.

import { useSyncExternalStore } from 'react'
import { noteFirstLine, raidNoteKey, raidNoteOf, withRaidNote, type RaidNotes } from '@shared/raidNotes'

/** How long typing may pause before the note is written (ms). */
export const NOTE_SAVE_MS = 400

/** A failed read is asked again this long after (ms), a few times: the editor waits on `ready`. */
export const NOTE_LOAD_RETRY_MS = 2000
const NOTE_LOAD_TRIES = 5

let notes: RaidNotes = {}
let ready = false
let asked = false
let tries = 0
const subs = new Set<() => void>()
/** boss key → the text waiting to be written, and its timer */
const pending = new Map<string, { name: string; text: string; timer: number }>()

function publish(next: RaidNotes): void {
  notes = next
  for (const fn of [...subs]) fn()
}

function load(): void {
  if (asked) return
  asked = true
  window.eq
    .getRaidNotes()
    .then((stored) => {
      ready = true
      tries = 0
      // an edit made before the read landed wins over the stored copy
      let merged = stored
      for (const p of pending.values()) merged = withRaidNote(merged, p.name, p.text)
      publish(merged)
    })
    .catch(() => {
      // asked again by itself, so the textarea does not stay disabled until something remounts
      asked = false
      tries++
      if (tries < NOTE_LOAD_TRIES) window.setTimeout(load, NOTE_LOAD_RETRY_MS * tries)
    })
}

function write(key: string): void {
  const p = pending.get(key)
  if (!p) return
  window.clearTimeout(p.timer)
  pending.delete(key)
  void window.eq.setRaidNote(p.name, p.text).catch(() => undefined)
}

/** Write every waiting note now (an editor's blur or close, the window going away). */
export function flushRaidNotes(): void {
  for (const key of [...pending.keys()]) write(key)
}

/** Set one boss's note: on screen at once, on disk after `NOTE_SAVE_MS` of quiet. */
export function setRaidNote(name: string, text: string): void {
  publish(withRaidNote(notes, name, text))
  const key = raidNoteKey(name)
  const prev = pending.get(key)
  if (prev) window.clearTimeout(prev.timer)
  pending.set(key, { name, text, timer: window.setTimeout(() => write(key), NOTE_SAVE_MS) })
}

// Once for the window, at module scope: a note typed in the last 400 ms is still written on the way out.
window.addEventListener('beforeunload', flushRaidNotes)

function subscribe(fn: () => void): () => void {
  subs.add(fn)
  load()
  return () => {
    subs.delete(fn)
  }
}

/** One boss's note ('' when none) and whether the stored notes have loaded. */
export function useRaidNote(name: string): { text: string; firstLine: string; ready: boolean } {
  const text = useSyncExternalStore(subscribe, () => raidNoteOf(notes, name))
  const isReady = useSyncExternalStore(subscribe, () => ready)
  return { text, firstLine: noteFirstLine(text), ready: isReady }
}
