// shared/tradeskillMerchant.ts — which mob catalog page a merchant's name means, so the workbench
// can draw a merchant (from the log's purchase lines, or from the recipe guide) as the standard
// mob link. Refuse over guess: a name the catalog does not hold, or holds on several pages with
// nothing to choose by, stays plain text.
//
// And which merchants stock an item (`itemSellers`): a material the wiki calls Crafted that no
// recipe makes, but a merchant sells, says "Bought from <merchant>" (owner, 2026-12-04).

import type { ItemSource } from './itemSources'
import type { MobEntry } from './mobTypes'

export type MerchantIndex = ReadonlyMap<string, readonly MobEntry[]>

const fold = (s: string): string => s.trim().toLowerCase()

/** The catalog's pages by in-game name. */
export function merchantIndex(catalog: readonly MobEntry[]): MerchantIndex {
  const out = new Map<string, MobEntry[]>()
  for (const entry of catalog) {
    const key = fold(entry.name)
    const list = out.get(key)
    if (list) list.push(entry)
    else out.set(key, [entry])
  }
  return out
}

/**
 * The page a merchant's name means: the only page of that name, or, of several, the only one
 * whose zones hold the stated zone. Null otherwise.
 */
export function merchantEntry(index: MerchantIndex, name: string, zone?: string): MobEntry | null {
  const named = index.get(fold(name)) ?? []
  if (named.length === 1) return named[0]
  if (zone === undefined) return null
  const there = named.filter((entry) => (entry.zones ?? []).some((z) => fold(z) === fold(zone)))
  return there.length === 1 ? there[0] : null
}

// ---- the merchants that stock an item ---------------------------------------------------------

/** The merchant pages by the item page titles their `|items_sold` lists (`MobEntry.sells`), folded. */
export type SellerIndex = ReadonlyMap<string, readonly MobEntry[]>

export function sellerIndex(catalog: readonly MobEntry[]): SellerIndex {
  const out = new Map<string, MobEntry[]>()
  for (const entry of catalog) {
    for (const item of entry.sells ?? []) {
      const key = fold(item)
      const list = out.get(key)
      if (list === undefined) out.set(key, [entry])
      else if (!list.includes(entry)) list.push(entry)
    }
  }
  return out
}

/**
 * The merchants the catalog says stock an item, as drop-source rows (mob, page, zones, era
 * verdict) so the material lines can cut and era-filter them like its drops. `names` are the
 * item's spellings (its name and its book key); a page is listed once.
 */
export function itemSellers(index: SellerIndex, names: readonly string[]): ItemSource[] {
  const pages = new Set<string>()
  const out: ItemSource[] = []
  for (const name of names) {
    for (const entry of index.get(fold(name)) ?? []) {
      if (pages.has(entry.page)) continue
      pages.add(entry.page)
      out.push({ mob: entry.name, mobPage: entry.page, zones: entry.zones ?? [], ...(entry.outOfEra === true ? { outOfEra: true as const, ...(entry.eraTag === undefined ? {} : { eraTag: entry.eraTag }) } : {}) })
    }
  }
  return out
}
