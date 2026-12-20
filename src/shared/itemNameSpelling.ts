// shared/itemNameSpelling.ts — ONE SPELLING FOLD for the item-name join keys (owner, 2026-12-16, on Arch Inspector
// Nibi`zi's mob page: the wiki's drop table writes "Spell:Dead Men Floating", the log and the item page "Spell: Dead
// Men Floating", so the page listed it twice: once under Drops with no "seen by you", once under "Also looted by you").
//
// Every counting key folds through this before it lowers the case: the renderer's `itemCountKey` (lib/itemName.ts),
// the shared `itemTierKey` and `itemBaseName`-keyed `sourceItemKey` (itemStats.ts, itemSources.ts), main's
// `itemsDb.itemKey`, and the mob cards' `tierFoldKey` (mobDrops.ts). Display names are never touched (law 2).
//
// The rule: a colon is followed by exactly one space ("Spell:X", "Spell:  X" → "Spell: X"). No two items differ only
// there. A colon at the very end stays as it is.
//
// Pure, no imports; tests/itemNameSpelling.test.mts.

/** `Spell:Dead Men Floating` → `Spell: Dead Men Floating`; any other name unchanged. */
export function foldItemSpelling(name: string): string {
  return name.includes(':') ? name.replace(/:\s*(?=\S)/g, ': ') : name
}
