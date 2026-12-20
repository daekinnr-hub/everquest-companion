// lib/dragScroll.ts — the rules of "grab the background and drag" over a SCROLLER (useDragScroll.ts), pure so they
// are unit-tested without a DOM (`tests/dragScroll.test.mts`). The map tabs pan a drawn view of their own
// (maps/useMapViewport.ts, maps/world/useWorldView.ts); this moves the real scrollers the wheel and the scrollbars
// move, so their positions and anything that remembers them stay one truth.
//
// WHAT IS BACKGROUND: a press whose target sits inside the surface with nothing between it and the surface that
// answers a press of its own: no button, link, form field, label, editable text, nothing with an interactive role,
// and nothing marked `data-drag-scroll="stop"` (a box that is not a control but must not pan: a quest step's box).
// A target outside the surface's DOM (a hover card portaled to <body>, whose React events still bubble up through
// the surface) is never background. Neither is a press on the surface's own scrollbar.
//
// HOW FAR IS A DRAG: a press that travels under DRAG_SCROLL_SLOP_PX before release is a plain click (a hand is not
// perfectly still); once it travels that far it is a drag, and its release clicks nothing.

/** px a press travels before it is a drag and not a click (owner, 2026-12-10: "under about 4 px" stays a click). */
export const DRAG_SCROLL_SLOP_PX = 4

/** The marker a non-control box wears so a press on it never pans (`{...DRAG_SCROLL_STOP}` on the element). */
export const DRAG_SCROLL_STOP = { 'data-drag-scroll': 'stop' } as const

/** The surface's cursors: "grab" over its background, "auto" on a stop box (its own controls keep theirs), and
 *  "grabbing" everywhere while a drag runs, with no text selection. The hook sets `data-drag-scrolling`. */
export const DRAG_SCROLL_SX = {
  cursor: 'grab',
  '& [data-drag-scroll="stop"]': { cursor: 'auto' },
  '&[data-drag-scrolling], &[data-drag-scrolling] *': { cursor: 'grabbing', userSelect: 'none' }
} as const

/** The part of a DOM element the background rule reads; an Element is one. */
export interface PressNode {
  readonly tagName: string
  getAttribute: (name: string) => string | null
  readonly parentElement: PressNode | null
}

const CONTROL_TAGS = new Set(['a', 'button', 'input', 'select', 'textarea', 'label', 'summary', 'option'])
const CONTROL_ROLES = new Set(['button', 'link', 'checkbox', 'radio', 'switch', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'tab', 'slider', 'spinbutton', 'textbox', 'combobox', 'scrollbar'])

/** One element that answers a press itself, so a press on it (or inside it) never pans. */
export function stopsDragScroll(n: PressNode): boolean {
  if (CONTROL_TAGS.has(n.tagName.toLowerCase())) return true
  const role = n.getAttribute('role')
  if (role !== null && CONTROL_ROLES.has(role)) return true
  const editable = n.getAttribute('contenteditable')
  if (editable !== null && editable !== 'false') return true
  if (n.getAttribute('draggable') === 'true') return true
  return n.getAttribute('data-drag-scroll') === 'stop'
}

/** True when a press on `target` is the surface's background: inside it, with no control on the way up. */
export function isBackgroundPress(target: PressNode | null, surface: PressNode): boolean {
  for (let n = target; n !== null; n = n.parentElement) {
    if (n === surface) return true
    if (stopsDragScroll(n)) return false
  }
  return false
}

/** The surface's box as the scrollbar rule reads it (an Element's client box). */
export interface ClientBox {
  clientLeft: number
  clientTop: number
  clientWidth: number
  clientHeight: number
}

/** True when a press at (x, y), measured from the surface's border-box corner, lands on its scrollbar: right of
 *  or below the client box (a classic scrollbar sits there; a press on it drags the thumb, never the view). */
export function pressOnScrollbar(x: number, y: number, box: ClientBox): boolean {
  return x >= box.clientLeft + box.clientWidth || y >= box.clientTop + box.clientHeight
}

/** True once a press has travelled far enough to be a drag. */
export function pastDragSlop(dx: number, dy: number, slop: number = DRAG_SCROLL_SLOP_PX): boolean {
  return Math.hypot(dx, dy) >= slop
}

/** The scroll position a drag of `delta` px from `start` asks for, held to [0, max]: the content follows the hand,
 *  so dragging right shows what is to the left. */
export function pannedScroll(start: number, delta: number, max: number): number {
  return Math.min(Math.max(0, max), Math.max(0, start - delta))
}

/** True when an element with this overflow value and these sizes scrolls on that axis. */
export function scrollsOn(overflow: string, scrollSize: number, clientSize: number): boolean {
  return (overflow === 'auto' || overflow === 'scroll' || overflow === 'overlay') && scrollSize > clientSize
}
