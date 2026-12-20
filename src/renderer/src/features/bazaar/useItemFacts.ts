// useItemFacts — what the Auction House tab needs to know about each item: its icon (the Gear tab's look),
// whether the wiki marks it No Drop or No Trade, which "Hide No Drop" filters on, since trade chat
// sometimes offers what cannot be traded, the tradeskills and quests it is for, and its class and type
// (the filters, shared/bazaarFacts.ts).
//
// Since 2026-10-11 the whole list is asked in ONE `items:marks` call (`lib/itemMarks.ts`), which
// answers off the item database and nothing else. Before, each name went through its own
// `lookupItem`, a full knowledge record per item: a few hundred round trips on the first open,
// for two fields. The store is shared with the Loot rows, so a name either tab has asked is free.
// Class and type come the same way, in one call of their own (main/itemTradeFacts.ts says why apart).
// The image itself comes through `itemIconUrl`, the app's permanent icon cache.

import { useCallback, useEffect, useSyncExternalStore } from 'react'
import type { BazaarFacts, ItemTradeFacts } from '@shared/bazaarFacts'
import { fetchItemMarks, itemMarksOf, itemMarksVersion, subscribeItemMarks } from '../../lib/itemMarks'

export interface ItemFacts extends BazaarFacts {
  iconId?: number
}

/** name -> its class and type; a name asked and not answered yet is there as null. Asked once per app run. */
const trade = new Map<string, ItemTradeFacts | null>()
let tradeVersion = 0
const listeners = new Set<() => void>()

function fetchTradeFacts(names: readonly string[]): void {
  const missing = names.filter((n) => !trade.has(n))
  if (missing.length === 0) return
  for (const n of missing) trade.set(n, null)
  window.eq.itemTradeFacts(missing).then(
    (got) => {
      for (const n of missing) if (got[n] !== undefined) trade.set(n, got[n])
      tradeVersion++
      for (const l of listeners) l()
    },
    () => {
      // Main did not answer: ask again with the next list rather than never.
      for (const n of missing) trade.delete(n)
    }
  )
}

function subscribeTrade(l: () => void): () => void {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

function factsOf(name: string): ItemFacts | undefined {
  const m = itemMarksOf(name)
  const t = trade.get(name) ?? undefined
  if (m === undefined && t === undefined) return undefined
  return {
    ...(m?.iconId === undefined ? {} : { iconId: m.iconId }),
    noTrade: m?.noTrade ?? false,
    tradeskills: m?.tradeskills ?? [],
    quests: m?.quests ?? [],
    ...(t ?? {})
  }
}

/** Each of `names`' facts once known; undefined while asked, or for a name the DB does not know. */
export function useItemFacts(names: readonly string[]): (name: string) => ItemFacts | undefined {
  const v = useSyncExternalStore(subscribeItemMarks, itemMarksVersion)
  const tv = useSyncExternalStore(subscribeTrade, () => tradeVersion)
  useEffect(() => {
    if (names.length === 0) return
    void fetchItemMarks(names)
    fetchTradeFacts(names)
  }, [names])
  // The versions tie the reader to the stores: a settled batch hands out a new reader, so its
  // readers re-render, and every other render keeps the same one, so the tab's memos still hit.
  return useCallback((name: string) => (v + tv >= 0 ? factsOf(name) : undefined), [v, tv])
}
