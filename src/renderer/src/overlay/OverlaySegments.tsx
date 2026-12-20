// OverlaySegments — the overlays' row of switches under the title bar: one bordered pill per group,
// each section a pressed-or-not button in the window's own accent. Drawn first for the Quests
// overlay (Next | Closest zone, Ready, Focus, Status, This zone); the damage meter's
// Fight | Active | Both is the second user (owner, 2026-12-13: "i expected buttons like on our other
// overlays like the quest overlay"), so the look is one piece here rather than a copy per window.
//
// SHOWN ONLY WHILE THE WINDOW TAKES CLICKS. A locked overlay is click-through below its title bar,
// so a caller draws its tools row only when unlocked, as the Quests overlay always has: a control a
// click-through window cannot deliver is not offered at all.
//
// …AND ONLY WHILE THE WINDOW HAS ROOM FOR IT (`useToolsRowRoom`, below). The overlay floor is
// 140x90 (JOS-278), and at that size every control on the window must still be inside it.
//
// No hover text (JOS-358, tests/overlayTooltipPolicy.test.mts): every button names itself with an
// aria-label. MUI-FREE, plain React and inline styles, like every file in this bundle.

import { useEffect, useLayoutEffect, useState, type CSSProperties, type JSX, type ReactNode, type RefObject } from 'react'

const EDGE = 'rgba(255,255,255,0.18)'
const DIM = 'rgba(255,255,255,0.5)'

/** The window's accent for a pressed section: its text colour and its wash. */
export interface SegmentAccent {
  color: string
  bg: string
}

/** The row under the title bar. `noDrag` keeps a press on a button from starting a window drag. */
export function ToolsRow({ noDrag, testId, children }: { noDrag: CSSProperties; testId?: string; children: ReactNode }): JSX.Element {
  return (
    <div
      data-testid={testId}
      style={{ ...noDrag, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, padding: '3px 8px', borderBottom: '1px solid rgba(255,255,255,0.08)', flexShrink: 0 }}
    >
      {children}
    </div>
  )
}

/**
 * IS THERE ROOM FOR THE TOOLS ROW? For an overlay laid out as one column (title bar, tools row,
 * a pane that shrinks to its floor, footer) inside a shell that clips (`overflow: hidden`).
 *
 * THE FLOOR IS ONLY A FLOOR IF THE WINDOW STILL WORKS AT IT (JOS-278, overlayMinSizeSteps.mts):
 * at the 140x90 minimum, every control must be inside the window. The damage meter's
 * `DPS [Fight|Active|Both]` row cannot be: MEASURED at 140x90 (2026-12-14) the title bar is 35px,
 * the row wraps to 45px, the pane's floor is 12px and the footer 27px, 119px in an 88px shell, and
 * the footer's bg slider and A− / A+ were pushed 30px off the bottom. Even unwrapped the row is
 * 27px, 12px too many. Something has to give at the floor, and it is the row rather than the
 * footer: A− / A+ and the slider are the controls you reach for when a window is wrong, and the
 * DPS mode is still one press away on the Combat tab and in Preferences > Combat.
 *
 * MEASURED, NOT A CONSTANT: drawn, the shell's in-flow children are summed against its height; if
 * they run over, the row goes and the window height it would have needed is remembered at that
 * width. It comes back when the window is that tall, or at any new width (the row wraps by width,
 * so the old need no longer holds; a layout effect, so the trial frame is never painted).
 */
export function useToolsRowRoom(shell: RefObject<HTMLElement | null>, wanted: boolean): boolean {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  const [need, setNeed] = useState<{ w: number; h: number } | null>(null)
  useEffect(() => {
    const onResize = (): void => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  const room = need?.w !== size.w || size.h >= need.h
  useLayoutEffect(() => {
    const el = shell.current
    if (!wanted || !room || el === null) return
    let used = 0
    for (const child of Array.from(el.children)) {
      const pos = getComputedStyle(child).position
      if (pos !== 'absolute' && pos !== 'fixed' && child instanceof HTMLElement) used += child.offsetHeight
    }
    const over = used - el.clientHeight
    if (over > 1) setNeed({ w: size.w, h: size.h + over })
    // Once a need is set at this size `room` turns false and this returns above: no loop.
  }, [shell, wanted, room, size.w, size.h])
  return room
}

/** One pill: the sections inside it share a border and read as one switch. */
export function SegmentGroup({ testId, label, children }: { testId?: string; label?: string; children: ReactNode }): JSX.Element {
  return (
    <span data-testid={testId} role={label ? 'group' : undefined} aria-label={label} style={{ display: 'flex', border: `1px solid ${EDGE}`, borderRadius: 4, overflow: 'hidden', flexShrink: 0 }}>
      {children}
    </span>
  )
}

/**
 * One section of a pill. `divided` draws the line on its left (every section but a pill's first).
 * `disabled` greys it and takes no click (the Quests overlay's This zone, before the zone is known).
 */
export function Segment({
  on,
  testid,
  aria,
  accent,
  onClick,
  divided = false,
  disabled = false,
  children
}: {
  on: boolean
  testid: string
  aria: string
  accent: SegmentAccent
  onClick: () => void
  divided?: boolean
  disabled?: boolean
  children: ReactNode
}): JSX.Element {
  const lit = on && !disabled
  return (
    <button
      type="button"
      data-testid={testid}
      aria-pressed={lit}
      aria-label={aria}
      disabled={disabled}
      onClick={onClick}
      style={{
        font: 'inherit',
        fontSize: 10,
        padding: '2px 7px',
        border: 'none',
        borderLeft: divided ? `1px solid ${EDGE}` : 'none',
        cursor: disabled ? 'default' : 'pointer',
        whiteSpace: 'nowrap',
        color: lit ? accent.color : DIM,
        opacity: disabled ? 0.5 : 1,
        background: lit ? accent.bg : 'transparent'
      }}
    >
      {children}
    </button>
  )
}
