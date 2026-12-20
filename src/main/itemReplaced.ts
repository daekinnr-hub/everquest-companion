// itemReplaced.ts — WHAT REPLACED AN ITEM, both pages' words joined (owner, 2026-12-15, Pearly Sarnak Bangle and
// Bauble: "also it looks like it was replaced?"). A page states it from either end: the old one "Replaced by
// [[X]]", the new one "Replaces [[Y]]" (main/itemReplacedParse.ts; 37 item pages, 2026-12-15). Often only one
// end says it (Talisen, Bow of the Trailblazer replaces Adarra's bow of the Unseen, whose page is silent), so
// the answer for an item is its own `replacedBy` plus every page whose `replaces` names it.
//
// Readers: the gear index (`GearRow.replacedBy`: the Best in slot sheets leave a replaced item out unless it is
// held, shared/planner/bisSheet.ts `bisAdmits`) and the item lookup (the hover and Details say "Replaced by X").

import { itemKey, type ItemDbEntry } from './itemsDb'

/** `itemKey` of the replaced item -> the names of the items that replaced it, once each, in data order. */
export type ReplacedByIndex = ReadonlyMap<string, readonly string[]>

/** Every stated replacement, keyed by the replaced item's key (its page title and its `|itemname`). */
export function replacedByIndex(items: Readonly<Record<string, ItemDbEntry>>): ReplacedByIndex {
  const out = new Map<string, string[]>()
  const add = (oldName: string, newName: string): void => {
    const k = itemKey(oldName)
    if (k === '' || k === itemKey(newName)) return
    const list = out.get(k) ?? []
    if (!list.some((n) => itemKey(n) === itemKey(newName))) list.push(newName)
    out.set(k, list)
  }
  const seen = new Set<string>()
  for (const e of Object.values(items)) {
    if (seen.has(e.page)) continue
    seen.add(e.page)
    for (const n of e.replacedBy ?? []) {
      add(e.page, n)
      if (e.name !== undefined) add(e.name, n)
    }
    for (const old of e.replaces ?? []) add(old, e.name ?? e.page)
  }
  return out
}

/** What replaced this record's item, by its page title or its `|itemname`; empty when nothing says. */
export function replacedByOf(index: ReplacedByIndex, entry: Pick<ItemDbEntry, 'page' | 'name'>): readonly string[] {
  return index.get(itemKey(entry.page)) ?? (entry.name === undefined ? undefined : index.get(itemKey(entry.name))) ?? []
}
