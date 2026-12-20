// shared/tradeskillPlacement.ts — WHERE THE WORKBENCH'S RECIPE TABLE OPENS: the scroll position that puts
// the recipe to make next whole in view, with up to two lines of what is already trivial above it, and
// when that position is worked out again. PURE (features/tradeskills/RecipeTable.tsx `usePlacement` reads
// it; tests/tradeskillPlacement.test.mts).
//
// THE SCROLLER IS WHAT THE PANELS ABOVE LEAVE OF THE WINDOW, and they are not done when the table first
// places itself (2026-12-08, the tradeskills e2e's "the table opens on it", red alone): at 1280x860 the
// table placed itself on a 166 px scroller, with two context lines, and about 120 ms later the picked
// recipe's panel and the dump line under it had grown and left it 142 px; the next recipe ended 4 px
// below the bottom edge. So the table places itself again whenever the scroller is resized, for as long
// as the player has not scrolled it: the position it set is still the position it reads.

/** Lines of what is already trivial left in view above the line the table opens on, room allowing. */
export const CONTEXT_LINES = 2

/** The scroller's measures the placement reads: its inner height and its sticky head's. */
export interface ScrollerBox {
  clientHeight: number
  head: number
}

/** How many of the CONTEXT_LINES fit above the anchor with the anchor itself still whole in view. */
export function contextLinesThatFit(box: ScrollerBox, rowHeight: number): number {
  const room = Math.floor((box.clientHeight - box.head - rowHeight) / rowHeight)
  return Math.max(0, Math.min(CONTEXT_LINES, room))
}

/** The scrollTop that opens the table on `anchorLine` (0-based), the context that fits above it. */
export function anchorScrollTop(anchorLine: number, box: ScrollerBox, rowHeight: number): number {
  return Math.max(0, (anchorLine - contextLinesThatFit(box, rowHeight)) * rowHeight)
}

/** An anchor placement still standing: the line it opened on and the scrollTop it left. */
export interface StandingPlacement {
  line: number
  top: number
}

/**
 * On a resize of the scroller: the scrollTop to set, or null to leave it. Null when no anchor placement
 * stands (Back put the table where it was left) or when the scroller no longer reads the position the
 * placement set (the player scrolled). The line is the placement's own, so a level that rose since moves
 * the marks, never the scroll.
 */
export function reanchorTop(standing: StandingPlacement | null, scrollTop: number, box: ScrollerBox, rowHeight: number): number | null {
  if (standing?.top !== scrollTop) return null
  return anchorScrollTop(standing.line, box, rowHeight)
}
