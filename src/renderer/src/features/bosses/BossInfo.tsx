// BossInfo — the context that ties every boss row (List) and tile (Tile) to the detail panel on the right
// (detailStore.ts holds the rules), and the hover / focus wiring each entry spreads on itself. The circle-i
// that used to open the panel is gone (owner, 2026-12-12): resting the pointer on the boss shows it, focus
// shows it, and the panel's own pin keeps one there. A click on the entry still opens the mob page.

import { createContext, type KeyboardEvent, useContext, useSyncExternalStore } from 'react'
import { createDetailStore, shownBoss, type DetailStore } from './detailStore'

export interface DetailContextValue {
  store: DetailStore
}

const FALLBACK: DetailContextValue = { store: createDetailStore() }

export const DetailContext = createContext<DetailContextValue>(FALLBACK)

/** The board's detail store. */
export const useDetail = (): DetailContextValue => useContext(DetailContext)

/** One boss's place in the store: shown in the panel now, and pinned. Re-renders only when either flips. */
export function useDetailFlags(name: string): { shown: boolean; pinned: boolean } {
  const { store } = useDetail()
  const code = useSyncExternalStore(store.subscribe, () => {
    const s = store.get()
    return (shownBoss(s) === name ? 1 : 0) + (s.pinned === name ? 2 : 0)
  })
  return { shown: (code & 1) === 1, pinned: (code & 2) === 2 }
}

/** What a row or tile spreads on itself: the pointer's rest and the keyboard's focus show the boss; Enter opens it. */
export interface BossHoverProps {
  tabIndex: number
  'data-shown'?: 'true'
  onMouseEnter: () => void
  onMouseMove: () => void
  onMouseLeave: () => void
  onFocus: () => void
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void
}

/**
 * @param onOpen  the entry's click (the mob page): Enter or Space on the focused entry does the same
 */
export function useBossHover(name: string, onOpen: () => void): { hover: BossHoverProps; shown: boolean } {
  const { store } = useDetail()
  const { shown } = useDetailFlags(name)
  const hover: BossHoverProps = {
    tabIndex: 0,
    'data-shown': shown ? 'true' : undefined,
    onMouseEnter: () => store.enter(name),
    // every move restarts the dwell, so a pointer only passing over the entry never takes the panel
    onMouseMove: () => store.enter(name),
    onMouseLeave: () => store.leave(),
    // a control inside the entry (the notepad, the eye) focusing is the same boss
    onFocus: () => store.show(name),
    onKeyDown: (e) => {
      if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
      e.preventDefault()
      onOpen()
    }
  }
  return { hover, shown }
}
