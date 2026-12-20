// coinAttribution.ts — A MERCHANT SALE IS CREDITED TO WHERE ITS ITEMS DROPPED. Pure.
//
// THE ASK (owner, 2026-10-13): anything looted in zone A counts toward the platinum earned per
// hour in zone A. Loot carried out of a dungeon and sold in town is the dungeon's income, and a
// zone where you only sold things did not pay that coin.
//
// HOW: the coin column names the item a merchant paid for (`coinSold`, engine
// progression_ledger.rs). Each sale credits ONE pending loot of that item, the oldest you looted
// and kept and have not yet sold (first in, first out), at that loot's time; only that loot leaves
// the queue. Selling three swords one at a time credits all three to where they dropped (owner
// lead, 2026-10-13). A loot that was a stack (count > 1) is one entry, consumed whole by one sale.
// A sale with no such loot (bought and resold, or looted before the history begins) stays where
// and when it happened. Corpse coin and auto-sold loot already land where they drop.
//
// Item names join case-insensitively; the sale line is `for the <item>(s).`, the engine strips it.
//
// THE SAME PAIRING PRICES KEPT LOOT in the Leveling guide (owner, 2026-12-06): a loot a merchant
// bought is worth what that sale paid (`lootSales`), so a player who sells by hand is not valued at
// nothing for every item that never auto-sold.

import { skippedBags } from './lootDisposition'
import type { ProgressionSnap } from './progressionTypes'
import type { LootEvent } from './types'

type CoinColumns = Pick<ProgressionSnap, 'coinTs' | 'coinCopper' | 'coinSold'>

const key = (item: string): string => item.trim().toLowerCase()

/** Loot you held afterwards (bags, hoard, depot): an auto-sold, auto-collected, destroyed or combined
 *  item never reaches a merchant. */
const kept = (ev: LootEvent): boolean =>
  !skippedBags(ev) && ev.disposition !== 'destroyed' && ev.disposition !== 'combined'

/** Per item, the indexes into `loot` of the kept copies not yet sold, oldest first. */
type Pending = Map<string, number[]>

/** Queue every kept loot from `from` up to `ts`; returns where it stopped. */
function queueLoot(pending: Pending, loot: readonly LootEvent[], from: number, ts: number): number {
  let li = from
  for (; li < loot.length && loot[li].ts <= ts; li++) {
    const k = key(loot[li].item)
    // A destroy is its own later row: the copy it took never reaches a merchant, oldest first.
    if (loot[li].disposition === 'destroyed') pending.get(k)?.shift()
    if (!kept(loot[li])) continue
    const at = pending.get(k)
    if (at === undefined) pending.set(k, [li])
    else at.push(li)
  }
  return li
}

/** One coin entry, credited: a sale moved whole to the oldest pending loot it paid for (`loot`, its
 *  index), or as is (`loot` -1). */
function credit(pending: Pending, coin: { ts: number; copper: number; sold: string }): { loot: number; copper: number } {
  const loots = coin.sold === '' ? undefined : pending.get(key(coin.sold))
  return { loot: loots?.shift() ?? -1, copper: coin.copper }
}

/** Every coin entry in order, each with the loot (index) the sale paid for, -1 for none. `loot` oldest first. */
function credits(snap: CoinColumns, loot: readonly LootEvent[]): { ts: number; loot: number; copper: number }[] {
  const coinTs = snap.coinTs ?? []
  const sold = snap.coinSold ?? []
  const pending: Pending = new Map()
  const out: { ts: number; loot: number; copper: number }[] = []
  let li = 0
  for (let i = 0; i < coinTs.length; i++) {
    li = queueLoot(pending, loot, li, coinTs[i])
    out.push({ ts: coinTs[i], ...credit(pending, { ts: coinTs[i], copper: snap.coinCopper?.[i] ?? 0, sold: sold[i] ?? '' }) })
  }
  return out
}

/**
 * What a merchant paid for each kept loot it bought (copper, the whole stack), by the same pairing
 * as `attributeSales`: each sale pays for the oldest kept copy not yet sold. A loot no merchant
 * bought is absent. `loot` oldest first.
 */
export function lootSales(snap: CoinColumns, loot: readonly LootEvent[]): Map<LootEvent, number> {
  const out = new Map<LootEvent, number>()
  if (!(snap.coinSold ?? []).some((s) => s !== '')) return out
  for (const c of credits(snap, loot)) {
    const ev = loot[c.loot]
    if (ev !== undefined) out.set(ev, c.copper)
  }
  return out
}

/**
 * The snapshot with every merchant sale moved to the loot it paid for, the coin columns re-sorted
 * by time. Returns `snap` itself when there is nothing to move, so a memo keyed on it holds.
 */
export function attributeSales(snap: ProgressionSnap, loot: readonly LootEvent[]): ProgressionSnap {
  if (!(snap.coinSold ?? []).some((s) => s !== '')) return snap
  const out = credits(snap, loot).map((c) => ({ ts: loot[c.loot]?.ts ?? c.ts, copper: c.copper }))
  out.sort((a, b) => a.ts - b.ts)
  return {
    ...snap,
    coinTs: out.map((c) => c.ts),
    coinCopper: out.map((c) => c.copper),
    coinSold: out.map(() => '')
  }
}
