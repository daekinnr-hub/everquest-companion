// lib/useChipReorder.ts — AN ORDERED ROW OF CHIPS THE PLAYER REORDERS BY DRAGGING, OR WITH THE
// ARROW KEYS ON A FOCUSED CHIP (2026-12-17, owner: the wanted focus picks reorder by "drag"). The
// app had drag between lanes (TierBoard) and between macro buttons (macros/buttonDrag.tsx), both
// tied to their own data; this is the one for a plain ordered list, so the next one reuses it.
//
// The browser's own drag and drop, as TierBoard and the macro grid use it. Keyboard: Left/Up moves
// the focused chip one earlier, Right/Down one later, Home/End to either end; focus stays on the
// chip that moved. The list math is `shared/listMove.ts`.

import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import { keyMoveTarget, moveItem } from '@shared/listMove'

const DRAG_TYPE = 'application/x-eqc-chip-order'

/** What one chip spreads onto its element. */
export interface ChipReorderProps {
  draggable: true
  tabIndex: 0
  'data-drop-over': boolean
  'data-dragging': boolean
  ref: (el: HTMLElement | null) => void
  onDragStart: (e: DragEvent<HTMLElement>) => void
  onDragOver: (e: DragEvent<HTMLElement>) => void
  onDragLeave: () => void
  onDrop: (e: DragEvent<HTMLElement>) => void
  onDragEnd: () => void
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void
}

export interface ChipReorder {
  /** the props for the chip at this index */
  chipProps: (index: number) => ChipReorderProps
}

export function useChipReorder<T>(list: readonly T[], onChange: (next: T[]) => void): ChipReorder {
  const from = useRef<number | null>(null)
  const [dragging, setDragging] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const els = useRef(new Map<number, HTMLElement>())
  // The index to focus once the moved list has drawn (a key move keeps focus on its chip).
  const focusNext = useRef<number | null>(null)
  useEffect(() => {
    const at = focusNext.current
    if (at === null) return
    focusNext.current = null
    els.current.get(at)?.focus()
  }, [list])
  const end = (): void => {
    from.current = null
    setDragging(null)
    setOver(null)
  }
  const chipProps = (index: number): ChipReorderProps => ({
    draggable: true,
    tabIndex: 0,
    'data-drop-over': over === index && dragging !== index,
    'data-dragging': dragging === index,
    ref: (el) => {
      if (el === null) els.current.delete(index)
      else els.current.set(index, el)
    },
    onDragStart: (e) => {
      from.current = index
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData(DRAG_TYPE, String(index))
      setDragging(index)
    },
    onDragOver: (e) => {
      if (from.current === null) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      setOver(index)
    },
    onDragLeave: () => setOver((o) => (o === index ? null : o)),
    onDrop: (e) => {
      e.preventDefault()
      const start = from.current
      end()
      if (start !== null && start !== index) onChange(moveItem(list, start, index))
    },
    onDragEnd: end,
    onKeyDown: (e) => {
      const to = keyMoveTarget(e.key, index, list.length)
      if (to === null) return
      e.preventDefault()
      e.stopPropagation()
      focusNext.current = to
      onChange(moveItem(list, index, to))
    }
  })
  return { chipProps }
}
