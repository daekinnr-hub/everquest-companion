// shared/outputs/heldExport.ts — what a screen that counts held items says about the inventory
// export. Pure (tests/heldExportNotice.test.mts).
//
// Owner, 2026-12-06: held counts come from `/outputfile inventory` alone (the log cannot see every way
// an item leaves: traded, dropped, sold by hand), "we just need to make sure it's obvious they need to
// run that command (with the bank open, and with the dragon hoard and tradeskill depot open)". So a
// screen whose numbers read the export says, in a warning, when there is none and when the log shows
// items looted after it (they count once the player exports again). There is still no age threshold
// (lib/outputFreshness.ts: the game defines none); loot after the export is the fact that makes it old.

import type { LootEvent } from '../types'
import type { CraftingSnap } from '../crafting'
import type { ArrivalColumns } from '../currencyWindow'

export const INVENTORY_EXPORT_COMMAND = '/outputfile inventory'

/** The windows to open before typing it: the Dragon's Hoard and the depot are left out while closed
 *  (measured on the owner's dump of 2026-12-06: hoard and depot loot logged, none in the file). */
export const INVENTORY_EXPORT_WINDOWS = 'your Bank, Dragon’s Hoard and Tradeskill Depot'

export type HeldExportState = 'none' | 'looted-since' | 'fresh'

/** No export loaded, loot after it, or nothing to say. */
export function heldExportState(loaded: boolean, lootedSince: number): HeldExportState {
  if (!loaded) return 'none'
  return lootedSince > 0 ? 'looted-since' : 'fresh'
}

/** Loot lines whose item is no longer in your bags by the line itself (sold, combined, destroyed), or
 *  is a currency-tab item no export holds (the log counts those). */
const NOT_KEPT: ReadonlySet<string> = new Set(['sold', 'combined', 'destroyed', 'currency'])

/** An item that reached the bags by another road than loot, and when it last did. */
export interface AcquiredRow {
  item: string
  ts: number
}

const NO_ACQUIRED: readonly AcquiredRow[] = []

/**
 * The items that arrived without a loot line (numbers review, 2026-12-06): from the crafting module, bought from a
 * merchant (`You purchased ...`, the row's newest purchase) and combined (the row's newest combine; a failed one
 * reads as new too, which only asks for an export a little early); from progression's arrival columns (`arrivals`,
 * engine since 2026-12-06), `You have been given:`, `... has been placed in your inventory!`, a parcel delivery and
 * an item bought with a currency.
 */
export function acquiredFromCrafting(snap: CraftingSnap | null | undefined, arrivals?: ArrivalColumns | null): readonly AcquiredRow[] {
  const got = arrivals?.gotTs ?? []
  if (snap == null && got.length === 0) return NO_ACQUIRED
  const out: AcquiredRow[] = snap == null ? [] : snap.bought.map((b) => ({ item: b.item, ts: b.ts }))
  if (snap != null) for (const r of snap.items) if (r.made > 0) out.push({ item: r.item, ts: r.lastTs })
  got.forEach((ts, i) => {
    const item = arrivals?.gotItem?.[i]
    if (item !== undefined) out.push({ item, ts })
  })
  return out
}

/**
 * The items the log shows reaching your bags after the export was written (epoch ms `at`), kept ones only,
 * that `counts` says this screen counts: distinct names (the line's spelling), newest first. Loot rows, and
 * `acquired` (bought and made, `acquiredFromCrafting`). Empty with no export date.
 */
export function lootedSinceExport(
  loot: readonly LootEvent[],
  at: number | undefined,
  counts: (item: string) => boolean = () => true,
  acquired: readonly AcquiredRow[] = NO_ACQUIRED
): string[] {
  if (at === undefined) return []
  const fresh = freshRows(loot, at, acquired)
  const seen = new Set<string>()
  const out: string[] = []
  for (const e of fresh) {
    const k = e.item.toLowerCase()
    if (seen.has(k) || !counts(e.item)) continue
    seen.add(k)
    out.push(e.item)
  }
  return out
}

/** The kept loot rows and the acquired rows after `at`, newest first. */
function freshRows(loot: readonly LootEvent[], at: number, acquired: readonly AcquiredRow[]): AcquiredRow[] {
  const fresh: AcquiredRow[] = []
  for (let i = loot.length - 1; i >= 0; i--) {
    const e = loot[i]
    if (e === undefined || e.ts <= at || (e.disposition !== undefined && NOT_KEPT.has(e.disposition))) continue
    fresh.push(e)
  }
  for (const a of acquired) if (a.ts > at) fresh.push(a)
  if (acquired.length > 0) fresh.sort((a, b) => b.ts - a.ts)
  return fresh
}

/** "Bat Wing, Froglok Head and 3 more": at most `max` names. */
export function namesLine(names: readonly string[], max = 4): string {
  if (names.length <= max) return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1] ?? ''}`
  return `${names.slice(0, max).join(', ')} and ${String(names.length - max)} more`
}

export interface HeldExportWords {
  title: string
  body: string
}

/** The warning's words, or null when there is nothing to warn about. `age` is "3 hours ago" style. */
export function heldExportWords(state: HeldExportState, lootedSince: readonly string[], age: string): HeldExportWords | null {
  if (state === 'none') {
    return {
      title: `Type ${INVENTORY_EXPORT_COMMAND} in game to count the items you hold`,
      body: `Held items count only from your inventory export, and none is loaded yet. Open ${INVENTORY_EXPORT_WINDOWS} first, so their items are in it.`
    }
  }
  if (state === 'looted-since') {
    const n = lootedSince.length
    return {
      title: `New since your inventory export${age === '' ? '' : ` (${age})`}: not counted yet`,
      body: `${namesLine(lootedSince)} ${n === 1 ? 'counts' : 'count'} once you type ${INVENTORY_EXPORT_COMMAND} again, with ${INVENTORY_EXPORT_WINDOWS} open.`
    }
  }
  return null
}
