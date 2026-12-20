// Pure rules for how ChipMultiSelect draws its picks: a few chips, then one "+N" for the rest, and
// no placeholder once something is picked (it only ever showed as a cut-off "e…" beside the chips).

/** How many chips a closed-list picker draws before it rolls the rest into "+N". */
export const CHIP_TAG_LIMIT = 2

export interface TagSplit {
  /** how many leading picks draw as chips */
  shown: number
  /** how many picks are rolled into the "+N" chip (0 = no chip) */
  hidden: number
}

export function splitTags(count: number, limit: number = CHIP_TAG_LIMIT): TagSplit {
  const shown = Math.max(0, Math.min(count, limit))
  return { shown, hidden: count - shown }
}

/** The placeholder to hand the text field: none once anything is picked. */
export function pickerPlaceholder(count: number, placeholder: string | undefined): string | undefined {
  return count > 0 ? undefined : placeholder
}

/** The accessible name of a "+N" chip: how many are folded away and which ones. */
export function moreLabel(hidden: number, labels: readonly string[]): string {
  return `${String(hidden)} more: ${labels.join(', ')}`
}
