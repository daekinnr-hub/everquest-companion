// macros/loadoutView.ts — one loadout as the Characters section shows it: its page, the page's buttons,
// the picked one, and what a send would change. Side by side shows two of these (fork #32).

import { type GameChanges, type GridButton, type PageTab, gameChanges, gridPage, pageTabs } from '@shared/macros/buttons'
import { loadoutLabel, loadoutText } from '@shared/macros/characters'
import { gameConflicts } from '@shared/macros/gameMerge'
import { FIRST_EDITABLE_PAGE } from '@shared/macros/limits'
import { characterFileKey } from '@shared/macros/socials'
import type { CharacterFileMacros, MacroLibrary, MacroSet } from '@shared/macros/types'

/** The page shown and the button picked on it. */
export interface Spot {
  page: number
  slot: string | null
}

export const FIRST_SPOT: Spot = { page: FIRST_EDITABLE_PAGE, slot: null }

export interface LoadoutView {
  file: CharacterFileMacros
  /** The loadout's own layout. */
  set: MacroSet
  /** "Drywrought, Loadout 2: Tank". */
  name: string
  tabs: PageTab[]
  page: number
  cells: GridButton[]
  /** The picked button; null when none is. */
  cell: GridButton | null
  changes: GameChanges
  /** The slots changed both in the game and in the app. */
  clashes: string[]
}

export function loadoutView(library: MacroLibrary, file: CharacterFileMacros, set: MacroSet, spot: Spot): LoadoutView {
  const tabs = pageTabs(library, set, file.macros)
  const page = tabs.some((t) => t.page === spot.page) ? spot.page : FIRST_EDITABLE_PAGE
  const cells = gridPage(library, set, page, file.macros)
  return {
    file,
    set,
    name: `${file.character}, ${loadoutText(file, loadoutLabel(library, file))}`,
    tabs,
    page,
    cells,
    cell: cells.find((c) => c.slot === spot.slot) ?? null,
    changes: gameChanges(library, set, file.macros),
    clashes: gameConflicts(library, characterFileKey(file))
  }
}
