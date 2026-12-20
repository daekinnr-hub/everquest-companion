// lib/DockPanel.tsx — a panel docked beside the page that the player can resize by dragging its edge, put across
// the bottom of the page, or open over the whole window (owner, 2026-12-05, of the Quests tab's Wiki guide:
// "panel can be wider, maybe they can change the size somehow, expandable, or full app or dockable below ... it
// should remember how they left it"). SHARED (RULES.md 21): the app had no split or resizable panel, only the
// Gear table's column grip (GearTableHead.tsx), whose look this edge takes (a visible 3 px bar in a 12 px target,
// the primary colour on hover, the same "Drag to resize" hint). Any side panel can use it: the caller keeps the
// layout (shared/dockPanel.ts) where it keeps its other view choices and writes it back on `onLayout`.
//
//   side   fixed on the right, below the title bar (the Quests side panel as it was built); its LEFT edge drags
//   below  sticky at the bottom of the page's scroll box, as wide as the page; the page scrolls above it, so
//          nothing new is laid out; its TOP edge drags
//   full   fixed over the window (title bar left alone)
//
// A narrow window keeps the bottom sheet it always had: no edge, no mode buttons. A drag moves the panel live
// and writes the layout once, on release. The edge is a separator a keyboard can work (arrows, Home).

import { type JSX, type KeyboardEvent, type PointerEvent, type ReactNode, type Ref, useRef, useState } from 'react'
import { Box, IconButton, Paper, useMediaQuery } from '@mui/material'
import type { Theme } from '@mui/material/styles'
import ViewSidebarIcon from '@mui/icons-material/ViewSidebar'
import HorizontalSplitIcon from '@mui/icons-material/HorizontalSplit'
import OpenInFullIcon from '@mui/icons-material/OpenInFull'
import { DOCK_DEFAULT, DOCK_KEEP, DOCK_MARGIN, DOCK_MIN_HEIGHT, DOCK_MIN_WIDTH, clampDockHeight, clampDockWidth, dockKeyResize, type DockLayout, type DockMode } from '@shared/dockPanel'
import { Tooltip } from './Tooltip'

/** Below the app's title bar and the tab's own top line (the Quests side panel's top since it was built). */
const TOP = 64

/** The edge's hover words (the Gear grip's words, with the way back to the default size). */
export const DOCK_RESIZE_HINT = 'Drag to resize, double-click for the default size'

/** True on a window wide enough to dock (MUI `sm` and up); a narrow one keeps the bottom sheet. */
export function useDockWide(): boolean {
  return useMediaQuery((t: Theme) => t.breakpoints.up('sm'))
}

export interface DockPanelProps {
  layout: DockLayout
  /** the new layout, once a drag ends, a key moves the edge or a mode button is pressed */
  onLayout: (next: DockLayout) => void
  ariaLabel: string
  /** the panel's own test id (on the scrolling paper); the frame is `<testId>-frame`, the edge `<testId>-resize` */
  testId: string
  paperRef?: Ref<HTMLDivElement>
  /** the size `Home` and a double-click put back */
  defaults?: DockLayout
  /** the panel's name and buttons: stays at the top while the rest scrolls (owner, 2026-12-16: "title on the quest side
   *  panel needs to always be there so i can access the buttons like resize or close") */
  header?: ReactNode
  children: ReactNode
}

/** The header's height at its usual two lines: what a jump to a place in the panel keeps clear of. */
const HEADER_KEEP = 72

/** The panel's own ground (its elevation shade is a background image), so the text scrolls out of sight under it. */
const HEADER_SX = { position: 'sticky', top: 0, zIndex: 1, mx: -2, px: 2, pt: 1.25, pb: 0.75, mb: 1, bgcolor: 'background.paper', backgroundImage: 'inherit', borderBottom: 1, borderColor: 'divider' } as const

/** Where the frame sits for each mode on a wide window, and the narrow window's bottom sheet. */
function frameSx(mode: DockMode, wide: boolean, size: { width: number; height: number }): Record<string, unknown> {
  const z = { zIndex: (t: Theme) => t.zIndex.drawer + 1 }
  if (!wide) return { ...z, position: 'fixed', left: 8, right: DOCK_MARGIN, bottom: 8, maxHeight: '70vh', display: 'flex' }
  if (mode === 'full') return { ...z, position: 'fixed', left: DOCK_MARGIN, right: DOCK_MARGIN, top: TOP, bottom: DOCK_MARGIN, display: 'flex' }
  if (mode === 'below') return { ...z, position: 'sticky', bottom: 8, mt: 1.5, height: `min(${String(size.height)}px, calc(100vh - ${String(DOCK_KEEP)}px))`, display: 'flex' }
  return { ...z, position: 'fixed', right: DOCK_MARGIN, top: TOP, bottom: DOCK_MARGIN, width: `min(${String(size.width)}px, calc(100vw - ${String(DOCK_KEEP)}px))`, display: 'flex' }
}

interface Drag {
  pointer: number
  start: number
  size: number
}

/** The draggable edge: the left one docked on the right, the top one docked below. */
function ResizeEdge({ layout, live, setLive, onLayout, defaults, testId }: { layout: DockLayout; live: number | null; setLive: (v: number | null) => void; onLayout: (l: DockLayout) => void; defaults: DockLayout; testId: string }): JSX.Element {
  const drag = useRef<Drag | null>(null)
  const side = layout.mode === 'side'
  const now = live ?? (side ? layout.width : layout.height)
  const sizeAt = (e: PointerEvent<HTMLElement>, d: Drag): number => (side ? clampDockWidth(d.size + (d.start - e.clientX), window.innerWidth) : clampDockHeight(d.size + (d.start - e.clientY), window.innerHeight))
  const commit = (v: number): void => onLayout(side ? { ...layout, width: v } : { ...layout, height: v })
  const end = (e: PointerEvent<HTMLElement>): void => {
    const d = drag.current
    if (d?.pointer !== e.pointerId) return
    drag.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    commit(sizeAt(e, d))
    setLive(null)
  }
  return (
    <Box
      role="separator"
      tabIndex={0}
      aria-orientation={side ? 'vertical' : 'horizontal'}
      aria-label={side ? 'Panel width' : 'Panel height'}
      aria-valuenow={now}
      aria-valuemin={side ? DOCK_MIN_WIDTH : DOCK_MIN_HEIGHT}
      title={DOCK_RESIZE_HINT}
      data-testid={`${testId}-resize`}
      onPointerDown={(e: PointerEvent<HTMLElement>) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { pointer: e.pointerId, start: side ? e.clientX : e.clientY, size: now }
      }}
      onPointerMove={(e: PointerEvent<HTMLElement>) => {
        const d = drag.current
        if (d !== null && d.pointer === e.pointerId) setLive(sizeAt(e, d))
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={() => onLayout({ ...layout, width: defaults.width, height: defaults.height })}
      onKeyDown={(e: KeyboardEvent<HTMLElement>) => {
        const next = dockKeyResize(layout, e.key, { width: window.innerWidth, height: window.innerHeight }, defaults)
        if (next === null) return
        e.preventDefault()
        onLayout(next)
      }}
      sx={{
        position: 'absolute',
        zIndex: 2,
        touchAction: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        ...(side ? { left: -6, top: 0, bottom: 0, width: 12, cursor: 'col-resize' } : { top: -6, left: 0, right: 0, height: 12, cursor: 'row-resize' }),
        '&::after': { content: '""', borderRadius: 1, bgcolor: 'divider', ...(side ? { width: '3px', height: 48 } : { height: '3px', width: 48 }) },
        '&:hover::after, &:focus-visible::after': { bgcolor: 'primary.main' },
        '&:focus-visible': { outline: 'none' }
      }}
    />
  )
}

export function DockPanel({ layout, onLayout, ariaLabel, testId, paperRef, defaults = DOCK_DEFAULT, header, children }: DockPanelProps): JSX.Element {
  const wide = useDockWide()
  const [live, setLive] = useState<number | null>(null)
  const mode = wide ? layout.mode : 'side'
  const size = { width: mode === 'side' && live !== null ? live : layout.width, height: mode === 'below' && live !== null ? live : layout.height }
  return (
    <Box data-testid={`${testId}-frame`} data-mode={wide ? layout.mode : 'sheet'} sx={frameSx(mode, wide, size)}>
      {wide && mode !== 'full' && <ResizeEdge layout={{ ...layout, mode }} live={live} setLive={setLive} onLayout={onLayout} defaults={defaults} testId={testId} />}
      <Paper
        ref={paperRef}
        tabIndex={-1}
        role="dialog"
        aria-label={ariaLabel}
        elevation={8}
        data-testid={testId}
        sx={{ flex: 1, minWidth: 0, overflow: 'auto', px: 2, py: 1.75, ...(header === undefined ? {} : { pt: 0, scrollPaddingTop: HEADER_KEEP }), border: 1, borderColor: 'divider', borderRadius: 2.5, '&:focus': { outline: 'none' } }}
      >
        {header !== undefined && (
          <Box data-testid={`${testId}-header`} sx={HEADER_SX}>
            {header}
          </Box>
        )}
        {children}
      </Paper>
    </Box>
  )
}

const MODE_BUTTONS: readonly { mode: DockMode; label: string; icon: JSX.Element }[] = [
  { mode: 'side', label: 'Dock on the right', icon: <ViewSidebarIcon fontSize="small" /> },
  { mode: 'below', label: 'Dock below', icon: <HorizontalSplitIcon fontSize="small" /> },
  { mode: 'full', label: 'Full width', icon: <OpenInFullIcon fontSize="small" /> }
]

/** The three places a panel can sit, as small toggle buttons for its header; nothing on a narrow window. */
export function DockModeButtons({ layout, onLayout, testId }: { layout: DockLayout; onLayout: (next: DockLayout) => void; testId: string }): JSX.Element | null {
  const wide = useDockWide()
  if (!wide) return null
  return (
    <Box component="span" role="group" aria-label="Where the panel sits" sx={{ display: 'inline-flex', gap: 0.25 }}>
      {MODE_BUTTONS.map((b) => (
        <Tooltip key={b.mode} title={b.label}>
          <IconButton
            size="small"
            aria-label={b.label}
            aria-pressed={layout.mode === b.mode}
            data-testid={`${testId}-dock-${b.mode}`}
            onClick={() => onLayout({ ...layout, mode: b.mode })}
            sx={{ color: layout.mode === b.mode ? 'primary.main' : 'text.secondary' }}
          >
            {b.icon}
          </IconButton>
        </Tooltip>
      ))}
    </Box>
  )
}
