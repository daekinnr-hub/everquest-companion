// lib/AlignedGrid.tsx: a grid of cards in aligned rows, where the open card pushes only its own column down
// (lib/gridHang.ts says why). Used by Best in slot's cards on Gear and in the Pet Den (gear/BisParts.tsx `SheetGrid`).
//
// HOW: a plain CSS grid (`repeat(auto-fill, minmax(min, 1fr))`, rows as tall as their tallest item, items
// stretched), so with nothing open the rows line up with no script at all. The open card (`held`) marks its open
// part with `data-grid-extra` (GRID_EXTRA); the grid then gives its wrapper a negative bottom margin of `hang`, so the
// row is sized as if it were closed while the card draws `hang` px past the row, and moves each card under it in its
// column down by `hang` (`position: relative`, which changes no other card's place). The DOM keeps the cards in their
// given order, so Tab, screen readers and the specs' selectors read them as before.
//
// One measure pass after each render (before paint) and when a card or the grid is resized (a ResizeObserver, no
// per-frame loop): the grid's items are set to their own height for the read (`align-items: start`), read, and put
// back in the same task, so nothing is painted in between. A pass that changes nothing sets no state.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type JSX, type ReactNode } from 'react'
import { Box } from '@mui/material'
import { heldHang, trackCount } from './gridHang'

/** The attribute an item puts on its open part: what the grid lets hang below the row. */
export const GRID_EXTRA = 'data-grid-extra'

export interface GridItem {
  key: string
  node: ReactNode
}

interface Hang {
  hang: number
  below: readonly string[]
}

const NONE: Hang = { hang: 0, below: [] }

const sameHang = (a: Hang, b: Hang): boolean => a.hang === b.hang && a.below.length === b.below.length && a.below.every((k, i) => k === b.below[i])

/** px the open part adds to its item: from the bottom of what is above it (the gap included) to its own bottom. */
function extraOf(item: HTMLElement): number {
  const extra = item.querySelector<HTMLElement>(`[${GRID_EXTRA}]`)
  if (extra === null) return 0
  const box = extra.getBoundingClientRect()
  const prev = extra.previousElementSibling
  return prev === null ? box.height : box.bottom - prev.getBoundingClientRect().bottom
}

export function AlignedGrid({ items, min, gap = 8, held = null, testId }: { items: readonly GridItem[]; /** a card's least width, px */ min: number; /** px between cards */ gap?: number; held?: string | null; testId?: string }): JSX.Element {
  const gridRef = useRef<HTMLDivElement | null>(null)
  const els = useRef(new Map<string, HTMLElement>())
  const [hang, setHang] = useState<Hang>(NONE)
  const latest = useRef({ items, held })
  latest.current = { items, held }

  const measure = useCallback((): void => {
    const grid = gridRef.current
    if (grid === null) return
    const { items: list, held: hold } = latest.current
    const at = hold === null ? -1 : list.findIndex((it) => it.key === hold)
    if (at < 0) {
      setHang((prev) => (sameHang(prev, NONE) ? prev : NONE))
      return
    }
    grid.style.alignItems = 'start'
    const natural = list.map((it) => els.current.get(it.key)?.getBoundingClientRect().height ?? 0)
    const heldEl = els.current.get(list[at].key)
    const extra = heldEl === undefined ? 0 : extraOf(heldEl)
    grid.style.alignItems = ''
    const cols = trackCount(getComputedStyle(grid).gridTemplateColumns)
    const h = heldHang(natural, at, extra, cols)
    const next: Hang = { hang: Math.round(h.hang * 100) / 100, below: h.below.map((i) => list[i].key) }
    setHang((prev) => (sameHang(prev, next) ? prev : next))
  }, [])

  // After every render (a card opened, the list changed), before paint.
  useLayoutEffect(measure)

  // A card or the grid resized without a render (the window, a font, the e2e's forced narrow columns).
  const keys = items.map((it) => it.key).join('\n')
  useEffect(() => {
    const ro = new ResizeObserver(() => measure())
    if (gridRef.current !== null) ro.observe(gridRef.current)
    els.current.forEach((el) => ro.observe(el))
    return () => ro.disconnect()
  }, [measure, keys])

  const pushed = new Set(hang.below)
  const px = (n: number): string => `${String(n)}px`
  return (
    <Box
      ref={gridRef}
      data-testid={testId}
      data-grid-cols-min={min}
      style={hang.hang > 0 ? { paddingBottom: px(hang.hang) } : undefined}
      sx={{ display: 'grid', gap: px(gap), alignItems: 'stretch', gridTemplateColumns: `repeat(auto-fill, minmax(${px(min)}, 1fr))` }}
    >
      {items.map((it) => {
        const isHeld = hang.hang > 0 && it.key === held
        const down = pushed.has(it.key)
        return (
          <Box
            key={it.key}
            data-grid-item={it.key}
            ref={(el: HTMLDivElement | null) => {
              if (el === null) els.current.delete(it.key)
              else els.current.set(it.key, el)
            }}
            style={isHeld ? { marginBottom: px(-hang.hang) } : down ? { position: 'relative', top: px(hang.hang) } : undefined}
            sx={{ minWidth: 0, display: 'flex', flexDirection: 'column', '& > *': { flexGrow: 1 } }}
          >
            {it.node}
          </Box>
        )
      })}
    </Box>
  )
}
