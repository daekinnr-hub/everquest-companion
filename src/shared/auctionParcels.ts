// shared/auctionParcels.ts — the Parcels window's rows (shared/parcelsWindow.ts) put to the Auction House ledger (owner,
// 2026-12-18: "also if someone shows the auction window it will help us with items sold when offline"). Pure.
//
// A SALE MADE WHILE AWAY prints nothing until its money is picked up, and the pickup line names no item
// (shared/auctionHouse.ts): the ledger keeps it as money with no item. The Parcels window, read before the money is
// retrieved, says what sold and when. So each read sale names one of those rows:
//
//   AMOUNT  the parcel's `Money (Np)` is the pickup line's `Money (Np)`: both whole platinum, so they must be equal.
//   TIME    the pickup comes after the sale: the row's pickup at or after the parcel's Sent time, less SLACK_MS for the
//           two clocks (the window and the log both write the player's own clock). Of several, the earliest pickup
//           not yet named, parcels taken oldest first, so equal amounts go in order.
//
// A sale the log already has by its own line (made while logged in: same item, same money, within SLACK_MS) is that
// line, and nothing changes. A read sale nothing matches is a new sale row marked as from the Parcels window: its
// money waits at the parcel merchant, so once it is picked up, the pickup's row is named instead and the added row
// is gone, never both. A purchase parcel is the log's purchase of that item within SLACK_MS (the name may be cut, so
// the log's name need only start with it); one with none is added, with no price, since the window shows none.
//
// The same window read twice is one set of parcels: the store keys each parcel by its time, money or count, and
// name (`parcelKey`), so a second read replaces the first, and matching runs on the whole store each time, so nothing
// is counted twice.

import { listedPriceOf, type AhRow, type AuctionHouseSnap } from './auctionHouse'
import { itemBaseName, itemTierFromName } from './itemStats'
import { parcelKey, squashName, type ParcelRow } from './parcelsWindow'

/** The window's clock and the log's are the same, give or take this. */
export const SLACK_MS = 5 * 60_000

/** Read parcels as stored, by `parcelKey`. */
export type ParcelReads = Record<string, ParcelRow>

/** The newest reads kept per character, oldest dropped past it. */
const KEEP = 2000

/** A read's rows over the stored ones: the same parcel read again replaces itself. Only sales and purchases are kept. */
export function mergeParcelReads(stored: ParcelReads, rows: readonly ParcelRow[]): ParcelReads {
  const next: ParcelReads = { ...stored }
  for (const r of parcelsKept(rows)) next[parcelKey(r)] = r
  const keys = Object.keys(next)
  if (keys.length <= KEEP) return next
  const keep = new Set(
    keys
      .sort((a, b) => next[b].ts - next[a].ts)
      .slice(0, KEEP)
  )
  return Object.fromEntries(Object.entries(next).filter(([k]) => keep.has(k)))
}

/** Whether a stored value is a sale or purchase parcel with its time. */
function isParcelRead(v: unknown): v is ParcelRow {
  const r = v as Partial<ParcelRow> | null
  if (r === null || typeof r !== 'object') return false
  const timed = typeof r.ts === 'number' && Number.isFinite(r.ts) && typeof r.day === 'string' && typeof r.at === 'string'
  return (r.kind === 'sold' || r.kind === 'bought') && timed && typeof r.name === 'string'
}

/** A stored value back to reads; anything not shaped like a sale or purchase parcel is dropped. */
export function parseParcelReads(raw: string | null): ParcelReads {
  if (raw === null) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed as Record<string, unknown>).filter(([, v]) => isParcelRead(v))) as ParcelReads
  } catch {
    return {}
  }
}

/** The parcels a read keeps: its sales and purchases (a take-down's item or another player's parcel names no trade). */
export const parcelsKept = (rows: readonly ParcelRow[]): ParcelRow[] => rows.filter((r) => r.kind !== 'other')

/** Reads made before the character was known, over that character's stored ones. */
export const joinParcelReads = (stored: ParcelReads, early: ParcelReads): ParcelReads => ({ ...stored, ...early })

/** The row's name as the window would write it: ` +N` on. */
const fullName = (r: AhRow): string => (r.item === undefined ? '' : `${r.item}${(r.tier ?? 0) > 0 ? ` +${String(r.tier)}` : ''}`)

/** Whether a log name and a read one are the same item: equal, or one the column cut (at least 6 letters). */
function sameItem(logged: string, read: string): boolean {
  const [a, b] = [squashName(logged), squashName(read)]
  if (a === '' || b === '') return false
  return a === b || (b.length >= 6 && a.startsWith(b)) || (a.length >= 6 && b.startsWith(a))
}

const itemOf = (name: string): { item: string; tier: number } => ({ item: itemBaseName(name), tier: itemTierFromName(name) ?? 0 })

/** The pickup's row, named by its parcel: the sale's own time, its money's pickup kept as `paid`. */
function named(r: AhRow, p: ParcelRow): AhRow {
  const { item, tier } = itemOf(p.item ?? '')
  const net = r.net ?? p.plat ?? 0
  return { ...r, ts: p.ts, day: p.day, at: p.at, item, tier, count: p.count ?? 1, gross: listedPriceOf(net), paid: r.paid ?? r.ts, parcels: 'named' }
}

function added(p: ParcelRow): AhRow {
  const { item, tier } = itemOf(p.item ?? p.name)
  const when = { ts: p.ts, day: p.day, at: p.at, item, tier, count: p.count ?? 1, parcels: 'added' as const }
  if (p.kind === 'bought') return { ...when, kind: 'buy' }
  const net = p.plat ?? 0
  return { ...when, kind: 'sale', net, gross: listedPriceOf(net) }
}

/** The index of the row `pick` likes best among those `fits` keeps and none has claimed; -1 for none. */
function claim(rows: readonly AhRow[], taken: Set<number>, fits: (r: AhRow) => boolean, score: (r: AhRow) => number): number {
  let best = -1
  rows.forEach((r, i) => {
    if (taken.has(i) || !fits(r)) return
    if (best < 0 || score(r) < score(rows[best])) best = i
  })
  if (best >= 0) taken.add(best)
  return best
}

/**
 * The log's own trades with the read parcels put to them (the rules at the top); `ah` itself when none changes
 * anything. Rows come back in time order.
 */
export function withParcels(ah: AuctionHouseSnap | null, reads: readonly ParcelRow[]): AuctionHouseSnap | null {
  if (ah === null || reads.length === 0) return ah
  const rows = [...ah.rows]
  const taken = new Set<number>()
  const extra: AhRow[] = []
  let changed = false
  for (const p of [...reads].sort((a, b) => a.ts - b.ts)) {
    if (p.kind === 'sold' && p.plat !== undefined) {
      const amount = p.plat
      const near = (r: AhRow): number => Math.abs(r.ts - p.ts)
      const logged = claim(rows, taken, (r) => r.kind === 'sale' && r.item !== undefined && r.net === amount && near(r) <= SLACK_MS && sameItem(fullName(r), p.item ?? ''), near)
      if (logged >= 0) continue
      const away = claim(rows, taken, (r) => r.kind === 'sale' && r.item === undefined && r.net === amount && r.ts >= p.ts - SLACK_MS, (r) => r.ts)
      changed = true
      if (away >= 0) rows[away] = named(rows[away], p)
      else extra.push(added(p))
    } else if (p.kind === 'bought') {
      const near = (r: AhRow): number => Math.abs(r.ts - p.ts)
      const logged = claim(rows, taken, (r) => r.kind === 'buy' && near(r) <= SLACK_MS && sameItem(fullName(r), p.item ?? p.name), near)
      if (logged >= 0) continue
      changed = true
      extra.push(added(p))
    }
  }
  if (!changed) return ah
  return { ...ah, rows: [...rows, ...extra].sort((a, b) => a.ts - b.ts) }
}
