// shared/itemFlavor.ts — THE WORDS UNDER AN ITEM WINDOW: the page's one-line summary, and "Replaced by X." when a newer
// item replaced it (owner, 2026-12-15, Pearly Sarnak Bangle: "also it looks like it was replaced?"; `replacedBy`, both
// pages' words joined, main/itemReplaced.ts), unless the summary already says so. Every item hover and the Details
// window draw it. A leaf (type imports only), so the overlay's feed cards take it too.

import type { ItemKnowledge } from './types'

export function itemFlavor(k: Pick<ItemKnowledge, 'summary' | 'replacedBy'> | null | undefined): string | undefined {
  const by = k?.replacedBy ?? []
  const said = (k?.summary ?? '').toLowerCase()
  const missing = by.filter((n) => !said.includes(`replaced by ${n.toLowerCase()}`) && !said.includes(`replaced with ${n.toLowerCase()}`))
  if (missing.length === 0) return k?.summary
  const line = `Replaced by ${missing.join(' and ')}.`
  return k?.summary === undefined ? line : `${k.summary} ${line}`
}
