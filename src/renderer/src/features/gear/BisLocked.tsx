// gear/BisLocked.tsx — THE LOCKED CHIP (owner, 2026-12-15, answering "should the toolbar list every lock?": yes, built
// like "Excluded (n)"). Beside the Excluded chip, drawn only while something is locked: its list names each locked item
// with its slot and an Unlock, and "Unlock all". The locks are gear/lockedItems.ts; the lock rules planner/bisLocks.ts.

import { useMemo, type JSX } from 'react'
import type { GearRow } from '@shared/planner/gear'
import { lockList } from '@shared/planner/bisLocks'
import type { PlanSlotId } from '@shared/planner/types'
import { MarksChip, itemNames, type MarkRow } from './BisExcluded'
import { cellLabel } from './bisText'
import type { LockedItems } from './lockedItems'

/** Each lock as a row of the list, in sheet order; a key the item data no longer holds shows as itself, so it can still be unlocked. */
function useLockedRows(rows: readonly GearRow[], locks: LockedItems['locks']): MarkRow<PlanSlotId>[] {
  return useMemo(() => {
    const list = lockList(locks)
    const names = itemNames(rows, new Set(list.map((l) => l.key)))
    return list.map((l) => ({ id: l.cell, name: names.get(l.key) ?? l.key, note: cellLabel(l.cell) }))
  }, [rows, locks])
}

/** "Locked (n)", drawn only while something is: opens the list, each lock with its slot and Unlock, and Unlock all. */
export function LockedChip({ rows, locked, onOpenLoot }: { rows: readonly GearRow[]; locked: LockedItems; onOpenLoot?: (item: string) => void }): JSX.Element | null {
  const items = useLockedRows(rows, locked.locks)
  return (
    <MarksChip
      word="Locked"
      title="Items you locked in a slot: the sheet always puts them there. Click to see them and unlock them."
      rows={items}
      action={{ label: 'Unlock', run: locked.unlock }}
      all={{ label: 'Unlock all', run: locked.unlockAll }}
      testId="bis-locked"
      onOpenLoot={onOpenLoot}
    />
  )
}
