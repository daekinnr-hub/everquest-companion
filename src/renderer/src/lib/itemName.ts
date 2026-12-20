import { foldItemSpelling } from '../../../shared/itemNameSpelling'
import { parseItemName } from '../../../shared/outputs/inventory'

/**
 * Item-name normalization for COUNTING (Task #42).
 *
 * EQ Legends drops upgraded `+N` variants of items broadly — `Sphinx Claw +1`,
 * `Belt of Concordance +1`, `Golden Efreeti Chestplate +1`, etc. A quest that
 * requires `Sphinx Claw` matches item names by exact lowercase, so a looted
 * `Sphinx Claw +1` would count toward NOTHING ("duplicates only complete one
 * quest"). This strips a trailing ` +<digits>` so the variant folds onto its base
 * name at the COUNTING boundary only.
 *
 * Sibling precedent: `spellCanonKey()` (Task #33) strips a trailing Roman rank for
 * spell keys. Same shape: END-anchored, word-bounded, display name untouched.
 *
 * VERIFIED SAFE against the real log: every distinct looted name ending in ` +N`
 * is an upgrade variant of a real base item (weapons, armor, jewelry); no
 * legitimate EQ item is literally named "... +N". Stripping never merges two
 * distinct items.
 *
 * Apply ONLY where held/quest counts are derived (logCounts, reconcile base,
 * quest-item matching, turn-in offered-item comparison) — NEVER at display. Loot
 * history keeps showing `Sphinx Claw +1`.
 */
export function normalizeItemName(name: string): string {
  // Trailing " +<digits>" at end-of-string only (word boundary via the space).
  return name.replace(/ \+\d+$/, '')
}

/** The keys already worked out, by name. Bounded by the distinct names a player has looted (about 3k on the owner's
 *  45k-row ledger); emptied past `KEY_MEMO_MAX` so a pathological stream cannot grow it without end. */
const KEY_MEMO = new Map<string, string>()
const KEY_MEMO_MAX = 50_000

/**
 * Lowercased, `+N`-stripped counting key for an item name, its colon spelling folded (`Spell:X` is `Spell: X`,
 * shared/itemNameSpelling.ts: the wiki drop table and the log disagree, owner 2026-12-16). Memoised by name (perf review, 2026-12-06): the held
 * counts walk the whole loot ledger several times per pickup, and the regex plus lowercase on every row was most of
 * it (one 45k-row pass 7.7 ms, memoised 2.8 ms).
 */
export function itemCountKey(name: string): string {
  let key = KEY_MEMO.get(name)
  if (key === undefined) {
    if (KEY_MEMO.size >= KEY_MEMO_MAX) KEY_MEMO.clear()
    key = foldItemSpelling(normalizeItemName(name)).toLowerCase()
    KEY_MEMO.set(name, key)
  }
  return key
}

/**
 * Re-key an inventory dump onto the counting key family (`itemCountKey`): `+N` dropped, lowercased, and the
 * export's trailing `*` row mark dropped too (`parseItemName`'s own rule). Counts of rows that fold to
 * one key add up. Lookups into the result go by `itemCountKey(name)`.
 */
export function foldInventory(inventory: Readonly<Record<string, number>>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [name, count] of Object.entries(inventory)) {
    const key = itemCountKey(parseItemName(name).base)
    out[key] = (out[key] ?? 0) + count
  }
  return out
}

/**
 * The upgrade level a display name carries: `0` for a base name, `N` for a ` +N` variant
 * (JOS-196, which folds a mob's variant loots into one drop line and orders the breakdown).
 *
 * Deliberately spelled in terms of `normalizeItemName` rather than a second ` +\d+$` regex:
 * the strip is a SUFFIX, so whatever the one regex above removed is exactly the tail this
 * reads back. One statement in the tree about what a `+N` suffix is — a second copy would be
 * free to disagree with the first about `Sword +1a`.
 */
export function itemVariantLevel(name: string): number {
  const suffix = name.slice(normalizeItemName(name).length)
  return suffix ? Number(suffix.trim().slice(1)) : 0
}
