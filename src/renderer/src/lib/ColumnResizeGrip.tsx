// lib/ColumnResizeGrip.tsx: THE ONE COLUMN RESIZE GRIP, at a header cell's right edge. The Gear table's since
// 2026-08-15 (fork decision, kaltinril: "resize and have the sizes stick"), moved here on 2026-12-17 when every fitted
// table took one (owner: "allow users to adjust column widths if they want to"). It owns the gesture and the look;
// what a move MEANS (which widths change, where they are stored) is the caller's: the Gear table's pixel mode
// (gear/GearTableHead.tsx) or the fitted tables' map (useColumnResize.tsx, columnResize.ts).
//
// - Drag: `onDragStart` is asked once on the press, with the grip (its header cell is `parentElement`), and answers
//   the function each move calls with the px moved since the press, or `null` to ignore the press.
// - Double-click: `onDoubleClick`.
// - Keyboard (when `onStep` is given): the grip takes focus; Left and Right step `RESIZE_STEP_PX`, Enter does
//   what a double-click does.
//
// A VISIBLE GRIP, NOT A BARE HOT ZONE (fork decision, kaltinril 2026-08-15: "i can't resize columns": the mechanism
// worked; an invisible 8px strip nobody could find did not). A thin bar in the divider colour at every header's right
// edge, the primary colour under the pointer or on focus; the box around it is the target.

import { useEffect, useRef, type JSX, type MouseEvent as ReactMouseEvent } from 'react'
import { Box } from '@mui/material'
import { RESIZE_STEP_PX } from './columnResize'

/** One clause (the tooltip diet): the two gestures. */
export const RESIZE_HINT = 'Drag to resize, double-click to fit'

export interface ColumnResizeGripProps {
  /** the column, as `data-resize-col` (a gesture reads its row's other grips by it) */
  col: string
  /** the header's words, for the grip's accessible name ("Resize Used for") */
  label: string
  testId?: string
  /** the press: answers what each move does with the px moved since, or `null` to ignore it */
  onDragStart: (grip: HTMLElement) => ((dx: number) => void) | null
  onDoubleClick: (e: ReactMouseEvent<HTMLElement>) => void
  /** an arrow key on the focused grip: px to move (+/- `RESIZE_STEP_PX`); absent, the grip takes no focus */
  onStep?: (grip: HTMLElement, dx: number) => void
  /** Enter on the focused grip: what a double-click does */
  onReset?: (grip: HTMLElement) => void
  /** the hover's words; `RESIZE_HINT` unless said */
  title?: string
}

/** The grip's box: 8 px wide over the header's right edge, the drawn bar 2 px at its right. */
const GRIP_SX = {
  position: 'absolute',
  top: 0,
  right: 0,
  width: 8,
  height: '100%',
  cursor: 'col-resize',
  zIndex: 1,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'flex-end',
  outline: 'none',
  '&::after': { content: '""', width: '2px', height: '55%', borderRadius: 1, bgcolor: 'divider' },
  '&:hover::after, &:focus-visible::after': { bgcolor: 'primary.main', width: '3px' }
} as const

export function ColumnResizeGrip({ col, label, testId = 'col-resize', onDragStart, onDoubleClick, onStep, onReset, title = RESIZE_HINT }: ColumnResizeGripProps): JSX.Element {
  // THE DRAG IN FLIGHT, so an unmount mid-drag can end it. The two document listeners a drag installs used to be
  // removed only by `mouseup`; a header that unmounted with the button still down (the table re-keyed under a
  // character rebuild, a tab switch by keyboard) left both on `document` forever.
  const active = useRef<(() => void) | null>(null)
  useEffect(() => () => active.current?.(), [])
  const keys = onStep === undefined ? {} : { tabIndex: 0, 'aria-label': `Resize ${label}` }
  return (
    <Box
      role="separator"
      aria-orientation="vertical"
      title={title}
      data-testid={testId}
      data-resize-col={col}
      {...keys}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => {
        e.stopPropagation()
        onDoubleClick(e)
      }}
      onKeyDown={(e) => {
        if (onStep === undefined) return
        const dx = e.key === 'ArrowLeft' ? -RESIZE_STEP_PX : e.key === 'ArrowRight' ? RESIZE_STEP_PX : 0
        if (dx !== 0) onStep(e.currentTarget, dx)
        else if (e.key === 'Enter' && onReset !== undefined) onReset(e.currentTarget)
        else return
        e.preventDefault()
        e.stopPropagation()
      }}
      onMouseDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.stopPropagation()
        const move = onDragStart(e.currentTarget)
        if (move === null) return
        const startX = e.clientX
        const onMove = (ev: MouseEvent): void => move(ev.clientX - startX)
        const up = (): void => {
          document.removeEventListener('mousemove', onMove)
          document.removeEventListener('mouseup', up)
          active.current = null
        }
        active.current?.()
        active.current = up
        document.addEventListener('mousemove', onMove)
        document.addEventListener('mouseup', up)
      }}
      sx={GRIP_SX}
    />
  )
}
