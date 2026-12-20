// lib/quietHover.tsx: A HOVER CARD STAYS SHUT WHILE THE POINTER IS ON ONE OF ITS ANCHOR'S OWN BUTTONS (owner,
// 2026-12-15, a Best in slot ring card: "sometimes the hover text appears behind the comparison"; the lock's word
// tooltip drew under the card's compare). An anchor whose hover is a card (the Best in slot card, a Next best row)
// keeps that card shut while the pointer is on a button or a chip with a hover of its own inside it, so the button's
// tooltip stands alone. The theme draws a word tooltip above any hover card as well (theme.ts `wordTipsOnTop`), for
// the anchors that do not use this.
//
// The anchor owns the state (`useQuietHover`) and hands `quiet` down through `HoverQuiet`; each button group sits in a
// `QuietSlot`, which says when the pointer comes and goes.

import { createContext, useContext, useState, type JSX, type ReactNode } from 'react'
import { Box } from '@mui/material'

/** The nearest hover card's "the pointer is on one of my buttons" switch; null outside any. */
export const HoverQuiet = createContext<((on: boolean) => void) | null>(null)

/** The `quiet` switch of the hover card this element sits in, as mouse handlers to spread on it; none outside any. */
export function useQuietHandlers(): { onMouseEnter?: () => void; onMouseLeave?: () => void } {
  const quiet = useContext(HoverQuiet)
  return quiet === null ? {} : { onMouseEnter: () => quiet(true), onMouseLeave: () => quiet(false) }
}

/**
 * A row of an anchor's buttons: while the pointer is on any of them, the anchor's hover card is shut. `gap` keeps the
 * spacing the buttons had as the anchor's own row children (a Stack's `spacing`).
 */
export function QuietSlot({ gap = 0, children }: { gap?: number; children: ReactNode }): JSX.Element {
  return (
    <Box component="span" data-quiet-slot="true" {...useQuietHandlers()} sx={{ display: 'inline-flex', alignItems: 'center', gap, flexShrink: 0 }}>
      {children}
    </Box>
  )
}

/** A controlled Tooltip's open state that a `QuietSlot` inside its anchor can shut. */
export interface QuietHover {
  open: boolean
  onOpen: () => void
  onClose: () => void
  /** the pointer came onto (true) or left (false) one of the anchor's buttons */
  quiet: (on: boolean) => void
  /** the pointer left the anchor: a button removed under the pointer never says it was left. The card itself closes on
   *  the Tooltip's own leave delay, so the pointer can still reach an interactive card. */
  onLeave: () => void
}

/** `blocked`: something else keeps the card shut as well (a menu open, a drag). */
export function useQuietHover(blocked = false): QuietHover {
  const [tip, setTip] = useState(false)
  const [onButton, setOnButton] = useState(false)
  const shut = blocked || onButton
  return {
    open: tip && !shut,
    onOpen: () => {
      if (!shut) setTip(true)
    },
    onClose: () => setTip(false),
    quiet: (on) => {
      setOnButton(on)
      if (on) setTip(false)
    },
    onLeave: () => setOnButton(false)
  }
}
