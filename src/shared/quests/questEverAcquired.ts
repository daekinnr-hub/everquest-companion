// shared/quests/questEverAcquired.ts — "did I ever get this item?" for a quest step's side panel. Pure
// (tests/questEverAcquired.test.mts).
//
// Owner, 2026-12-06, on the Warrior Epic's Heart of Frost step: "for items i've looted before but no longer in
// inventory maybe just someway to say like total looted? This way i know if i ever acquired the item or not?",
// then "in the side panel". So the step's panel, under "From your log", says every way the log shows the item
// reaching the player, all time, archives included: "Looted 3 times · last Nov 12, 2026 (Permafrost Keep)".
//
// INFORMATION ONLY. Nothing here reaches held, done or ready: held counts read the inventory export alone
// (countSource.ts, owner 2026-12-06), and an item looted months ago may long be sold, traded or handed in.
//
// NO NEW PASS OVER THE LOOT HISTORY. The loot half is the evidence's own `looted` fold (questEvidence.ts
// `lootedFrom`, which now also sums the count); the rest are the crafting module's bought and made rows and
// progression's arrival columns (given, placed in your inventory, a parcel, bought with a currency), each a few
// hundred rows, folded once per snapshot.

import type { CraftingSnap } from '../crafting'
import type { ArrivalColumns } from '../currencyWindow'
import type { QuestLootEvidence } from './types'

/** The roads other than loot, in the order the line names them. */
export type OtherRoad = 'bought' | 'crafted' | 'given' | 'received'

const ROADS: readonly OtherRoad[] = ['bought', 'crafted', 'given', 'received']

/** One road's all-time count and its newest instant (and zone, when the line's row has one). */
export interface RoadTally {
  n: number
  ts: number
  zone?: string
}

export type OtherAcquired = Partial<Record<OtherRoad, RoadTally>>

/** progression's `gotVia` word to a road: a currency buy is still a buy; a parcel and a claim arrive. */
function roadOfVia(via: string | undefined): OtherRoad {
  if (via === 'bought') return 'bought'
  if (via === 'given') return 'given'
  return 'received'
}

type Key = (name: string) => string

/** Arrival columns plus the progression row's `gotVia`. */
export type ArrivalRoads = ArrivalColumns & { gotVia?: readonly string[] }

/**
 * Every non-loot road, per item key (`key`, the Quests tab's `questCountKey`): bought from a merchant (`You purchased`),
 * crafted (successful combines), and the arrival lines. Empty without either snapshot.
 */
export function otherAcquiredFrom(crafting: CraftingSnap | null | undefined, arrivals: ArrivalRoads | null | undefined, key: Key): Record<string, OtherAcquired> {
  const out: Record<string, OtherAcquired> = {}
  const add = (item: string | undefined, road: OtherRoad, n: number, at: { ts: number | undefined; zone?: string | undefined }): void => {
    const { ts, zone } = at
    if (item === undefined || ts === undefined || n <= 0) return
    const row = (out[key(item)] ??= {})
    const prev = row[road]
    if (prev === undefined) {
      row[road] = { n, ts, ...(zone ? { zone } : {}) }
      return
    }
    prev.n += n
    if (ts > prev.ts) {
      prev.ts = ts
      if (zone) prev.zone = zone
      else delete prev.zone
    }
  }
  for (const b of crafting?.bought ?? []) add(b.item, 'bought', b.qty, { ts: b.ts, zone: b.zone })
  for (const r of crafting?.items ?? []) add(r.item, 'crafted', r.made, { ts: r.lastTs })
  ;(arrivals?.gotTs ?? []).forEach((ts, i) => add(arrivals?.gotItem?.[i], roadOfVia(arrivals?.gotVia?.[i]), Math.max(1, arrivals?.gotCount?.[i] ?? 1), { ts }))
  return out
}

const times = (n: number): string => (n === 1 ? 'once' : `${n.toLocaleString('en-US')} times`)

const day = (ts: number): string => new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

/**
 * The panel's line, or null when the log never shows the item arriving: "Looted 3 times · last Nov 12, 2026
 * (Permafrost Keep)", "Looted 2 times, bought once · last ...". "last" is the newest arrival of any road; its zone
 * shows when that row named one.
 */
export function everAcquiredLine(loot: QuestLootEvidence | undefined, other: OtherAcquired | undefined): string | null {
  const parts: string[] = []
  let last: { ts: number; zone?: string } | undefined
  const seen = (ts: number, zone?: string): void => {
    if (last === undefined || ts > last.ts) last = { ts, ...(zone ? { zone } : {}) }
  }
  const looted = loot?.count ?? 0
  if (loot !== undefined && looted > 0) {
    parts.push(`looted ${times(looted)}`)
    seen(loot.ts, loot.zone)
  }
  for (const road of ROADS) {
    const r = other?.[road]
    if (r === undefined || r.n <= 0) continue
    parts.push(`${road} ${times(r.n)}`)
    seen(r.ts, r.zone)
  }
  if (parts.length === 0 || last === undefined) return null
  const head = parts.join(', ')
  const where = last.zone === undefined ? '' : ` (${last.zone})`
  return `${head.charAt(0).toUpperCase()}${head.slice(1)} · last ${day(last.ts)}${where}`
}

/** The line when the log never shows the item arriving (owner, 2026-12-06, on Heart of Frost: a blank read as a
 *  missing feature, "did we ever add in how many i've looted for these?"). */
export const NEVER_ACQUIRED_LINE = 'Never looted (your log, all time)'
