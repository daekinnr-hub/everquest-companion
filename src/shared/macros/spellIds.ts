// macros/spellIds.ts — the game's real spell ids by name, for `/memspellslot`, read from the
// player's own spells_us.txt in main (src/main/spellIds.ts). Field 0 is the id, 1 the name, 36..51
// the class levels (resist/spellsUsParse.ts); no game patch has moved those. The resist table is
// not used here: it keeps one row per rank-folded name, so it holds no id for most ranks.

import { foldApostrophes } from '../spellSearch'
import COLUMNS from '../spellsUsColumns.json'

/** One spell a class can scribe. `classes` reads "CLR 1, PAL 9". */
export interface SpellIdRow {
  id: number
  name: string
  classes: string
}

/** A row with the name folded once, so a search does not fold 30,000 names a keystroke. */
export interface IndexedSpell extends SpellIdRow {
  fold: string
}

export interface SpellIdAsk {
  /** The search box's text; '' asks for no rows. */
  text: string
  /** Ids to name, for the hint under a `/memspellslot` line. */
  ids: number[]
  /** Only spells one of these classes can scribe (the spell set editor's picker); absent: all. */
  classes?: string[]
  /** Exact names to find ids for (the spell set editor's "fill from Suggested set"). */
  exact?: string[]
}

export interface SpellIdReply {
  /** False when the game's spell file could not be read. */
  available: boolean
  rows: SpellIdRow[]
  /** Id to name, for the asked ids a class can scribe. */
  names: Record<string, string>
  /** Name as asked to id, for `exact`; a name the file does not hold is absent. */
  idsByName?: Record<string, number>
}

const F_CLASS_FIRST = COLUMNS.fields.classFirst
/** The sixteen class-level fields, in the file's order (`shared/spellsUsColumns.json`, the one copy). */
const CLASS_CODES = COLUMNS.classOrder
/** 255 is "cannot use"; AA rows carry 254, which no spell gem holds. */
const FIRST_NOT_SCRIBED = 254
const MAX_TEXT = 64
const MAX_IDS = 20
export const SPELL_RESULTS = 30

function foldName(text: string): string {
  return foldApostrophes(text.toLowerCase())
}

/** The classes that can scribe the row, from the field after the name; '' when none can. */
function classesOf(line: string, from: number): string {
  let at = from
  for (let field = 2; field < F_CLASS_FIRST; field++) {
    const next = line.indexOf('^', at)
    if (next < 0) return ''
    at = next + 1
  }
  const out: string[] = []
  line
    .slice(at)
    .split('^', CLASS_CODES.length)
    .forEach((raw, i) => {
      const level = Number(raw)
      if (Number.isInteger(level) && level > 0 && level < FIRST_NOT_SCRIBED) out.push(`${CLASS_CODES[i]} ${String(level)}`)
    })
  return out.join(', ')
}

/** One line of the file as a spell a player can scribe, or null. Fields are found, not all split. */
export function parseSpellLine(line: string): IndexedSpell | null {
  const nameAt = line.indexOf('^') + 1
  const nameEnd = nameAt === 0 ? -1 : line.indexOf('^', nameAt)
  if (nameEnd < 0) return null
  const id = Number(line.slice(0, nameAt - 1))
  const name = line.slice(nameAt, nameEnd)
  if (!Number.isInteger(id) || id <= 0 || name === '') return null
  const classes = classesOf(line, nameEnd + 1)
  return classes === '' ? null : { id, name, classes, fold: foldName(name) }
}

/** Up to `maxLines` lines from an offset, so the caller can yield between runs. `next` null: done. */
export function readSpellRows(text: string, from: number, maxLines: number): { rows: IndexedSpell[]; next: number | null } {
  const rows: IndexedSpell[] = []
  let at = from
  for (let i = 0; i < maxLines && at < text.length; i++) {
    const found = text.indexOf('\n', at)
    const end = found < 0 ? text.length : found
    const row = parseSpellLine(text.slice(at, end))
    if (row !== null) rows.push(row)
    at = end + 1
  }
  return { rows, next: at >= text.length ? null : at }
}

/** 0 an exact name or id, 1 a name that starts with the text, 2 the rest. */
function rank(row: IndexedSpell, folded: string): number {
  if (row.fold === folded || String(row.id) === folded) return 0
  return row.fold.startsWith(folded) ? 1 : 2
}

/** True when one of `classes` (codes, "CLR") can scribe the row; no classes given: every row. */
export function scribedBy(row: SpellIdRow, classes: readonly string[] | undefined): boolean {
  if (classes === undefined || classes.length === 0) return true
  return row.classes.split(', ').some((c) => classes.includes(c.slice(0, 3)))
}

/** The spells whose name holds every word, or whose id is the text: closest first, then by name and id. */
export function searchSpells(
  index: readonly IndexedSpell[],
  text: string,
  limit: number = SPELL_RESULTS,
  classes?: readonly string[]
): SpellIdRow[] {
  const folded = foldName(text).trim()
  const words = folded.split(/\s+/).filter((w) => w !== '')
  if (words.length === 0) return []
  const hits = index.filter((r) => scribedBy(r, classes) && (String(r.id) === folded || words.every((w) => r.fold.includes(w))))
  hits.sort((a, b) => rank(a, folded) - rank(b, folded) || a.fold.localeCompare(b.fold) || a.id - b.id)
  return hits.slice(0, limit).map(({ id, name, classes }) => ({ id, name, classes }))
}

/** The id for each exact name (apostrophes and case folded); a row one of `classes` scribes first. */
export function idsForNames(index: readonly IndexedSpell[], names: readonly string[], classes?: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const name of names) {
    const fold = foldName(name)
    const rows = index.filter((r) => r.fold === fold)
    const row = rows.find((r) => scribedBy(r, classes)) ?? rows.at(0)
    if (row !== undefined) out[name] = row.id
  }
  return out
}

/** The spells of these exact names (apostrophes and case folded), once each; a name no class can scribe is left out. */
export function spellsNamed(index: readonly IndexedSpell[], names: readonly string[]): SpellIdRow[] {
  const folds = new Set(names.map((n) => foldName(n).trim()))
  const first = new Map<string, SpellIdRow>()
  for (const { id, name, classes, fold } of index) if (folds.has(fold) && !first.has(fold)) first.set(fold, { id, name, classes })
  return [...first.values()]
}

/** The spells a text may name right after `Spell:` or `Song:`, as the game's item link writes a scroll. */
export function scrollsIn(index: readonly IndexedSpell[], text: string): string[] {
  const after = [...text.matchAll(/(?:Spell|Song):\s+/gi)].map((m) => foldName(text.slice(m.index + m[0].length)))
  return [...new Set(index.filter((r) => after.some((t) => t.startsWith(r.fold))).map((r) => r.name))]
}

/** Strings from the renderer, bounded in count and length; null when absent. */
function readStrings(raw: unknown, max: number, length: number): string[] | null {
  if (!Array.isArray(raw)) return null
  return raw.filter((s): s is string => typeof s === 'string' && s.length <= length).slice(0, max)
}

/** What the renderer sent, bounded; anything else asks for nothing. */
export function readSpellIdAsk(raw: unknown): SpellIdAsk {
  if (typeof raw !== 'object' || raw === null) return { text: '', ids: [] }
  const { text, ids, classes, exact } = raw as { text?: unknown; ids?: unknown; classes?: unknown; exact?: unknown }
  const wanted = Array.isArray(ids) ? ids.filter((n): n is number => Number.isInteger(n)) : []
  const ask: SpellIdAsk = { text: typeof text === 'string' ? text.slice(0, MAX_TEXT) : '', ids: wanted.slice(0, MAX_IDS) }
  const codes = readStrings(classes, CLASS_CODES.length, 3)
  if (codes !== null) ask.classes = codes
  const names = readStrings(exact, MAX_IDS, MAX_TEXT)
  if (names !== null) ask.exact = names
  return ask
}
