// inventory/keepMarks.ts — KEEP AND JUNK, the player's own marks on what they hold (the Inventory tab, fork
// #34, 2026-12-16). Notes only: the app never sells, drops or destroys anything. Per character + server in the
// shared per-character store (lib/characterMarks.ts), one `keep:<item>` or `junk:<item>` mark each.
//
// A MARK IS ON THE NAME WITH ITS ` +N`: a spare `Cloak of Flames` can be junk while the +7 stays. It covers
// every copy of that name wherever it is, and it outlives the copy: the same junk looted again is still junk.

import { useMemo, useSyncExternalStore } from 'react'
import { createMarksStore, marksBlockedText } from '../../lib/characterMarks'

export const KEEP_MARKS_KEY = 'eq.inventory.marks.byCharacter'

export type HeldMark = 'keep' | 'junk'

const PREFIX = /^(keep|junk):(.+)$/

/** item (lowercased, ` +N` kept) -> its mark. */
export function readHeldMarks(keys: Iterable<string>): ReadonlyMap<string, HeldMark> {
  const out = new Map<string, HeldMark>()
  for (const k of keys) {
    const m = PREFIX.exec(k)
    if (m) out.set(m[2], m[1] as HeldMark)
  }
  return out
}

/** The marks after pressing `mark` on `item`: pressed again it goes, and the other one gives way. */
export function pressHeldMark(keys: readonly string[], item: string, mark: HeldMark): string[] {
  const name = item.toLowerCase()
  const had = keys.includes(`${mark}:${name}`)
  const rest = keys.filter((k) => k !== `keep:${name}` && k !== `junk:${name}`)
  return had ? rest : [...rest, `${mark}:${name}`]
}

const store = createMarksStore({ key: KEEP_MARKS_KEY, storage: () => localStorage, bridge: () => window.eq })

export interface KeepMarks {
  marks: ReadonlyMap<string, HeldMark>
  press: (item: string, mark: HeldMark) => void
  /** why the buttons are greyed (no character yet); null when they work */
  blocked: string | null
}

const press = (item: string, mark: HeldMark): void => store.edit((keys) => pressHeldMark(keys, item, mark))

export function useKeepMarks(): KeepMarks {
  const snap = useSyncExternalStore(store.subscribe, store.snapshot)
  return useMemo(() => ({ marks: readHeldMarks(snap.keys), press, blocked: marksBlockedText(snap.status, 'Keep and junk marks') }), [snap])
}
