// macros/hotbarEntries.ts — what each of the game's hotbar buttons holds, for the read-only Hotbars
// view (owner, 2026-12-07: "where do i see my loadout bars that use the macros?"). Decoded only as
// far as the owner's files prove against his screenshots and the game's own `/alt list` numbers
// (MEASURED.md, "In-game macros"); anything else is shown as the raw code the file holds. A line
// reads `Page1Button5=E229,@-1,0000000000000000,0,,`: field 0 is the kind letter and its number,
// field 3 an item's id, field 4 the game's label, field 5 an item's name. Nothing here writes a
// hotbar section. Pure.

import { AA_TABLE } from '../aaTable.generated'
import { aaActivations } from './aaActivations'
import AA_NUMBERS from './aaNumbers.json'
import { type HotbarLine, hotbarSlot, parseHotbarLines } from './hotbars'
import { BUTTONS_PER_PAGE, FIRST_EDITABLE_PAGE, PAGES } from './limits'
import { parseSlotKey, slotKey } from './socials'
import type { GameMacro } from './types'

/**
 * `macro` E0 to E119, a macro button. `aa` E120 and up, the AA numbered 120 less. `skill` J, a
 * skill's number. `spell` P, a spell id (combat abilities such as Skull Bash). `item` M or U with
 * an item id. `other`: not decoded.
 */
export type HotbarKind = 'macro' | 'aa' | 'skill' | 'spell' | 'item' | 'other'

/** One hotbar button as the file holds it, decoded as far as measured. */
export interface HotbarEntry {
  bar: number
  page: number
  button: number
  kind: HotbarKind
  /** Field 0 as the file writes it: `E229`, `J16`, `M-1`. */
  code: string
  /** The macro slot (0 to 119), AA number, skill number, spell id or item id; null for `other`. */
  id: number | null
  /** The name the game wrote on the line, '' when none: an ability's label, an item's name. */
  label: string
}

/** AA buttons are `E<120 + the AA's number>`; below that the number is a macro slot. */
const AA_BASE = PAGES * BUTTONS_PER_PAGE
const CODE = /^([A-Za-z])(-?\d+)$/
const ITEM_KIND = /^[MU]$/i

/** The game writes a two-line label with `<BR>` (`Melee<BR>Attack`). */
function cleanLabel(text: string | undefined): string {
  return (text ?? '').replace(/<br>/gi, ' ').replace(/\s+/g, ' ').trim()
}

/** The kind and number a numbered code holds: `E229` an AA, `J16` a skill; null for any other. */
function numberedKind(letter: string, n: number): { kind: HotbarKind; id: number } | null {
  if (!(n >= 0)) return null
  if (letter === 'E') return n < AA_BASE ? { kind: 'macro', id: n } : { kind: 'aa', id: n - AA_BASE }
  if (letter === 'J') return { kind: 'skill', id: n }
  if (letter === 'P') return { kind: 'spell', id: n }
  return null
}

/** One `[HotButtons*]` line decoded. */
export function decodeHotbarLine(line: HotbarLine): HotbarEntry {
  const fields = line.value.split(',')
  const code = fields[0].trim()
  const base = { bar: line.bar, page: line.page, button: line.button, code }
  const m = CODE.exec(code)
  const letter = m === null ? '' : m[1].toUpperCase()
  const label = cleanLabel(fields[4])
  const numbered = numberedKind(letter, m === null ? NaN : Number(m[2]))
  if (numbered !== null) return { ...base, ...numbered, label }
  const itemId = Number(fields.at(3) ?? '')
  if (ITEM_KIND.test(letter) && Number.isInteger(itemId) && itemId > 0) {
    // An item's name is the last field; a name holding a comma runs over into more fields.
    return { ...base, kind: 'item', id: itemId, label: cleanLabel(fields.slice(5).join(',')) || label }
  }
  return { ...base, kind: 'other', id: null, label }
}

/** Every hotbar button of a character file's text, decoded. */
export function parseHotbarEntries(iniText: string): HotbarEntry[] {
  return parseHotbarLines(iniText).map(decodeHotbarLine)
}

/** One bar of the file and the pages of it that hold something, lowest first. */
export interface HotbarBar {
  bar: number
  pages: number[]
}

/** The bars the file holds, lowest first. A bar the file has no button on is not listed. */
export function hotbarBars(entries: readonly HotbarEntry[]): HotbarBar[] {
  const pages = new Map<number, Set<number>>()
  for (const e of entries) pages.set(e.bar, (pages.get(e.bar) ?? new Set<number>()).add(e.page))
  return [...pages.entries()].sort(([a], [b]) => a - b).map(([bar, held]) => ({ bar, pages: [...held].sort((a, b) => a - b) }))
}

/** One page of one bar: its twelve buttons (more if the file holds a higher one), null where empty. */
export function hotbarRow(entries: readonly HotbarEntry[], bar: number, page: number): (HotbarEntry | null)[] {
  const here = entries.filter((e) => e.bar === bar && e.page === page)
  const count = here.reduce((max, e) => Math.max(max, e.button), BUTTONS_PER_PAGE)
  return Array.from({ length: count }, (_, i) => here.find((e) => e.button === i + 1) ?? null)
}

/**
 * The game's own labels on these skill numbers in the owner's files (2026-12-07), so a button
 * written without one is still named. A number not here and with no label stays `Skill <n>`.
 */
const SKILL_NAMES: Readonly<Record<number, string>> = {
  8: 'Backstab',
  9: 'Bind Wound',
  16: 'Disarm',
  25: 'Feign Death',
  27: 'Forage',
  29: 'Hide',
  32: 'Mend',
  42: 'Sneak',
  67: 'Begging',
  73: 'Taunt'
}

/** Codes of the undecoded kinds whose name the game wrote on the owner's line (`Melee<BR>Attack`). */
const OTHER_NAMES: Readonly<Record<string, string>> = { B0: 'Melee Attack' }

const GAME_AA: Readonly<Record<string, string>> = AA_NUMBERS

let wikiAa: Map<number, string> | null = null

/** An AA's name by its number: the game's `/alt list` first, then the wiki's activation ids. */
export function aaName(id: number): string | null {
  const game = GAME_AA[String(id)] as string | undefined
  if (game !== undefined) return game
  wikiAa ??= new Map(aaActivations().map((a) => [a.id, a.name]))
  return wikiAa.get(id) ?? null
}

/** The ability a Reincarnation AA's button fires, from the wiki's hotkey cell (`Thrash: 4 ...`). */
function aaHotkey(name: string): string | null {
  const row = AA_TABLE.find((r) => r.name === name && r.hk !== undefined)
  const cut = row?.hk?.indexOf(':') ?? -1
  return row?.hk === undefined || cut <= 0 ? null : row.hk.slice(0, cut).trim()
}

/** What the names are looked up in: the file's macros, and spell names main found for spell ids. */
export interface HotbarNames {
  macros: readonly GameMacro[]
  spells: Readonly<Record<string, string>>
}

/** A hotbar button as the view writes it. */
export interface HotbarShown {
  title: string
  detail: string
  /** A macro button the Characters grid shows (`page:button`, pages 2 to 10); null otherwise. */
  slot: string | null
}

function shownMacro(entry: HotbarEntry, macros: readonly GameMacro[]): HotbarShown {
  const key = hotbarSlot(entry.id ?? -1)
  const at = key === null ? null : parseSlotKey(key)
  if (at === null) return { title: entry.code, detail: 'Not decoded', slot: null }
  const where = `page ${String(at.page)} button ${String(at.button)}`
  if (at.page < FIRST_EDITABLE_PAGE) return { title: entry.label || 'Built-in', detail: `The game's own macro, ${where}`, slot: null }
  const macro = macros.find((m) => m.page === at.page && m.button === at.button)
  const title = macro === undefined ? 'Empty macro button' : macro.name || 'Unnamed macro'
  return { title, detail: `Macro, ${where}`, slot: slotKey(at.page, at.button) }
}

function shownAa(id: number): HotbarShown {
  const name = aaName(id)
  if (name === null) return { title: `AA ${String(id)}`, detail: "Not in the app's AA list", slot: null }
  const hotkey = aaHotkey(name)
  return hotkey === null ? { title: name, detail: `AA ${String(id)}`, slot: null } : { title: hotkey, detail: `AA ${String(id)}, ${name}`, slot: null }
}

function shownOther(entry: HotbarEntry): HotbarShown {
  const name = entry.label || (OTHER_NAMES[entry.code.toUpperCase()] ?? '')
  return name === '' ? { title: entry.code, detail: 'Not decoded', slot: null } : { title: name, detail: entry.code, slot: null }
}

/** Each kind's words. `id` is the entry's number (-1 for `other`, which has none). */
const SHOWN: Record<HotbarKind, (entry: HotbarEntry, id: number, names: HotbarNames) => HotbarShown> = {
  macro: (entry, _id, names) => shownMacro(entry, names.macros),
  aa: (_entry, id) => shownAa(id),
  skill: (entry, id) => ({ title: entry.label || (SKILL_NAMES[id] ?? `Skill ${String(id)}`), detail: `Skill ${String(id)}`, slot: null }),
  spell: (entry, id, names) => ({ title: entry.label || (names.spells[String(id)] ?? `Spell ${String(id)}`), detail: `Ability, spell ${String(id)}`, slot: null }),
  item: (entry, id) => ({ title: entry.label || `Item ${String(id)}`, detail: `Item ${String(id)}`, slot: null }),
  other: (entry) => shownOther(entry)
}

/** What one hotbar button shows: its name where the data names it, else its kind and number. */
export function shownEntry(entry: HotbarEntry, names: HotbarNames): HotbarShown {
  return SHOWN[entry.kind](entry, entry.id ?? -1, names)
}

/** The spell ids of buttons the game wrote no name on: the ones to ask main to name. */
export function unnamedSpellIds(entries: readonly HotbarEntry[]): number[] {
  const ids = entries.filter((e) => e.kind === 'spell' && e.label === '' && e.id !== null).map((e) => e.id ?? 0)
  return [...new Set(ids)].sort((a, b) => a - b)
}
