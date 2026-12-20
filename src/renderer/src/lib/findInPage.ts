// lib/findInPage.ts — the pure half of Ctrl+F (owner, 2026-12-09: "can we add a find feature CTRL+F to let people
// search for text on the page, I was on the quest page and wanted to find a quest step but can't search").
// The bar (components/FindBar.tsx) walks the page's text and paints matches with the CSS Custom Highlight API;
// everything it decides that does not need a DOM lives here, so node can test it.

/** What a key press asks of the find bar, or null when it is not ours. */
export type FindKeyAction = 'open' | 'next' | 'prev' | null

type KeyLike = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'defaultPrevented'>

/**
 * The window-level keys: Ctrl+F (Cmd+F on a Mac) opens, F3 / Shift+F3 step while the bar is open. A press another
 * control already took (`defaultPrevented`: the Preferences hotkey recorder) is left alone.
 */
export function findKeyAction(e: KeyLike, open: boolean): FindKeyAction {
  if (e.defaultPrevented || e.altKey) return null
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'f') return 'open'
  if (e.key === 'F3' && !e.ctrlKey && !e.metaKey) return open ? (e.shiftKey ? 'prev' : 'next') : 'open'
  return null
}

/** The bar's count: "3 of 12", "No results", or nothing before anything is typed. A capped scan says "1000+". */
export function findCountText(active: number, total: number, query: string, capped = false): string {
  if (query.trim() === '') return ''
  if (total === 0) return 'No results'
  return `${String(active + 1)} of ${String(total)}${capped ? '+' : ''}`
}

/** Every start offset of `query` in `text`, case-insensitive, non-overlapping. An empty query finds nothing. */
export function matchOffsets(text: string, query: string): number[] {
  const q = query.toLocaleLowerCase()
  if (q === '') return []
  const t = text.toLocaleLowerCase()
  const out: number[] = []
  for (let i = t.indexOf(q); i !== -1; i = t.indexOf(q, i + q.length)) out.push(i)
  return out
}

/** The next active match after a step, wrapping at both ends. */
export function stepIndex(active: number, total: number, dir: 1 | -1): number {
  if (total <= 0) return 0
  return (((active + dir) % total) + total) % total
}
