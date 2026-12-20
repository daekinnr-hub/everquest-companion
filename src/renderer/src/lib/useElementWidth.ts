// lib/useElementWidth.ts — an element's inner width, kept current as the window or the drawer changes it. One hook
// for every reader (the quest graph's What to do, the Gear table's spare room), moved here from
// features/quests/questGraphHooks.ts (2026-12-16).

import { type RefObject, useLayoutEffect, useState } from 'react'

/** An element's inner width, kept current as the window or the drawer changes it (0 until measured). */
export function useElementWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (el === null) return
    setWidth(el.clientWidth)
    if (typeof ResizeObserver === 'undefined') return
    let frame = 0
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setWidth(el.clientWidth))
    })
    ro.observe(el)
    return () => {
      ro.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [ref])
  return width
}
