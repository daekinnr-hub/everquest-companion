// macros/shelf.ts — the library beside a character's buttons (owner, 2026-12-07, on the mockup: "build the macro
// drag and search stuff"): what its search finds, Built-in first and then the player's own, and what dropping or
// picking one of them on a button does. A drop on an empty button puts the macro there; on a used one the player
// chooses Replace (the old macro stays in the library) or Swap. Pure and immutable, like library.ts.

import { BUILT_IN_MACROS, BUILT_IN_TAG, type BuiltInId, type BuiltInMacro, ensureBuiltIns, libraryBuiltIn, slotOf } from './builtIns'
import { moveSlot } from './buttons'
import { emptyButtons } from './groups'
import { findMacro, systemMint } from './library'
import { assignSlot, findSet } from './sets'
import { buttonText } from './socials'
import { filterMacros } from './tags'
import type { Macro, MacroLibrary, MacroSet, Mint } from './types'

/** One row of the shelf: a library macro, or a built-in the library may not hold yet. */
export type ShelfPick = { kind: 'macro'; id: string } | { kind: 'built-in'; id: BuiltInId }

/** The words a built-in is found by besides its own: its group's name and its tag. */
const BUILT_IN_WORDS = `built-in builtin ${BUILT_IN_TAG}`

/** A built-in drawn as a library macro, so the library's own search (tags.ts) reads it the same way. */
export function builtInAsMacro(b: BuiltInMacro): Macro {
  return { id: b.id, name: b.name, color: b.color, lines: [...b.lines], tags: [BUILT_IN_TAG], note: b.hover, updatedAt: 0 }
}

export interface ShelfList {
  builtIns: BuiltInMacro[]
  /** The player's own macros, the built-ins the library already holds left out (they are listed above). */
  yours: Macro[]
}

/** What the shelf lists for a search: every word found in a macro's name, a line, its note or a tag. */
export function shelfList(library: MacroLibrary, query: string): ShelfList {
  const found = new Set(filterMacros(BUILT_IN_MACROS.map(builtInAsMacro), query, [], () => BUILT_IN_WORDS).map((m) => m.id))
  const shipped = new Set(BUILT_IN_MACROS.map((b) => libraryBuiltIn(library, b)?.id).filter((id) => id !== undefined))
  return {
    builtIns: BUILT_IN_MACROS.filter((b) => found.has(b.id)),
    yours: filterMacros(
      library.macros.filter((m) => !shipped.has(m.id)),
      query,
      []
    )
  }
}

/** The shelf's rows in the order they are drawn: what the arrow keys walk through. */
export function shelfPicks(list: ShelfList): ShelfPick[] {
  return [...list.builtIns.map((b): ShelfPick => ({ kind: 'built-in', id: b.id })), ...list.yours.map((m): ShelfPick => ({ kind: 'macro', id: m.id }))]
}

/** The text a dragged row carries: `macro:<id>` or `built-in:<id>`. */
export function shelfDragText(pick: ShelfPick): string {
  return `${pick.kind}:${pick.id}`
}

/** A dragged row back from its text; null for anything else dropped on a button. */
export function parseShelfDrag(text: string): ShelfPick | null {
  const at = text.indexOf(':')
  const kind = text.slice(0, at)
  const id = text.slice(at + 1)
  if (at < 0 || id === '') return null
  if (kind === 'macro') return { kind, id }
  const builtIn = BUILT_IN_MACROS.find((b) => b.id === id)
  return kind === 'built-in' && builtIn !== undefined ? { kind, id: builtIn.id } : null
}

/** The library macro a row is, when the library holds it: a built-in may not be there yet. */
export function pickedMacro(library: MacroLibrary, pick: ShelfPick): Macro | null {
  if (pick.kind === 'macro') return findMacro(library, pick.id)
  const builtIn = BUILT_IN_MACROS.find((b) => b.id === pick.id)
  return builtIn === undefined ? null : libraryBuiltIn(library, builtIn)
}

/** A row's name, for the choice a drop asks and the line a placing shows. */
export function pickName(library: MacroLibrary, pick: ShelfPick): string {
  const macro = pickedMacro(library, pick)
  const name = macro?.name ?? BUILT_IN_MACROS.find((b) => b.id === pick.id)?.name ?? ''
  return name === '' ? 'Unnamed' : name
}

export type DropHow = 'replace' | 'swap'

/** What a drop on a button meets. */
export interface DropPlan {
  /** The macro on the button now; null when it is empty (the drop just puts the new one there). */
  holder: Macro | null
  /** The button already holds this very macro: the drop changes nothing. */
  same: boolean
  /** Where the dropped macro already sits on this layout: Swap trades the two buttons. */
  from: string | null
  /** The first empty button: when the dropped macro is on no button here, Swap moves the old one there. */
  free: string | null
}

export function dropPlan(library: MacroLibrary, set: MacroSet, slot: string, pick: ShelfPick): DropPlan {
  const macro = pickedMacro(library, pick)
  const holder = findMacro(library, slot in set.slots ? set.slots[slot] : null)
  const from = macro === null ? null : slotOf(set, macro.id)
  return { holder, same: holder !== null && holder.id === macro?.id, from: from === slot ? null : from, free: emptyButtons(library, set).at(0) ?? null }
}

/** Swap can be done: the dropped macro sits on another button here, or there is an empty button for the old one. */
export function canSwap(plan: DropPlan): boolean {
  return plan.holder !== null && !plan.same && (plan.from !== null || plan.free !== null)
}

/** What Swap does, in a few words, under its menu item. */
export function swapText(plan: DropPlan): string {
  const name = plan.holder === null || plan.holder.name === '' ? 'the old macro' : plan.holder.name
  if (plan.from !== null) return `${name} goes to ${buttonText(plan.from)}, where this one was`
  if (plan.free !== null) return `${name} moves to ${buttonText(plan.free)}, the first empty button`
  return 'No empty button to move it to'
}

/** A shelf row going on a button of a layout, and what to do with the macro there. */
export interface ButtonDrop {
  setId: string
  slot: string
  pick: ShelfPick
  /** For a used button; an empty one just takes the macro. Default: replace. */
  how?: DropHow
}

/** Swap's first half: the old macro off to where the new one sat or to the first empty button. Null: Swap cannot be done. */
function swapOut(library: MacroLibrary, drop: ButtonDrop, plan: DropPlan): MacroLibrary | null {
  if (drop.how !== 'swap' || plan.holder === null) return library
  if (plan.free === null) return null
  return assignSlot(library, drop.setId, plan.free, plan.holder.id)
}

/**
 * Put a shelf row on a button: an empty button takes it; a used one is replaced (its macro stays in the library) or
 * swapped (the two trade buttons, or the old one moves to the first empty button). A built-in is added to the library
 * first when it is not there. The library is unchanged for an unknown layout or row, or a Swap that cannot be done.
 */
export function placeOnButton(library: MacroLibrary, drop: ButtonDrop, mint: Mint = systemMint): MacroLibrary {
  const { setId, slot, pick } = drop
  const set = findSet(library, setId)
  const builtIn = BUILT_IN_MACROS.find((b) => b.id === pick.id)
  const known = pick.kind === 'macro' ? findMacro(library, pick.id) !== null : builtIn !== undefined
  if (set === null || !known) return library
  const plan = dropPlan(library, set, slot, pick)
  if (plan.same) return library
  if (drop.how === 'swap' && plan.holder !== null && plan.from !== null) return moveSlot(library, setId, plan.from, slot)
  const freed = swapOut(library, drop, plan)
  if (freed === null) return library
  if (pick.kind === 'macro' || builtIn === undefined) return assignSlot(freed, setId, slot, pick.id)
  const ensured = ensureBuiltIns(freed, mint, [builtIn])
  return assignSlot(ensured.library, setId, slot, ensured.ids[0])
}
