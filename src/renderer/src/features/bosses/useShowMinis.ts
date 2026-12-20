// The Raid Targets toolbar's "Show mini bosses" switch (owner, 2026-12-15: "mini's should be off and toggle should be
// "show mini bosses""): one remembered word, read once on mount and written on every flip, like the board's other
// remembered choices (the mode, List / Tile, the size). Off by default. What it hides is raidBoard.ts's rule.

import { useState } from 'react'
import { useResettable } from '../../lib/useViewHistory'
import { BOSS_MINIS_KEY, parseShowMinis } from './raidBoard'

export function useShowMinis(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => parseShowMinis(localStorage.getItem(BOSS_MINIS_KEY)))
  const set = (next: boolean): void => {
    localStorage.setItem(BOSS_MINIS_KEY, next ? '1' : '0')
    setOn(next)
  }
  // The tab's Clear filters puts it back to off with the rest (nothing is hidden without a way back, 2026-12-15).
  useResettable('bosses', 'showMinis', { value: on, defaults: false, reset: () => set(false) })
  return [on, set]
}
