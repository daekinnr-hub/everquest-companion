// macros/builtIns.ts — the macros the app ships, ready to put on a character's buttons (owner, 2026-12-07: "it would be
// nice to have 2 macro's the users can add in: inventory Export, pet and other export. Then they can just click those
// buttons and it will do the 4-5 commands each"). Pure and immutable, like library.ts.
//
// Each line is built from the command the app already names (the /outputfile kinds and the log commands), so a macro
// never types a command the Exports menu does not list. The commands are spaced with `/pause`: the game runs a line's
// command first and then waits (commands.ts, "/pause"), so every line but the last carries the pause, and the commands
// go out about a second apart.
//
// A built-in becomes an ordinary library macro the first time it is used: one the library already holds with the same
// name, colour and lines is reused, never added twice. It then places, moves and sends like any other macro.

import { INVENTORY_EXPORT_WINDOWS } from '../outputs/heldExport'
import { outputKind, type OutputKindId } from '../outputs/kinds'
import { LOG_COMMANDS, type LogCommandId } from '../outputs/logCommands'
import { emptyButtons } from './groups'
import { newMacro, sameBody } from './library'
import { assignSlot, findSet } from './sets'
import { addOwnTag } from './tags'
import { parseSlotKey } from './socials'
import type { Macro, MacroBody, MacroLibrary, MacroSet, Mint } from './types'

export type BuiltInId = 'export-inv' | 'pet-aa'

export interface BuiltInMacro extends MacroBody {
  id: BuiltInId
  /** What it does and what to do first, for a hover; kept as the library macro's note. */
  hover: string
}

/** Tenths of a second between two commands: about one second. */
export const BUILT_IN_PAUSE = 10

/** The tag a built-in carries in the library: a group (Groups...) that puts both on or takes both off. */
export const BUILT_IN_TAG = 'exports'

/** One command a line: each but the last runs, then waits (commands.ts), so they go out about a second apart. */
export function pausedLines(commands: readonly string[], tenths: number = BUILT_IN_PAUSE): string[] {
  return commands.map((command, i) => (i < commands.length - 1 ? `/pause ${String(tenths)}, ${command}` : command))
}

function logCommand(id: LogCommandId): string {
  const def = LOG_COMMANDS.find((c) => c.id === id)
  if (def === undefined) throw new Error(`no log command ${id}`)
  return def.command
}

const EXPORT_KINDS: readonly OutputKindId[] = ['inventory', 'spellbook', 'faction', 'achievements']
/** The owner's order: the pet's gear and the AAs first, then /who, /friends, and the pet's name. */
const LOG_IDS: readonly LogCommandId[] = ['petCheck', 'altList', 'who', 'friends', 'petLeader']

export const BUILT_IN_MACROS: readonly BuiltInMacro[] = [
  {
    id: 'export-inv',
    name: 'Export Inv',
    color: 1,
    lines: pausedLines(EXPORT_KINDS.map((k) => outputKind(k).command)),
    hover: `Writes your inventory, spellbook, faction and achievements files, a second apart. Open ${INVENTORY_EXPORT_WINDOWS} first.`
  },
  {
    id: 'pet-aa',
    name: 'Pet & AA',
    color: 18,
    lines: pausedLines(LOG_IDS.map(logCommand)),
    hover: "Prints your pet's gear, your AAs, your /who row, your friends and your pet's name to the log, a second apart, for the app to read."
  }
]

/** The library macro that is this built-in (the same name, colour and lines), or null. */
export function libraryBuiltIn(library: MacroLibrary, builtIn: MacroBody): Macro | null {
  return library.macros.find((m) => sameBody(m, builtIn)) ?? null
}

export interface EnsuredBuiltIns {
  library: MacroLibrary
  /** Each built-in's library macro, in the order asked. */
  ids: string[]
  added: number
}

/** Each built-in in the library: one already there is reused; a missing one is added at the end, tagged, its hover as its note. */
export function ensureBuiltIns(library: MacroLibrary, mint: Mint, which: readonly BuiltInMacro[] = BUILT_IN_MACROS): EnsuredBuiltIns {
  let next = library
  const ids: string[] = []
  for (const builtIn of which) {
    const have = libraryBuiltIn(next, builtIn)
    if (have !== null) {
      ids.push(have.id)
      continue
    }
    const macro = { ...newMacro(mint, builtIn, [BUILT_IN_TAG]), note: builtIn.hover }
    next = { ...next, macros: [...next.macros, macro] }
    ids.push(macro.id)
  }
  const added = next.macros.length - library.macros.length
  return { library: added > 0 ? addOwnTag(next, BUILT_IN_TAG) : next, ids, added }
}

/** A built-in on a button. */
export interface BuiltInSpot {
  builtIn: BuiltInMacro
  slot: string
}

export interface BuiltInsStatus {
  /** The built-ins already on this layout, where they sit. */
  on: BuiltInSpot[]
  /** The rest, on the first empty buttons they would take. */
  landing: BuiltInSpot[]
  /** The ones with no empty button left. */
  left: BuiltInMacro[]
}

function slotOrder(slot: string): number {
  const at = parseSlotKey(slot)
  return at === null ? Number.MAX_SAFE_INTEGER : at.page * 100 + at.button
}

/** The slot a library macro sits on in a layout, the first by button order; null when it is on none. */
export function slotOf(set: MacroSet, macroId: string): string | null {
  const slots = Object.entries(set.slots)
    .filter(([, id]) => id === macroId)
    .map(([slot]) => slot)
  return slots.sort((a, b) => slotOrder(a) - slotOrder(b)).at(0) ?? null
}

/** The built-ins against a layout: which are on it, and where the rest would go. Nothing is changed. */
export function builtInsStatus(library: MacroLibrary, set: MacroSet, which: readonly BuiltInMacro[] = BUILT_IN_MACROS): BuiltInsStatus {
  const on: BuiltInSpot[] = []
  const missing: BuiltInMacro[] = []
  for (const builtIn of which) {
    const macro = libraryBuiltIn(library, builtIn)
    const slot = macro === null ? null : slotOf(set, macro.id)
    if (slot === null) missing.push(builtIn)
    else on.push({ builtIn, slot })
  }
  const free = emptyButtons(library, set)
  const landing = missing.slice(0, free.length).map((builtIn, i) => ({ builtIn, slot: free[i] }))
  return { on, landing, left: missing.slice(landing.length) }
}

/** The built-ins not yet on this layout, put on its first empty buttons (added to the library first when missing). */
export function putBuiltInsOn(library: MacroLibrary, setId: string, mint: Mint, which: readonly BuiltInMacro[] = BUILT_IN_MACROS): MacroLibrary {
  const set = findSet(library, setId)
  if (set === null) return library
  const { landing } = builtInsStatus(library, set, which)
  if (landing.length === 0) return library
  const ensured = ensureBuiltIns(library, mint, landing.map((l) => l.builtIn))
  return landing.reduce((next, l, i) => assignSlot(next, setId, l.slot, ensured.ids[i]), ensured.library)
}

/** The built-ins this layout does not hold yet, as library macro ids (added first when missing): what "Pick the buttons" places. */
export function builtInsToPlace(library: MacroLibrary, set: MacroSet, mint: Mint, which: readonly BuiltInMacro[] = BUILT_IN_MACROS): EnsuredBuiltIns {
  const here = new Set(builtInsStatus(library, set, which).on.map((s) => s.builtIn.id))
  return ensureBuiltIns(library, mint, which.filter((b) => !here.has(b.id)))
}

function spotText(spot: BuiltInSpot): string {
  const at = parseSlotKey(spot.slot)
  return at === null ? spot.builtIn.name : `${spot.builtIn.name} on page ${String(at.page)}, button ${String(at.button)}`
}

function list(parts: readonly string[]): string {
  return parts.length <= 1 ? (parts.at(0) ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1) ?? ''}`
}

/** What the offer says about a layout: where they would go, which are there already, and what does not fit. */
export function builtInsText(status: BuiltInsStatus): string {
  const out: string[] = []
  if (status.landing.length > 0) out.push(`Goes: ${list(status.landing.map(spotText))}.`)
  if (status.on.length > 0) out.push(`Already here: ${list(status.on.map(spotText))}.`)
  if (status.left.length > 0) out.push(`No empty button for ${list(status.left.map((b) => b.name))}.`)
  return out.join(' ')
}
