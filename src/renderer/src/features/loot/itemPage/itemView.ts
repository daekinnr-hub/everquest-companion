// loot/itemPage/itemView.ts — what the reader picked on an item's page: the dropper list's view and order, and which long
// lists are opened. One record per item, so Back to an item's page (from a mob, a map, another item) finds it as it was left.

import type { DropperSort, DropperView } from '@shared/itemPage'

export interface ItemView {
  droppers: DropperView
  sort: DropperSort
  /** the lists shown in full */
  mobs: boolean
  zones: boolean
  wikiZones: boolean
  quests: boolean
  recipes: boolean
  sellers: boolean
}

export const NEW_ITEM_VIEW: ItemView = { droppers: 'all', sort: 'drops', mobs: false, zones: false, wikiZones: false, quests: false, recipes: false, sellers: false }

/** By item name; an item with no record is as it opens. */
export type ItemViews = Readonly<Partial<Record<string, ItemView>>>

export type SetItemView = (change: Partial<ItemView>) => void
