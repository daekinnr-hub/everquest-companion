// bosses/detailStore.ts — which boss the Raid Targets detail panel shows: the pinned one, else the last
// boss the pointer rested on (or the keyboard focused), else nothing (the panel shows the summary). A small
// store rather than BossView state, so a hover re-renders the panel and never the 40-entry roster.
//
// THE RULES (owner, 2026-12-12: "hovering also shows the details on the right, and remove the i"):
//   - Resting the pointer on a boss row (List) or tile (Tile) for `HOVER_DWELL_MS` shows it. A pointer that
//     only passes over a row on its way somewhere (into the panel, across a column) does not: every move
//     restarts the wait and leaving the row cancels it. Focus shows at once (the keyboard's hover).
//   - The panel is STICKY in both views: it keeps the last boss shown, so the pointer can travel into it
//     to type a note, copy the /loc, open the map or star a drop.
//   - The panel's pin toggle keeps the pinned boss while other bosses are hovered; unpinning leaves that
//     boss showing. The panel's close (and Escape) clears both and goes back to the summary.
//
// Pure (timers injected), so tests/raidBoard.test.mts drives every rule without a DOM.

/** How long the pointer must rest on a boss before the panel follows it (ms). */
export const HOVER_DWELL_MS = 120

export interface DetailState {
  /** the last boss the pointer rested on or the keyboard focused, by target name */
  hover: string | null
  /** the pinned boss, by target name */
  pinned: string | null
}

export interface DetailTimers {
  set: (fn: () => void, ms: number) => unknown
  clear: (handle: unknown) => void
}

export interface DetailStore {
  get: () => DetailState
  subscribe: (fn: () => void) => () => void
  /** the pointer is on (or moved on) this boss: it is shown once the pointer rests for the dwell */
  enter: (name: string) => void
  /** the pointer left a boss: a dwell not yet served is dropped; what is shown stays (sticky) */
  leave: () => void
  /** show this boss now (keyboard focus) */
  show: (name: string) => void
  /** the panel's pin: pin this boss, or unpin it when it is the pin (it stays shown) */
  togglePin: (name: string) => void
  /** pin it whatever was pinned (the Tile notepad, a summary chip) */
  pin: (name: string) => void
  /** the panel's close: nothing pinned, nothing shown, the summary again */
  close: () => void
}

/** The boss the panel shows now: the pin, else the last one hovered. */
export const shownBoss = (s: DetailState): string | null => s.pinned ?? s.hover

const browserTimers: DetailTimers = {
  set: (fn, ms) => window.setTimeout(fn, ms),
  clear: (h) => window.clearTimeout(h as number)
}

export function createDetailStore(timers: DetailTimers = browserTimers): DetailStore {
  let state: DetailState = { hover: null, pinned: null }
  let pending: unknown = null
  const subs = new Set<() => void>()
  const publish = (next: DetailState): void => {
    if (next.hover === state.hover && next.pinned === state.pinned) return
    state = next
    for (const fn of [...subs]) fn()
  }
  const cancel = (): void => {
    if (pending !== null) timers.clear(pending)
    pending = null
  }
  return {
    get: () => state,
    subscribe: (fn) => {
      subs.add(fn)
      return () => {
        subs.delete(fn)
      }
    },
    enter: (name) => {
      cancel()
      if (state.hover === name) return
      pending = timers.set(() => {
        pending = null
        publish({ ...state, hover: name })
      }, HOVER_DWELL_MS)
    },
    leave: cancel,
    show: (name) => {
      cancel()
      publish({ ...state, hover: name })
    },
    togglePin: (name) => {
      cancel()
      if (state.pinned === name) publish({ hover: name, pinned: null })
      else publish({ hover: name, pinned: name })
    },
    pin: (name) => {
      cancel()
      publish({ hover: name, pinned: name })
    },
    close: () => {
      cancel()
      publish({ hover: null, pinned: null })
    }
  }
}
