// lib/clickThroughHover.ts — the click-through hover mode, written once (audit 2026-11-27, dup-ui-b-3).
//
// Two item hovers open in "click-through" mode: the item card (KnownItemTooltip `clickThrough`,
// JOS-181) and the compare-with-what-I-wear pair (GearCompareCard `GearRowCompare`, JOS-344). The mode
// is three facts, and before this file each card wrote them itself, line for line:
//   1. it opens BELOW its anchor (`bottom-start`) when it fits there, and ABOVE when it does not
//      (owner rule, 2026-12-03: "popup's should not be allowed to go off the screen, they should go
//      up or at least be bound by the screen"); it is slid to stay inside the window and scrolls when
//      taller than it (lib/popupBounds.ts). Until 2026-12-03 it could never open upward (JOS-181), so
//      a card on the last rows of a list was cut off by the window's bottom edge;
//   2. it takes no pointer events,
//   3. it closes on the first pointerdown anywhere, capture phase.
// Facts 2 and 3 are what keep a toolbar above the list usable (JOS-127, JOS-143): a card that opens
// up over a dropdown takes no click there and is gone on the press, before the dropdown opens.
// The cards stay separate (they draw different things); only the mode is shared. Each card's header
// still says why its surface needs the mode. The Best in slot slot hover is NOT in this mode: it is
// interactive and right-placed on purpose (BisParts.tsx).

import { useCallback, useEffect, useState } from 'react'
import { POPUP_MODIFIERS } from './popupBounds'

/**
 * The app's popup modifiers (lib/popupBounds.ts), unchanged: `flip` to `top-start` when the card does
 * not fit below, `preventOverflow` on both axes with the 8 px edge gap (for a `bottom` placement
 * `mainAxis` is the HORIZONTAL axis, JOS-344's finding, GearCompareCard.tsx's header), the height cap
 * and the re-place on resize. Named here so a reader of the mode sees where its geometry comes from;
 * tests/clickThroughCardAxes.test.mts pins that it is the shared list and writes no options of its own.
 */
export const CLICK_THROUGH_MODIFIERS = POPUP_MODIFIERS

/**
 * The popper slot props of the mode: the shared modifiers and no pointer events. `disableInteractive` already
 * leaves MUI's popper at `pointer-events: none`; it is written out because that is a library default
 * and this is the defect the whole mode exists for. Module scope, so a list of anchors shares one
 * object (JOS-206).
 */
export const CLICK_THROUGH_POPPER = { modifiers: CLICK_THROUGH_MODIFIERS, sx: { pointerEvents: 'none' } } as const

/**
 * The controlled open state the mode needs, because it CLOSES ON POINTERDOWN anywhere: capture phase,
 * so nothing downstream can swallow the event first, and `pointerdown` rather than `click` so the card
 * is gone before the control the user aimed at opens its own option list over the same band. MUI's own
 * hover lifecycle still drives `onOpen`/`onClose`.
 *
 * Inactive → nothing at all, so an ordinary card stays MUI-uncontrolled (its own hover/focus/touch
 * behaviour, not something worth reimplementing to share one code path).
 */
export function useCloseOnPointerDown(active = true): { open?: boolean; onOpen?: () => void; onClose?: () => void } {
  const [open, setOpen] = useState(false)
  const onClose = useCallback(() => {
    setOpen(false)
  }, [])
  const onOpen = useCallback(() => {
    setOpen(true)
  }, [])
  useEffect(() => {
    if (!active || !open) return
    window.addEventListener('pointerdown', onClose, true)
    return () => {
      window.removeEventListener('pointerdown', onClose, true)
    }
  }, [active, open, onClose])
  return active ? { open, onOpen, onClose } : {}
}
