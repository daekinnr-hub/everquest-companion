// useParcelReads — what the Merchant > Parcels window's reads said, kept per character (lib/characterLocalStore.ts), and
// the Auction House snapshot with them put to it (shared/auctionParcels.ts): sales made while away named, trades only
// the window shows added. Every reader of the player's own trades takes the snapshot from here (the ledger, By item,
// the Inventory tab's Bazaar price), so a named sale is the same sale everywhere (owner, 2026-12-18: "also if someone
// shows the auction window it will help us with items sold when offline").

import { useMemo } from 'react'
import { AUCTION_HOUSE_MODULE, type AuctionHouseSnap } from '@shared/auctionHouse'
import { joinParcelReads, mergeParcelReads, parcelsKept, parseParcelReads, withParcels, type ParcelReads } from '@shared/auctionParcels'
import type { ParcelsShotReply } from '@shared/parcelsWindow'
import { characterLocalStore } from '../../lib/characterLocalStore'
import { useModule } from '../../lib/useModule'

const store = characterLocalStore<ParcelReads>({
  storageKey: (character) => `eq.auction.parcelReads.${character ?? 'unknown'}`,
  parse: parseParcelReads,
  empty: {},
  join: joinParcelReads,
  isEmpty: (r) => Object.keys(r).length === 0
})

/**
 * A screen read of the Parcels window (a paste, or a capture's): its sales and purchases kept. How many, and an undo that
 * takes back the parcels this read added (a picture of another player's window would otherwise stay in the ledger).
 */
export function recordParcelsShot(read: Pick<ParcelsShotReply, 'rows'>): { n: number; undo: () => void } {
  const kept = parcelsKept(read.rows)
  let fresh: string[] | null = null
  if (kept.length > 0)
    store.record((prev) => {
      const next = mergeParcelReads(prev, kept)
      fresh ??= Object.keys(next).filter((k) => !(k in prev))
      return next
    })
  const undo = (): void => {
    const drop = new Set(fresh ?? [])
    if (drop.size > 0) store.record((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !drop.has(k))))
  }
  return { n: kept.length, undo }
}

/** The note a read leaves: how many parcels went to the Auction House tab. */
export const parcelsNote = (n: number): string => `Parcels read: ${String(n)} parcel${n === 1 ? '' : 's'} for the Auction House tab`

/** The player's own Auction House trades with the Parcels window's reads put to them; null until the module answers. */
export function useAuctionHouseSnap(): AuctionHouseSnap | null {
  const ah = useModule<AuctionHouseSnap>(AUCTION_HOUSE_MODULE)
  const reads = store.useValue()
  return useMemo(() => withParcels(ah, Object.values(reads)), [ah, reads])
}
