// shared/itemTierName.ts — AN ITEM'S TIER IN ITS NAME: `Shin Greaves +2`, `Shin Greaves +3 (Exaltation)`. The one rule the
// drop upload (main/dropObs/events.ts, which re-exports these) and the mob cards' drop lists (shared/mobDrops.ts: a
// tiered copy counts on its base item's row, owner 2026-12-15) read, so the two never disagree on what a tier is.
//
// Pure, no imports; tests/dropObsEvents.test.mts and tests/mobDrops.test.mts.

/** The name, then a ` +N` tier tail (0..10), with or without ` (Exaltation)`. */
const TIER_TAIL = /^(.+?)\s*\+(10|[0-9])(?:\s*\(Exaltation\))?$/i

/** `Shin Greaves +2` → 2; `Shin Greaves +3 (Exaltation)` → 3; anything else → null. Tiers run 0..10. */
export function itemTier(item: string): number | null {
  const m = TIER_TAIL.exec(item.trim())
  return m !== null && m[1].trim() !== '' ? Number(m[2]) : null
}

/** `Shin Greaves +2` → `Shin Greaves`: the name every tier shares, case kept; the name itself when it
 *  has no tier. The wiki keeps a report with no `itemTitle` under this raw name and never strips a
 *  tier, so a ` +N` here would file each tier as an item of its own (a red link). No item page title
 *  ends in ` +N` (items.json, 2026-12-04). */
export function itemBaseName(item: string): string {
  const m = TIER_TAIL.exec(item.trim())
  return m !== null && m[1].trim() !== '' ? m[1].trim() : item.trim()
}
