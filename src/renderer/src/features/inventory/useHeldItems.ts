// inventory/useHeldItems.ts — the Inventory tab's list, live: the newest export's rows through the owned seam
// (the sheet's carry rows plus the collection book's pieces, as the Pet Den reads them; shared/owned.ts), what
// main says each is for (`items:rowFacts`, asked once per name and kept for the window), the epic list, the
// player's own marks, and what is known of its price (shared/itemPrice.ts: the most merchants paid or offered and
// his own Auction House sales from the log, the wiki's merchant value, his typed price from the Auction House watchlist).

import { useCallback, useEffect, useMemo, useState } from 'react'
import { collectionCarryRows } from '@shared/owned'
import type { CarryRow } from '@shared/carryAll'
import type { ItemRowFacts } from '@shared/itemUse'
import type { BazaarWatchlist } from '@shared/bazaarWatch'
import { logPrices, priceKey, typedPrice, type LogPrices } from '@shared/itemPrice'
import { useBazaarWatch } from '../bazaar/useBazaarWatch'
import { useAuctionHouseSnap } from '../bazaar/useParcelReads'
import { useCharacterSheet } from '../character/useCharacterSheet'
import { useGearOwnership } from '../gear/useGearOwnership'
import { useEpicOwners } from '../quests/questEpicKeepData'
import { heldItems, heldTotals, judge, namesToAsk, pageName, SOCKET_LANE, withLoadouts, type HeldItem, type JudgedItem } from './heldItems'
import { useKeepMarks, type KeepMarks } from './keepMarks'
import { useLoadoutGear, type LoadoutGearView } from './useLoadoutGear'

const NO_ROWS: readonly CarryRow[] = []

/** name -> facts, for the window's life: committed data, the same for every character. */
const FACTS = new Map<string, ItemRowFacts>()

/** Names per ask, so a first visit with a thousand names never holds main up in one piece. */
const ASK_SIZE = 250

async function askFacts(names: readonly string[]): Promise<void> {
  for (let i = 0; i < names.length; i += ASK_SIZE) {
    const got = await window.eq.itemRowFacts(names.slice(i, i + ASK_SIZE))
    for (const [name, facts] of Object.entries(got)) FACTS.set(name, facts)
  }
}

/** The facts for these items: null until every name has its answer (a failed ask stays null). */
export function useFacts(items: readonly HeldItem[]): ReadonlyMap<string, ItemRowFacts> | null {
  const [answered, setAnswered] = useState<readonly HeldItem[] | null>(null)
  const missing = useMemo(() => namesToAsk(items).filter((n) => !FACTS.has(n)), [items])
  useEffect(() => {
    if (missing.length === 0) return undefined
    let alive = true
    askFacts(missing).then(
      () => {
        if (alive) setAnswered(items)
      },
      () => undefined
    )
    return () => {
      alive = false
    }
  }, [items, missing])
  return missing.length === 0 || answered === items ? FACTS : null
}

/** One row's prices; a socket's content has none, it goes with the item it is in. */
function priced(it: JudgedItem, log: LogPrices, watch: BazaarWatchlist): JudgedItem {
  if (it.lane === SOCKET_LANE) return it
  const k = priceKey(it.item)
  const wiki = it.facts?.merchantValue ?? null
  return { ...it, prices: { typed: typedPrice(watch, it.item), sales: log.sales.get(k) ?? [], vendor: log.vendor.get(k) ?? null, wiki } }
}

export interface HeldItemsState {
  items: readonly JudgedItem[]
  /** false until the export has been looked for */
  ready: boolean
  /** there is an export to list */
  exported: boolean
  /** false while main or the quest data has not said what the items are for */
  judged: boolean
  keep: KeepMarks
  /** sets or (null) takes off his price for one of the named item, in the Auction House watchlist */
  setPrice: (name: string, price: number | null) => void
  /** what each remembered loadout has equipped (useLoadoutGear.ts) */
  gear: LoadoutGearView
  /** the classes that can wear an item, by the export's name, when its page lists them (the pending card's class check) */
  classesOf: (name: string) => readonly string[] | undefined
}

export function useHeldItems(): HeldItemsState {
  const { sheet, ready } = useCharacterSheet()
  const rows = sheet?.carry.rows ?? NO_ROWS
  const entries = useGearOwnership().payload.entries
  const held = useMemo(() => heldItems([...rows, ...collectionCarryRows(entries)]), [rows, entries])
  const facts = useFacts(held)
  const epics = useEpicOwners()
  const keep = useKeepMarks()
  // His sales with the Parcels window's reads put to them: a sale made while away it named has its price here too.
  const ah = useAuctionHouseSnap()
  const log = useMemo(() => logPrices(ah), [ah])
  const watch = useBazaarWatch()
  const gear = useLoadoutGear()
  const items = useMemo(
    () => {
      const totals = heldTotals(held)
      return held.map((it) => withLoadouts(priced(judge(it, facts?.get(it.item), epics, keep.marks), log, watch.list), gear.tags, totals))
    },
    [held, facts, epics, keep.marks, log, watch.list, gear.tags]
  )
  const classesOf = useCallback((name: string) => facts?.get(pageName(name))?.classes, [facts])
  return { items, ready, exported: sheet !== null, judged: facts !== null && epics.size > 0, keep, setPrice: watch.setPrice, gear, classesOf }
}
