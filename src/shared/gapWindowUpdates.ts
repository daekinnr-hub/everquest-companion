// shared/gapWindowUpdates.ts - the Items rows for known items whose captured window the page states
// otherwise (owner, 2026-12-06, AH1; the comparison: itemWindowDiff.ts). One "Update page" row per item
// no other row names; the kept capture (itemShotsStore) is what its Copy builds the page from.

import { itemTierKey } from './itemStats'
import { logStamp } from './gapExtraItems'
import type { GapRow } from './gaps'
import { windowDiffLine, type KeptWindowUpdate } from './itemWindowDiff'

/** One row per kept update whose item no row already names (an engine, held, captured or icon row keeps its own). */
export function windowUpdateRows(kept: readonly KeptWindowUpdate[], rows: readonly GapRow[]): GapRow[] {
  const named = new Set(rows.filter((r) => r.domain === 'item').map((r) => itemTierKey(r.name)))
  return kept
    .filter((k) => !named.has(itemTierKey(k.name)))
    .map((k) => ({
      domain: 'item' as const,
      name: k.name,
      kinds: ['captured' as const],
      count: 1,
      first: logStamp(k.at),
      last: logStamp(k.at),
      details: { samples: [`Item window captured ${logStamp(k.at)}: ${windowDiffLine(k.update.diffs)}`] },
      windowUpdate: k.update
    }))
}
