// logStream.ts — the slice of the main app's bridge that carries WHAT THE LOG IS DOING: the active
// character being rebuilt, and (JOS-432) the offer to follow a different one.
//
// A separate file for FILE MASS, not for scope: src/preload/index.ts sits at the measured
// 400-code-line ceiling and the rule here is to SPLIT rather than ratchet (knowledge.ts, roster.ts,
// windows.ts, sounds.ts and perf.ts are the same pattern). This object is spread into that bridge,
// so `window.eq.onCharacter` is the same member it always was and no call site moved —
// `onLogSwitchNudge` simply joined the subscription it belongs beside. (`onLine`, the per-line push
// on 'log:line', is gone: main stopped sending it when the engine took the fold.)
//
// Both are one-way pushes with the same contract: subscribe, get an unsubscribe back.

import { ipcRenderer } from 'electron'
import { IPC } from '../shared/ipc'
import type { CharacterRef, LogSwitchNudge } from '../shared/types'

/**
 * ONE IPC LISTENER FOR A CHANNEL MANY FOLLOW, its subscribers in a set behind it. A dozen app-long
 * stores follow the character (moduleStore, characterEpoch, dumpStore, the quest and Sky stores...),
 * each with its remover, and past ten ipcRenderer warned of a leak on every launch
 * (`MaxListenersExceededWarning: 11 log:character listeners`). Raising ipcRenderer's limit would
 * silence that warning for every channel; this keeps it for the others. Each subscription is its
 * own entry, called in the order made, as ipcRenderer's listeners were.
 */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- `T` is the channel's payload, named by each caller (overlay.ts heldPush)
export function sharedListener<T>(
  channel: string,
  ipc: Pick<typeof ipcRenderer, 'on' | 'removeListener'> = ipcRenderer
): (cb: (value: T) => void) => () => void {
  const subs = new Set<(value: T) => void>()
  const listener = (_e: unknown, value: T): void => {
    for (const sub of [...subs]) sub(value)
  }
  return (cb) => {
    if (subs.size === 0) ipc.on(channel, listener)
    const sub = (value: T): void => cb(value)
    subs.add(sub)
    return () => {
      subs.delete(sub)
      if (subs.size === 0) ipc.removeListener(channel, listener)
    }
  }
}

const onCharacter = sharedListener<CharacterRef | null>(IPC.onCharacter)

export const logStreamBridge = {
  /** Main rebuilt the world for a character (startup, or any switch). Views re-hydrate on this. */
  onCharacter: (cb: (c: CharacterRef | null) => void): (() => void) => onCharacter(cb),
  /**
   * "Another character's log is active — switch?" (JOS-432): the attached log has been silent for
   * minutes while a sibling `eqlog_*.txt` grows.
   *
   * IT ARRIVES AT MOST ONCE PER CANDIDATE LOG PER APP SESSION, guaranteed structurally in main
   * (src/main/log/quietSwitch.ts) — so a subscriber may render it directly and needs no rate
   * limiting, no seen-set and no dedupe of its own. Nothing switches until the user says so.
   */
  onLogSwitchNudge: (cb: (n: LogSwitchNudge) => void): (() => void) => {
    const listener = (_e: unknown, n: LogSwitchNudge): void => cb(n)
    ipcRenderer.on(IPC.onLogSwitchNudge, listener)
    return () => ipcRenderer.removeListener(IPC.onLogSwitchNudge, listener)
  }
}
