// lib/useDragScroll.ts — press the empty background of a scrolling surface with the left button and drag: the view
// scrolls both ways, like grabbing a map (owner, 2026-12-10, for the Quests graph). The rules (what is background,
// how far is a drag) are in dragScroll.ts; this is the wiring.
//
//   const pan = useDragScroll(paneRef)
//   <Box ref={paneRef} onPointerDown={pan.onPointerDown} sx={{ ...DRAG_SCROLL_SX, overflowX: 'auto' }}>
//     <Box {...DRAG_SCROLL_STOP}>a box that is not a control but must not pan</Box>
//
// IT MOVES THE REAL SCROLLERS: sideways the nearest element from the surface up that scrolls sideways, up and down
// the nearest that scrolls up and down (for the Quests graph: the graph pane, then the app's content column). So
// the wheel, the scrollbars, a remembered scroll position (it listens to `scroll`) and the drag agree.
//
// CAPTURE ON THE FIRST REAL MOVE, NOT ON THE PRESS (maps/useMapViewport.ts has the reason): a press and release
// under the slop is a plain click where it landed. Past the slop the surface takes pointer capture, so a drag that
// crosses a box or leaves the window keeps panning until release, and the click its release would fire is eaten.
// The press is followed on `window`, not on the surface, so a release the surface never sees (let go off it before
// the slop) still ends it; a move with no button held, a cancel or the window losing focus end it too.
//
// NO TEXT SELECTION: from the press, `selectstart` is refused, and the drag clears any selection and sets
// `data-drag-scrolling` on the surface (DRAG_SCROLL_SX: "grabbing", user-select none). Set on the element, not in
// React state, so a drag re-renders nothing.

import { type PointerEvent as ReactPointerEvent, type RefObject, useCallback, useEffect, useRef } from 'react'
import { isBackgroundPress, pannedScroll, pastDragSlop, pressOnScrollbar, scrollsOn } from './dragScroll'

export interface DragScroll {
  /** the surface's own pointerdown (spread or pass as `onPointerDown`) */
  onPointerDown: (ev: ReactPointerEvent<HTMLElement>) => void
}

/** The nearest element from `el` up that scrolls on that axis, or the page's own scroller. */
function scrollerOn(el: HTMLElement, axis: 'x' | 'y'): HTMLElement | null {
  for (let n: HTMLElement | null = el; n !== null; n = n.parentElement) {
    const s = getComputedStyle(n)
    if (axis === 'x' ? scrollsOn(s.overflowX, n.scrollWidth, n.clientWidth) : scrollsOn(s.overflowY, n.scrollHeight, n.clientHeight)) return n
  }
  const page = document.scrollingElement
  return page instanceof HTMLElement ? page : null
}

/** Eat the one click a drag's release fires (it lands on the surface, which holds capture); gone after this task. */
function eatNextClick(): void {
  const eat = (e: MouseEvent): void => {
    e.stopPropagation()
    e.preventDefault()
  }
  window.addEventListener('click', eat, { capture: true, once: true })
  window.setTimeout(() => window.removeEventListener('click', eat, { capture: true }), 0)
}

interface Drag {
  xEl: HTMLElement | null
  yEl: HTMLElement | null
  left: number
  top: number
}

function startDrag(el: HTMLElement, pointerId: number): Drag {
  const xEl = scrollerOn(el, 'x')
  const yEl = scrollerOn(el, 'y')
  try {
    el.setPointerCapture(pointerId)
  } catch {
    // the pointer is already gone: the next move without a button ends the drag
  }
  el.setAttribute('data-drag-scrolling', '')
  window.getSelection()?.removeAllRanges()
  return { xEl, yEl, left: xEl?.scrollLeft ?? 0, top: yEl?.scrollTop ?? 0 }
}

function panTo(d: Drag, dx: number, dy: number): void {
  if (d.xEl !== null) d.xEl.scrollLeft = pannedScroll(d.left, dx, d.xEl.scrollWidth - d.xEl.clientWidth)
  if (d.yEl !== null) d.yEl.scrollTop = pannedScroll(d.top, dy, d.yEl.scrollHeight - d.yEl.clientHeight)
}

export function useDragScroll(surface: RefObject<HTMLElement | null>): DragScroll {
  // the running press's teardown; also run on unmount
  const end = useRef<(() => void) | null>(null)
  useEffect(() => () => end.current?.(), [])
  const onPointerDown = useCallback(
    (ev: ReactPointerEvent<HTMLElement>) => {
      const el = surface.current
      if (el === null || ev.button !== 0 || ev.pointerType === 'touch') return
      if (!isBackgroundPress(ev.target instanceof Element ? ev.target : null, el)) return
      const r = el.getBoundingClientRect()
      if (pressOnScrollbar(ev.clientX - r.left, ev.clientY - r.top, el)) return
      end.current?.()
      const id = ev.pointerId
      const x0 = ev.clientX
      const y0 = ev.clientY
      let drag: Drag | null = null
      const refuse = (e: Event): void => e.preventDefault()
      const finish = (): void => {
        window.removeEventListener('pointermove', move, true)
        window.removeEventListener('pointerup', up, true)
        window.removeEventListener('pointercancel', finish, true)
        window.removeEventListener('blur', finish)
        document.removeEventListener('selectstart', refuse, true)
        if (drag !== null) {
          el.removeAttribute('data-drag-scrolling')
          if (el.hasPointerCapture(id)) el.releasePointerCapture(id)
        }
        drag = null
        end.current = null
      }
      const move = (e: PointerEvent): void => {
        if (e.pointerId !== id) return
        // the release this listener missed (another window took it): the drag is over
        if ((e.buttons & 1) === 0) {
          finish()
          return
        }
        const dx = e.clientX - x0
        const dy = e.clientY - y0
        if (drag === null) {
          if (!pastDragSlop(dx, dy)) return
          drag = startDrag(el, id)
        }
        // against the scroll the drag started from, never the previous move's
        panTo(drag, dx, dy)
      }
      const up = (e: PointerEvent): void => {
        if (e.pointerId !== id) return
        if (drag !== null) eatNextClick()
        finish()
      }
      window.addEventListener('pointermove', move, true)
      window.addEventListener('pointerup', up, true)
      window.addEventListener('pointercancel', finish, true)
      window.addEventListener('blur', finish)
      document.addEventListener('selectstart', refuse, true)
      end.current = finish
    },
    [surface]
  )
  return { onPointerDown }
}
