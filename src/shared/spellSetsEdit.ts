// spellSetsEdit.ts - THE SPELL SET EDITOR'S WORKING COPY (fork #13, P2, beta).
//
// "a spell set editor: the current system is so clunky" (fork #13). The player edits a copy of one
// character file's sets in the app: rename, delete, new, copy in from another file, fill from the
// Suggested set, change, clear or move a gem. Nothing reaches the game until "Send to game file"
// (main/spellSetSend.ts), which writes `[SpellLoadouts]` with shared/spellSetsWrite.ts.
//
// Pure: every edit returns a new list. Tests: tests/spellSetsEdit.test.mts.

import type { ClassAbbr } from './classCombo'
import { classShortCode } from './classShortCodes'
import { SPELL_SET_GEMS, SPELL_SET_SLOTS, type SavedSpellSet, type SpellSetFile } from './spellSetsFile'
import type { SuggestPaneKind } from './spellSetSuggest'
import type { SpellSetToWrite } from './spellSetsWrite'

/** One set in the working copy. `key` is stable across edits; `slot` is the file slot it came from. */
export interface SpellSetDraft {
  key: string
  name: string
  /** Always SPELL_SET_GEMS long; null is an empty gem. */
  gems: (number | null)[]
  slot?: number
}

/**
 * Longest name the editor lets through: 15, the longest set name in the owner's own character files
 * on 2026-11-30 ("WSHDSHM: Combat"; 95 sets in four files, none longer; owner: "use my longest
 * today as I think there was a very short limit"). The game's real limit is not known: no number was
 * found in its UI files or message table, and a longer name has not been tried in game. A longer
 * name is refused, not cut. (The game's macro names stop at 15 too, macros/limits.ts.)
 */
export const SPELL_SET_NAME_MAX = 15

function padGems(gems: readonly (number | null)[]): (number | null)[] {
  const out: (number | null)[] = []
  for (let g = 0; g < SPELL_SET_GEMS; g++) out.push(gems[g] ?? null)
  return out
}

/** The file's sets as a working copy, in file order. */
export function draftsOf(sets: readonly SavedSpellSet[]): SpellSetDraft[] {
  return sets.map((s) => ({ key: `slot:${String(s.slot)}`, name: s.name, gems: padGems(s.gems), slot: s.slot }))
}

/** A key no set in the list holds. */
export function newDraftKey(sets: readonly SpellSetDraft[]): string {
  let n = 1
  const taken = new Set(sets.map((s) => s.key))
  while (taken.has(`new:${String(n)}`)) n++
  return `new:${String(n)}`
}

/**
 * `wanted`, or `wanted (2)`, `(3)`... when a set already has that name (case folded); `plain` numbers
 * it `wanted 2`. A numbered name past SPELL_SET_NAME_MAX has its base cut to fit the number.
 */
export function freeSetName(sets: readonly SpellSetDraft[], wanted: string, plain = false): string {
  const taken = new Set(sets.map((s) => s.name.trim().toLowerCase()))
  const base = wanted.trim() === '' ? 'New set' : wanted.trim()
  if (!taken.has(base.toLowerCase())) return base
  const numbered = (n: number): string => {
    const tail = plain ? ` ${String(n)}` : ` (${String(n)})`
    return base.slice(0, Math.max(1, SPELL_SET_NAME_MAX - tail.length)).trimEnd() + tail
  }
  let n = 2
  while (taken.has(numbered(n).toLowerCase())) n++
  return numbered(n)
}

/** The word a suggested set's kind gives its default name. */
// The Combat set (the `damage` kind) was `DPS` until the set became Combat (owner, 2026-11-30:
// "Damage is really combat mode"). `SH/EN/WZ:Combat` is 15, SPELL_SET_NAME_MAX. Pet: the Spell sets
// tab's own kind, saved from the Suggested pane or the workbench palette since 2026-12-01. Permanent
// (fork #15) is `Perm`: `SH/EN/WZ:Perm` is 13.
const KIND_WORDS: Readonly<Record<SuggestPaneKind, string>> = { buff: 'Buff', permanent: 'Perm', heal: 'Heal', damage: 'Combat', pet: 'Pet' }

/**
 * The default name of a set filled from the Suggested set: the classes' two-letter codes, a colon,
 * the kind (`SH:Buff`, `SH/EN:Heal`, `WZ:Combat`; owner, 2026-11-30). Taken in the file: `SH:Buff 2`.
 * Three classes and a number still fit SPELL_SET_NAME_MAX. The player can rename it.
 */
export function suggestedSetName(sets: readonly SpellSetDraft[], classes: readonly ClassAbbr[], kind: SuggestPaneKind): string {
  const codes = [...new Set(classes.map(classShortCode))]
  const word = KIND_WORDS[kind]
  const full = codes.length === 0 ? word : `${codes.join('/')}:${word}`
  return freeSetName(sets, full.length <= SPELL_SET_NAME_MAX ? full : `${codes.join('')}:${word}`.slice(0, SPELL_SET_NAME_MAX), true)
}

function update(sets: readonly SpellSetDraft[], key: string, change: (s: SpellSetDraft) => SpellSetDraft): SpellSetDraft[] {
  return sets.map((s) => (s.key === key ? change(s) : s))
}

export function renameSet(sets: readonly SpellSetDraft[], key: string, name: string): SpellSetDraft[] {
  return update(sets, key, (s) => ({ ...s, name }))
}

export function deleteSets(sets: readonly SpellSetDraft[], keys: readonly string[]): SpellSetDraft[] {
  return sets.filter((s) => !keys.includes(s.key))
}

/** A new set at the end of the list, its name made free; gems given are padded or cut to 14. */
export function addSet(sets: readonly SpellSetDraft[], name: string, gems: readonly (number | null)[] = []): SpellSetDraft[] {
  return [...sets, { key: newDraftKey(sets), name: freeSetName(sets, name), gems: padGems(gems) }]
}

/** Put a spell (or nothing) in one gem, 0-based. */
export function setGem(sets: readonly SpellSetDraft[], key: string, gem: number, id: number | null): SpellSetDraft[] {
  if (gem < 0 || gem >= SPELL_SET_GEMS) return [...sets]
  return update(sets, key, (s) => ({ ...s, gems: s.gems.map((g, i) => (i === gem ? id : g)) }))
}

/** Move one gem to another place, the gems between shifting one along. */
export function moveGem(sets: readonly SpellSetDraft[], key: string, from: number, to: number): SpellSetDraft[] {
  if (from === to || from < 0 || to < 0 || from >= SPELL_SET_GEMS || to >= SPELL_SET_GEMS) return [...sets]
  return update(sets, key, (s) => {
    const gems = [...s.gems]
    const [moved] = gems.splice(from, 1)
    gems.splice(to, 0, moved)
    return { ...s, gems }
  })
}

/** Replace a set's gems (fill from the Suggested set): given ids first, the rest empty. */
export function fillSet(sets: readonly SpellSetDraft[], key: string, ids: readonly (number | null)[]): SpellSetDraft[] {
  return update(sets, key, (s) => ({ ...s, gems: padGems(ids) }))
}

/** Why a working copy cannot be sent. */
export type SpellSetProblemKind = 'empty-name' | 'bad-character' | 'too-long' | 'duplicate' | 'too-many' | 'bad-gem'

export interface SpellSetProblem {
  kind: SpellSetProblemKind
  /** The set's name as typed; '' for a problem of the whole list. */
  name: string
}

/** A name character the file cannot carry: a line break or other control, `=`, or past Latin-1. */
function badCharacter(name: string): boolean {
  for (const ch of name) {
    const c = ch.codePointAt(0) ?? 0
    if (c < 0x20 || c === 0x7f || c > 0xff || ch === '=') return true
  }
  return false
}

function nameProblem(name: string, gameNames: ReadonlySet<string>): SpellSetProblemKind | null {
  const n = name.trim()
  if (n === '') return 'empty-name'
  if (badCharacter(n)) return 'bad-character'
  return n.length > SPELL_SET_NAME_MAX && !gameNames.has(n) ? 'too-long' : null
}

function gemsOk(gems: readonly (number | null)[]): boolean {
  return gems.length <= SPELL_SET_GEMS && gems.every((g) => g === null || (Number.isInteger(g) && g > 0))
}

/**
 * Everything that blocks a send: the 60-set limit, names, duplicates (case folded), gem values.
 * `gameNames` are the names the file holds now: the game wrote them, so one longer than
 * SPELL_SET_NAME_MAX (a guess from the owner's files) is kept as it is, never refused.
 */
export function spellSetProblems(
  sets: readonly { name: string; gems: readonly (number | null)[] }[],
  gameNames: readonly string[] = []
): SpellSetProblem[] {
  const out: SpellSetProblem[] = []
  if (sets.length > SPELL_SET_SLOTS) out.push({ kind: 'too-many', name: '' })
  const known = new Set(gameNames.map((n) => n.trim()))
  const seen = new Set<string>()
  for (const s of sets) {
    const kind = nameProblem(s.name, known)
    if (kind !== null) out.push({ kind, name: s.name })
    const fold = s.name.trim().toLowerCase()
    if (kind === null && seen.has(fold)) out.push({ kind: 'duplicate', name: s.name })
    seen.add(fold)
    if (!gemsOk(s.gems)) out.push({ kind: 'bad-gem', name: s.name })
  }
  return out
}

export function problemText(p: SpellSetProblem): string {
  switch (p.kind) {
    case 'too-many':
      return `The game keeps at most ${String(SPELL_SET_SLOTS)} spell sets. Delete some first.`
    case 'empty-name':
      return 'A set has no name.'
    case 'bad-character':
      return `"${p.name}": a name cannot hold "=", a line break, or letters outside Western European.`
    case 'too-long':
      return `"${p.name}" is longer than ${String(SPELL_SET_NAME_MAX)} characters.`
    case 'duplicate':
      return `Two sets are named "${p.name.trim()}".`
    case 'bad-gem':
      return `"${p.name}" holds a gem that is not a spell id.`
  }
}

/** The working copy as the writer takes it: names trimmed, the file slot kept. */
export function setsToWrite(sets: readonly SpellSetDraft[]): SpellSetToWrite[] {
  return sets.map((s) => (s.slot === undefined ? { name: s.name.trim(), gems: s.gems } : { name: s.name.trim(), gems: s.gems, slot: s.slot }))
}

/** What a send would change, one set at a time. */
export interface SpellSetChange {
  kind: 'added' | 'removed' | 'changed'
  name: string
  /** `changed`: the name the file holds now, when the set is renamed. */
  was?: string
  /** `changed` and `added`: the gems that differ (1-based), file value first. */
  gems: { gem: number; was: number | null; now: number | null }[]
}

function gemChanges(was: readonly (number | null)[], now: readonly (number | null)[]): SpellSetChange['gems'] {
  const out: SpellSetChange['gems'] = []
  for (let g = 0; g < SPELL_SET_GEMS; g++) {
    const a = was[g] ?? null
    const b = now[g] ?? null
    if (a !== b) out.push({ gem: g + 1, was: a, now: b })
  }
  return out
}

/** The working copy against the file it was loaded from: removed, then changed and added in list order. */
export function diffWorkingCopy(base: readonly SavedSpellSet[], sets: readonly SpellSetDraft[]): SpellSetChange[] {
  const keys = new Set(sets.map((s) => s.key))
  const out: SpellSetChange[] = base
    .filter((b) => !keys.has(`slot:${String(b.slot)}`))
    .map((b) => ({ kind: 'removed', name: b.name, gems: [] }))
  const bySlot = new Map(base.map((b) => [`slot:${String(b.slot)}`, b]))
  for (const s of sets) {
    const b = bySlot.get(s.key)
    if (b === undefined) {
      out.push({ kind: 'added', name: s.name.trim(), gems: gemChanges([], s.gems) })
      continue
    }
    const gems = gemChanges(b.gems, s.gems)
    const renamed = b.name !== s.name.trim()
    if (renamed || gems.length > 0) out.push({ kind: 'changed', name: s.name.trim(), ...(renamed ? { was: b.name } : {}), gems })
  }
  return out
}

/** One change as a line of the review, spell ids named by `nameOf`. */
export function changeText(c: SpellSetChange, nameOf: (id: number) => string): string {
  const gem = (id: number | null): string => (id === null ? 'empty' : nameOf(id))
  if (c.kind === 'removed') return `Delete "${c.name}"`
  if (c.kind === 'added') {
    const spells = c.gems.map((g) => gem(g.now))
    return `New "${c.name}": ${spells.length === 0 ? 'no spells' : spells.join(', ')}`
  }
  const parts: string[] = []
  if (c.was !== undefined) parts.push(`rename "${c.was}" to "${c.name}"`)
  for (const g of c.gems) parts.push(`gem ${String(g.gem)}: ${gem(g.was)} -> ${gem(g.now)}`)
  return `"${c.name}": ${parts.join('; ')}`
}

/** The sets of a working copy as SavedSpellSet rows, so the read-only helpers (likeness) apply. */
export function draftsAsSets(sets: readonly SpellSetDraft[]): SavedSpellSet[] {
  return sets.map((s, i) => ({ slot: s.slot ?? SPELL_SET_SLOTS + i + 1, name: s.name, gems: s.gems }))
}

/** Why a send or a restore did not happen. Each has its own sentence (`writeResultText`). */
export type SpellSetWriteRefusal =
  | 'no-folder'
  | 'bad-request'
  | 'not-a-character-file'
  | 'unsavable'
  | 'game-running'
  | 'game-unknown'
  | 'read-failed'
  | 'changed-since-read'
  | 'check-failed'
  | 'no-backup'
  | 'already-same'
  | 'backup-failed'
  | 'write-failed'
  | 'verify-failed'
  | 'unexpected'

export type SpellSetWriteResult =
  /** Written and read back. `backup` is the app's copy of the file as it was just before. */
  | { ok: true; backup: string }
  | { ok: false; reason: SpellSetWriteRefusal; problems?: SpellSetProblem[]; putBack?: boolean; backup?: string }

/** What the game needs after a good write: it reads the file only at a full start (measured). */
const AFTER_WRITE_TAIL =
  'Quit EverQuest fully and start it again to see the change: the game reads this file only when it starts, not on a camp.'

/** A restore's answer: as a send's, but a good one says "Restored", not "Sent". */
export function restoreResultText(r: SpellSetWriteResult): string {
  return r.ok ? `Restored. ${AFTER_WRITE_TAIL}` : writeResultText(r)
}

export function writeResultText(r: SpellSetWriteResult): string {
  if (r.ok) return `Sent. ${AFTER_WRITE_TAIL}`
  switch (r.reason) {
    case 'game-running':
      return 'EverQuest is running. Quit the game fully (and the launcher), then send again.'
    case 'game-unknown':
      return 'The app could not tell whether EverQuest is running, so nothing was written.'
    case 'changed-since-read':
      return 'The game changed this file since you opened it (a set saved in game?). Nothing was written. Load the file again.'
    case 'unsavable':
      return (r.problems ?? []).map(problemText).join(' ') || 'Some sets cannot be written.'
    case 'backup-failed':
      return 'The app could not keep a copy of the file first, so nothing was written.'
    case 'verify-failed':
      return r.putBack === true
        ? 'The file did not read back as sent; it was put back as it was.'
        : 'The file did not read back as sent and could not be put back. Restore it from the copies list.'
    case 'already-same':
      return 'The game file already holds these sets.'
    case 'no-backup':
      return 'That copy could not be read.'
    default:
      return `Nothing was written (${r.reason}).`
  }
}

/** A set from any character file the editor can copy in. */
export interface SpellSetCopySource {
  key: string
  label: string
  set: SavedSpellSet
}

/** Every file's sets to copy from: the other files first, then this file's own (to duplicate one). */
export function copySources(files: readonly SpellSetFile[], current: string): SpellSetCopySource[] {
  const others = files.filter((f) => f.file !== current)
  const own = files.filter((f) => f.file === current)
  return [...others, ...own].flatMap((f) =>
    f.sets.map((s) => ({
      key: `${f.file}|${String(s.slot)}`,
      label: f.file === current ? `This file: ${s.name}` : `${f.character} (loadout ${String(f.loadout)}): ${s.name}`,
      set: s
    }))
  )
}

/** The suggested gems as spell ids, in order; names the spell file does not hold are left out and listed. */
export function suggestedIds(names: readonly string[], idsByName: Readonly<Record<string, number>>): { ids: number[]; missing: string[] } {
  const ids: number[] = []
  const missing: string[] = []
  for (const n of names) {
    const id = idsByName[n]
    if (id === undefined) missing.push(n)
    else ids.push(id)
  }
  return { ids, missing }
}
