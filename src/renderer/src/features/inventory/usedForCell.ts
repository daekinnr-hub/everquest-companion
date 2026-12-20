// inventory/usedForCell.ts — WHAT THE USED FOR CELL MEASURES AND DRAWS, pure (tests/inventoryUsedFor.test.mts). The
// cell itself is ItemUseTags.tsx; the column is InventoryView.tsx `USE_COLUMN`, with the currency rows' own cell in
// currencyColumns.tsx.
//
// A TAG IS NEVER CUT (owner, 2026-12-17, the Inventory at a wide window: "things are cut off"; the epic chip read
// "Necromancer E...", a currency row "PoSky Plane ..."). The column fits its typical cell, but every row's tags whole,
// up to its max; a currency row's own words go into the hover when it wears a tag, so the tags say it.

import type { FitPiece } from '../../lib/columnFit'
import type { ItemUse } from '../../../../shared/itemUse'
import { cellText, type JudgedItem } from './heldItems'

/** A tag's word, as drawn (the epic chip's is the epic's own name, `epicChipLabel`). */
export const TAG_WORDS: Readonly<Record<Exclude<ItemUse, 'epic'>, string>> = { sky: 'PoSky', quest: 'quest', tradeskill: 'tradeskill', none: 'No known use', nopage: 'Not on the wiki' }

/**
 * A tag's drawn geometry beside its word. The Loot chips (epic, quest, tradeskill: KnowledgeBadge's `BADGE_SX`) are MUI's
 * small chip at 10 px, 8 px a side filled and 7 px and a 1 px border outlined: 16 px. `TagChip` (PoSky, No known use,
 * Not on the wiki) is 11 px, 6 px a side and its border: 14 px.
 */
const TAG_GEOMETRY: Readonly<Record<ItemUse, { size: number; pad: number }>> = {
  epic: { size: 10, pad: 16 },
  quest: { size: 10, pad: 16 },
  tradeskill: { size: 10, pad: 16 },
  sky: { size: 11, pad: 14 },
  none: { size: 11, pad: 14 },
  nopage: { size: 11, pad: 14 }
}

/** The gap between two tags (`gap: 0.5`). */
const TAG_GAP_PX = 4

/**
 * The cell as the column fit measures it: each tag's word, its padding and the gap before it. A tag is `whole`: the
 * column holds every row's tags, its typical cover or not (owner, 2026-12-17: "things are cut off", the epic chip
 * read "Necromancer E..."). An item with no tag measures its words, which may be cut short with the whole on hover.
 */
export function tagPieces(it: JudgedItem, epicWords: (it: JudgedItem) => string): readonly FitPiece[] {
  if (it.uses.length === 0) return [{ text: cellText(it, 'use'), size: 12 }]
  return it.uses.map((u, i) => ({ text: u === 'epic' ? epicWords(it) : TAG_WORDS[u], size: TAG_GEOMETRY[u].size, pad: TAG_GEOMETRY[u].pad + (i > 0 ? TAG_GAP_PX : 0), whole: true }))
}

/** What a currency row's Used for cell draws, and its hover. */
export interface CurrencyUseCell {
  /** `tags`: the row's tags alone; `words`: its own words, the row's other use (useCurrencyItems.ts `asItem`) */
  drawn: 'tags' | 'words'
  /** the cell's hover: its words in full, when it has any */
  title: string | undefined
}

/**
 * A currency row's Used for: with a tag, the tags alone and its own words ("Plane of Sky tests", "Spell and gear
 * upgrades") in the hover, so the PoSky or quest tag is never pushed out of the cell by words it already says; with
 * none, the words themselves, cut short with the whole on hover when the column is narrower.
 */
export function currencyUseCell(uses: readonly ItemUse[], words: string): CurrencyUseCell {
  return { drawn: uses.length > 0 ? 'tags' : 'words', title: words === '' ? undefined : words }
}
