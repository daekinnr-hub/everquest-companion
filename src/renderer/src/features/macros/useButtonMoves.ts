// macros/useButtonMoves.ts — a macro moved, copied or deleted on the buttons on screen: one library change
// (one Undo step, across two loadouts too), then one message that says what happened, warns when a hotbar
// will fire something else, and carries Undo.

import { changedButtons, copyTarget, deletedText, movedText, touchedHotbarText, touchedLoadouts } from '@shared/macros/buttonMoves'
import { type ButtonAt, type ButtonMove, moveButton } from '@shared/macros/buttons'
import { assignSlot } from '@shared/macros/sets'
import { parseSlotKey } from '@shared/macros/socials'
import type { MacroLibrary } from '@shared/macros/types'
import { useMacroUi } from './macroUi'
import type { LoadoutView } from './loadoutView'
import type { MacroStore } from './useMacroLibrary'

/** Show a page of a loadout on screen, with one of its buttons picked or none. */
export type GoTo = (setId: string, page: number, slot: string | null) => void

export interface ButtonMoves {
  /** A drag's drop, or the "Move or copy to..." form: the button it lands on is picked after. */
  run: (move: ButtonMove) => void
  /** A copy on the same loadout's first empty button. */
  duplicate: (view: LoadoutView, slot: string) => void
  /** A copy on the other loadout's first empty button; the picked button stays picked. */
  copyTo: (from: ButtonAt, to: LoadoutView) => void
  /** Take macros off their buttons. They stay in the library. */
  remove: (setId: string, slots: readonly string[]) => void
}

export function useButtonMoves(store: MacroStore, views: readonly LoadoutView[], goTo: GoTo): ButtonMoves {
  const ui = useMacroUi()
  const apply = (next: MacroLibrary, text: string, buttons: readonly ButtonAt[]): void => {
    if (next === store.library) {
      ui.notify(text)
      return
    }
    store.change(() => next)
    const onHotbars = touchedHotbarText(next, touchedLoadouts(views, buttons))
    ui.notify(onHotbars === null ? text : `${text} ${onHotbars}`, store.undo, next)
  }
  const place = (move: ButtonMove): void => {
    const name = views.find((v) => v.set.id === move.to.setId)?.name ?? ''
    apply(moveButton(store.library, move), movedText(store.library, move, name), changedButtons(move))
  }
  const pageOf = (slot: string): number => parseSlotKey(slot)?.page ?? 0
  const run = (move: ButtonMove): void => {
    place(move)
    goTo(move.to.setId, pageOf(move.to.slot), move.to.slot)
  }
  return {
    run,
    duplicate: (view, slot) => {
      const free = copyTarget(store.library, view.set, view.page)
      if (free !== null) run({ from: { setId: view.set.id, slot }, to: { setId: view.set.id, slot: free }, copy: true })
    },
    copyTo: (from, to) => {
      const free = copyTarget(store.library, to.set, to.page)
      if (free === null) return
      place({ from, to: { setId: to.set.id, slot: free }, copy: true })
      goTo(to.set.id, pageOf(free), null)
    },
    remove: (setId, slots) => {
      const next = slots.reduce((library, slot) => assignSlot(library, setId, slot, null), store.library)
      apply(
        next,
        deletedText(store.library, setId, slots),
        slots.map((slot) => ({ setId, slot }))
      )
    }
  }
}
