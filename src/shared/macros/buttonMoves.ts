// macros/buttonMoves.ts — what is said about a macro moved, copied or deleted on a character's buttons, on
// one loadout or across two (fork #32), and where a copy lands. The change itself is buttons.ts `moveButton`.

import { type ButtonAt, type ButtonMove, macroAt, sameButton } from './buttons'
import { emptyButtons } from './groups'
import { hotbarText, hotbarsAfter } from './hotbars'
import { buttonText, parseSlotKey } from './socials'
import type { CharacterFileMacros, Macro, MacroLibrary, MacroSet } from './types'

/** Where a copy made by a click goes: the first empty button of the page shown, else of the whole layout. Null: it is full. */
export function copyTarget(library: MacroLibrary, set: MacroSet, page: number): string | null {
  const free = emptyButtons(library, set)
  return free.find((slot) => parseSlotKey(slot)?.page === page) ?? free.at(0) ?? null
}

function named(macro: Macro): string {
  return macro.name === '' ? 'the unnamed macro' : macro.name
}

/** What is said after a move or a copy. `library` is the one before it; `loadout` names the loadout it went to. */
export function movedText(library: MacroLibrary, move: ButtonMove, loadout: string): string {
  const macro = macroAt(library, move.from)
  if (macro === null) return 'That button is empty.'
  const holder = macroAt(library, move.to)
  const across = move.from.setId !== move.to.setId
  const where = across ? `${buttonText(move.to.slot)} of ${loadout}` : buttonText(move.to.slot)
  if (holder?.id === macro.id) return `${named(macro)} is on both buttons already.`
  if (!move.copy) return holder === null ? `Moved ${named(macro)} to ${where}.` : `Swapped ${named(macro)} and ${named(holder)}.`
  const over = holder === null ? `Copied ${named(macro)} to ${where}.` : `Copied ${named(macro)} over ${named(holder)} on ${where}. ${named(holder)} stays in your library.`
  return across ? `${over} An edit changes both.` : over
}

/** What is said after the macros on these buttons are taken off them. `library` is the one before it. */
export function deletedText(library: MacroLibrary, setId: string, slots: readonly string[]): string {
  if (slots.length !== 1) return `Deleted ${String(slots.length)} macros from their buttons. They stay in your library.`
  const macro = macroAt(library, { setId, slot: slots[0] })
  return macro === null ? 'That button is empty.' : `Deleted ${named(macro)} from ${buttonText(slots[0])}. It stays in your library.`
}

/** A drag under way: what it carries and what is under it. */
export interface DragNow {
  from: ButtonAt
  over: ButtonAt | null
  copy: boolean
}

/** The line over the buttons, as its strong first words and the rest. */
export function dragText(library: MacroLibrary, drag: DragNow): { lead: string; rest: string } {
  const over = drag.over === null || sameButton(drag.over, drag.from) ? null : macroAt(library, drag.over)
  if (drag.copy) return { lead: over === null ? 'Copying.' : `Copying over ${named(over)}.`, rest: 'Let go of Ctrl to move.' }
  return { lead: over === null ? 'Moving.' : `Swapping with ${named(over)}.`, rest: 'Hold Ctrl to copy.' }
}

/** A loadout a change touched, and the buttons it touched there. */
export interface TouchedLoadout {
  setId: string
  name: string
  file: Pick<CharacterFileMacros, 'macros' | 'hotbars'>
  slots: readonly string[]
}

/** The buttons a move changes: a copy leaves the one it came from alone. */
export function changedButtons(move: ButtonMove): ButtonAt[] {
  return move.copy ? [move.to] : [move.from, move.to]
}

/** The loadouts on screen these buttons belong to, each with the ones that are its own. */
export function touchedLoadouts(views: readonly { set: MacroSet; name: string; file: TouchedLoadout['file'] }[], buttons: readonly ButtonAt[]): TouchedLoadout[] {
  return views
    .map((v) => ({ setId: v.set.id, name: v.name, file: v.file, slots: buttons.filter((b) => b.setId === v.set.id).map((b) => b.slot) }))
    .filter((t) => t.slots.length > 0)
}

/** What the changed buttons do to the hotbars of each loadout touched; the loadout is named when there are two. Null: nothing. */
export function touchedHotbarText(next: MacroLibrary, touched: readonly TouchedLoadout[]): string | null {
  const texts: string[] = []
  for (const t of touched) {
    const text = hotbarText(hotbarsAfter(next, t.setId, t.file, t.slots))
    if (text !== null) texts.push(touched.length > 1 ? `${t.name}: ${text}` : text)
  }
  return texts.length === 0 ? null : texts.join(' ')
}
