// macros/builtInsAsk.ts — a ONE-SHOT "add the built-in macros as in-game buttons" ask from outside the tab: the title
// bar's Exports menu (owner, 2026-12-07). The menu parks the ask and switches to the Macros tab; the tab takes it once
// (it may already be open, so it listens as well as reading at mount), picks the named character's newest loadout,
// and offers the built-ins there (BuiltIns.tsx `BuiltInsOffer`). Everything after that is the tab's own flow: the
// buttons change in the app, and Review and send writes them, with its backup and its game-running rule.
//
// Session-lifetime and one slot, like maps/mapFocus.ts: no storage, no IPC. An ask nobody took is replaced by the next.

import { useEffect, useRef, useState } from 'react'

/** The character the log names, whose buttons to offer them on; null when the log names none yet. */
export interface BuiltInsAsk {
  character: string | null
  server: string | null
}

let pending: BuiltInsAsk | null = null
const listeners = new Set<() => void>()

/** Park an ask for the Macros tab; the caller then switches to the tab. */
export function parkBuiltInsAsk(ask: BuiltInsAsk): void {
  pending = ask
  for (const listener of listeners) listener()
}

/** The parked ask, handed over once. */
export function takeBuiltInsAsk(): BuiltInsAsk | null {
  const ask = pending
  pending = null
  return ask
}

/** Hands `onAsk` each parked ask (one parked before the tab mounted too) once `ready` says the tab can act on it. */
export function useBuiltInsAsk(ready: boolean, onAsk: (ask: BuiltInsAsk) => void): void {
  const [parked, setParked] = useState(0)
  const latest = useRef(onAsk)
  useEffect(() => {
    latest.current = onAsk
  })
  useEffect(() => {
    const listener = (): void => {
      setParked((n) => n + 1)
    }
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }, [])
  useEffect(() => {
    if (!ready) return
    const taken = takeBuiltInsAsk()
    if (taken !== null) latest.current(taken)
  }, [ready, parked])
}
