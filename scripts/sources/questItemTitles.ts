// questItemTitles.ts - which link titles on a quest page are items: the wiki's item-title list PLUS every page items.json
// holds. The list (cache/quests/item-titles.json) is only re-listed by hand, so every item page made since read as plain
// text: at 2026-12-16 it was the 2026-10-24 list, and the quests lost their Kunark items, the Beastlord epic among them.
// items.json moves with every delta, so the two together are never older than the data they go into.

import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { titleKey } from './questPage'

const ITEMS_PATH = resolve(dirname(fileURLToPath(import.meta.url)), '../../src/main/data/items.json')

/** `listed` (lowercased titles) and the item pages of items.json, as `titleKey`s. */
export function questItemTitles(listed: Iterable<string>, itemsPath: string = ITEMS_PATH): Set<string> {
  const out = new Set(listed)
  if (!existsSync(itemsPath)) return out
  const { items } = JSON.parse(readFileSync(itemsPath, 'utf8')) as { items: Record<string, { page?: string }> }
  for (const item of Object.values(items)) if (item.page !== undefined) out.add(titleKey(item.page))
  return out
}
