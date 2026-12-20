// macros/buttonDrag.tsx — dragging a macro between buttons, on one loadout or across the two on screen
// (owner, 2026-12-16, fork #32): a plain drag moves, Ctrl copies, a drop on a used button swaps. One hook
// for both grids, since a drag starts in one and may end in the other; and the one line that says the
// rules, and while dragging says which of the two will happen. The change is shared/macros/buttons.ts.

import { type DragEvent, type JSX, type ReactNode, useEffect, useRef, useState } from 'react'
import { Box, Typography } from '@mui/material'
import { type DragNow, dragText } from '@shared/macros/buttonMoves'
import { type ButtonAt, type ButtonMove, sameButton } from '@shared/macros/buttons'
import { type ShelfPick, parseShelfDrag } from '@shared/macros/shelf'
import type { MacroLibrary } from '@shared/macros/types'
import { SHELF_DRAG_TYPE } from './macroParts'

/** One grid's buttons as the drag knows them. */
export interface DragGrid {
  setId: string
  /** Buttons are being selected there: it neither gives nor takes. */
  selecting: boolean
  /** A row of the library beside the grid was dropped on a button. */
  onDropMacro: (pick: ShelfPick, at: ButtonAt, anchor: HTMLElement) => void
}

export interface DragHandlers {
  start: (e: DragEvent<HTMLElement>, slot: string) => void
  over: (e: DragEvent<HTMLElement>, slot: string) => void
  leave: (slot: string) => void
  drop: (e: DragEvent<HTMLElement>, slot: string) => void
  end: () => void
}

export interface ButtonDrag {
  /** The drag under way between buttons; null while there is none (a library row's drag is not one). */
  now: DragNow | null
  /** The button that would take what is dragged over it. */
  over: ButtonAt | null
  on: (grid: DragGrid) => DragHandlers
}

/** A library row is being dragged (only its type can be read until the drop). */
function fromShelf(e: DragEvent<HTMLElement>): boolean {
  return e.dataTransfer.types.includes(SHELF_DRAG_TYPE)
}

export function useButtonDrag(onMove: (move: ButtonMove) => void): ButtonDrag {
  // The button being dragged is read by the drop handlers at once, so it is a ref; the states only
  // draw it.
  const from = useRef<ButtonAt | null>(null)
  const [lifted, setLifted] = useState<ButtonAt | null>(null)
  const [over, setOver] = useState<ButtonAt | null>(null)
  const [copy, setCopy] = useState(false)
  const dragging = lifted !== null
  // Ctrl may go down or up while the mouse rests anywhere on the page; the browser keeps sending dragover.
  useEffect(() => {
    if (!dragging) return undefined
    const onOver = (e: globalThis.DragEvent): void => {
      setCopy(e.ctrlKey)
    }
    document.addEventListener('dragover', onOver)
    return () => {
      document.removeEventListener('dragover', onOver)
    }
  }, [dragging])
  const end = (): void => {
    from.current = null
    setLifted(null)
    setOver(null)
  }
  const on = ({ setId, selecting, onDropMacro }: DragGrid): DragHandlers => ({
    start: (e, slot) => {
      const at = { setId, slot }
      from.current = at
      e.dataTransfer.effectAllowed = 'copyMove'
      e.dataTransfer.setData('text/plain', slot)
      setCopy(e.ctrlKey)
      // After the browser has taken its picture of the button, so the picture is not the faded one.
      setTimeout(() => {
        if (from.current === at) setLifted(at)
      }, 0)
    },
    over: (e, slot) => {
      const at = { setId, slot }
      const source = from.current
      if (selecting || (source === null ? !fromShelf(e) : sameButton(source, at))) return
      e.preventDefault()
      e.dataTransfer.dropEffect = source === null || e.ctrlKey ? 'copy' : 'move'
      setOver((current) => (current !== null && sameButton(current, at) ? current : at))
    },
    leave: (slot) => {
      setOver((current) => (current !== null && sameButton(current, { setId, slot }) ? null : current))
    },
    drop: (e, slot) => {
      e.preventDefault()
      const at = { setId, slot }
      const source = from.current
      const anchor = e.currentTarget
      end()
      if (selecting) return
      if (source !== null) {
        if (!sameButton(source, at)) onMove({ from: source, to: at, copy: e.ctrlKey })
        return
      }
      const pick = parseShelfDrag(e.dataTransfer.getData(SHELF_DRAG_TYPE))
      if (pick !== null) onDropMacro(pick, at, anchor)
    },
    end
  })
  return { now: lifted === null ? null : { from: lifted, over, copy }, over, on }
}

function Strong({ children }: { children: ReactNode }): JSX.Element {
  return (
    <Box component="strong" sx={{ color: 'text.primary' }}>
      {children}
    </Box>
  )
}

/** The rules of a drag in one line; while dragging, what a drop will do now. */
export function DragHint({ library, drag }: { library: MacroLibrary; drag: ButtonDrag }): JSX.Element {
  const now = drag.now === null ? null : dragText(library, drag.now)
  return (
    <Typography variant="body2" sx={{ color: 'text.secondary' }} data-testid="macro-drag-hint">
      {now === null ? (
        <>
          <Strong>Drag</Strong> moves. <Strong>Ctrl + drag</Strong> copies. Drop on a macro to <Strong>swap</Strong>.
        </>
      ) : (
        <>
          <Strong>{now.lead}</Strong> {now.rest}
        </>
      )}
    </Typography>
  )
}
