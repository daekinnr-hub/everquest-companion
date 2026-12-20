// gear/lockedItems.ts — THE ITEMS A CHARACTER HAS LOCKED IN SLOTS OF ITS BEST IN SLOT SHEET (owner, 2026-12-14: "lets
// add a Lock icon on each suggestion (primary and the 5 next bests) so someone can say no, i want this item always in
// this slot"). Per character + server like the excluded items, in the shared per-character store
// (lib/characterMarks.ts), one `cell:key` mark a lock (shared/planner/bisLocks.ts has the rules). Only this sheet reads
// it: the Pet Den's sheet has no locks.

import { useMemo, useSyncExternalStore } from 'react'
import type { GearRow } from '@shared/planner/gear'
import { lockMarks, locksFromMarks, withLock, withoutItem, withoutLock, type BisLocks } from '@shared/planner/bisLocks'
import type { PlanSlotId } from '@shared/planner/types'
import { createMarksStore, marksBlockedText } from '../../lib/characterMarks'

export const LOCKED_KEY = 'eq.gear.bisLocked.byCharacter'

export interface LockedItems {
  /** cell -> item key; stable identity until a change or a character switch, so a sound memo dependency */
  locks: BisLocks
  /** lock `row` in `cell` (`bisLocks.withLock`: a Lore item's lock elsewhere moves, a two-hander and an off hand never both) */
  lock: (cell: PlanSlotId, row: GearRow, rowOf: (key: string) => GearRow | undefined) => void
  unlock: (cell: PlanSlotId) => void
  /** unlock the item wherever it is locked (it was excluded) */
  unlockItem: (key: string) => void
  /** every lock off (the Locked chip's Unlock all) */
  unlockAll: () => void
  /** why the lock buttons are greyed (no character yet, or still reading it); null when they work */
  blocked: string | null
}

const store = createMarksStore({ key: LOCKED_KEY, storage: () => localStorage, bridge: () => window.eq })

const change = (to: (locks: BisLocks) => BisLocks): void => store.edit((marks) => lockMarks(to(locksFromMarks(marks))))

export function useLockedItems(): LockedItems {
  const snap = useSyncExternalStore(store.subscribe, store.snapshot)
  return useMemo(
    () => ({
      locks: locksFromMarks(snap.keys),
      lock: (cell, row, rowOf) => change((l) => withLock(l, cell, row, rowOf)),
      unlock: (cell) => change((l) => withoutLock(l, cell)),
      unlockItem: (key) => change((l) => withoutItem(l, key)),
      unlockAll: () => change(() => ({})),
      blocked: marksBlockedText(snap.status, 'Locked items')
    }),
    [snap]
  )
}
