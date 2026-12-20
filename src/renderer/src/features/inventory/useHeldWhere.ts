// inventory/useHeldWhere.ts — "Where: Tradeskill Depot 385 · Bank 2" for a held count's hover, in the renderer's words
// (shared/outputs/heldWhere.ts says why; owner 2026-12-07: "can we say on hover where they are please?").
//
// The index is built once per stored per-storage state (module cache keyed on its identity), so a table of rows each
// asking for its own line folds the storages once, not once per row.

import { useCallback } from 'react'
import { heldWhereIndex, heldWhereLine, type WhereIndex } from '@shared/outputs/heldWhere'
import type { StorageSnapshots } from '@shared/outputs/storageSnapshots'
import { useOwnedProgress } from '../posky/ownedProgress'
import { itemCountKey } from '../../lib/itemName'
import { formatDateTime } from '../../lib/formatDate'

let cached: { of: StorageSnapshots | undefined; index: WhereIndex } | null = null

/** The index for this per-storage state, folded by `itemCountKey`; the last one is reused while it stands. */
export function whereIndexOf(storages: StorageSnapshots | undefined): WhereIndex {
  if (cached === null || cached.of !== storages) cached = { of: storages, index: heldWhereIndex(storages, itemCountKey) }
  return cached.index
}

/** An export's time on a hover: "Dec 6, 8:12 PM". */
export const exportTime = (ms: number): string => formatDateTime(ms, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

/** The hover line for one item, as `useHeldWhere` hands it out. */
export type HeldWhere = (name: string, sinceExport?: number) => string

/** `where(name, sinceExport?)`: the hover line for one item, '' when the exports hold none and nothing came after. A table asks
 *  once and hands it to its rows (loot/LootTables.tsx): each call of this hook is another reader of what is owned. */
export function useHeldWhere(): HeldWhere {
  const [progress] = useOwnedProgress()
  const index = whereIndexOf(progress?.inventoryStorages)
  const newest = progress?.inventorySource?.generatedAt
  return useCallback(
    (name: string, sinceExport?: number) => heldWhereLine(index, itemCountKey(name), { sinceExport, newest, time: exportTime }),
    [index, newest]
  )
}
