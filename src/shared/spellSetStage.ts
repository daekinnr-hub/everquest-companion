// spellSetStage.ts - THE SAVED SET WORKBENCH'S STAGED CHANGES, AND WHAT ITS CLICKS DO (fork #13).
//
// Owner, 2026-12-01: "there are just way to many steps to go through"; "workflow on the Spell saved
// sets needs to be beter, you havve to click edit sets, then click gems, then change". He picked the
// mockup's design B, a workbench: the sets on the left, the picked set's 14 gems in the middle, a
// spell palette on the right. Click a gem, then a spell (or drag one onto a gem); the spell lands and
// the pick moves on to the next empty gem. And "Suggested sets to be able to be "Saved to" a set
// (either overwriting or a new set)", with the closest saved set's difference beside the suggestion
// (his "include the DIFF from option C").
//
// Every edit stays in the app until Send (main/spellSetSend.ts, unchanged): this is the working copy
// of one character file with its Undo history. The edits themselves are spellSetsEdit.ts.
//
// Pure: no React, no Electron. Tests: tests/spellSetStage.test.mts.

import { spellCanonKey, spellUpgrade } from './spellKey'
import type { LineRef } from './spellLineRef'
import { addSet, diffWorkingCopy, draftsAsSets, draftsOf, freeSetName, type SpellSetChange, type SpellSetDraft } from './spellSetsEdit'
import { similarSets, type SpellSetFile } from './spellSetsFile'
import type { ClassAbbr } from './classCombo'
import type { UnlockSpell } from './levelUnlocks'
import { compareSavedSet, type SavedSetChoice } from './spellSetSuggest'

/** Undo steps kept per file. */
export const STAGE_UNDO_MAX = 100

/** One character file's staged sets. */
export interface StagedSets {
  /** The file as read when the edits began: the base the changes are against, and the stamp a send carries. */
  base: SpellSetFile
  sets: SpellSetDraft[]
  /** Earlier states of `sets`, newest last; Undo takes the last. */
  past: SpellSetDraft[][]
  /** The last edit's tag: a run of edits with one tag (typing a name) is one Undo step. */
  tag: string | null
  /**
   * A newer read of the file, when the game changed it on disk under staged changes. The send still
   * carries the base's stamp, so main refuses it as changed since read; Undo all takes this one.
   */
  newer?: SpellSetFile
}

/** A file's sets with nothing staged. */
export function stageOf(file: SpellSetFile): StagedSets {
  return { base: file, sets: draftsOf(file.sets), past: [], tag: null }
}

function sameDraft(a: SpellSetDraft, b: SpellSetDraft): boolean {
  return a.key === b.key && a.name === b.name && a.gems.length === b.gems.length && a.gems.every((g, i) => g === b.gems[i])
}

function sameSets(a: readonly SpellSetDraft[], b: readonly SpellSetDraft[]): boolean {
  return a.length === b.length && a.every((s, i) => sameDraft(s, b[i]))
}

/** What a send would change; empty when the staged sets are the file's. */
export function stagedChanges(st: StagedSets): SpellSetChange[] {
  return diffWorkingCopy(st.base.sets, st.sets)
}

/**
 * One pure edit applied. An edit that changes nothing is no step. With a `tag` equal to the last
 * edit's, the step joins it (each key typed into a name is not an Undo of its own).
 */
export function stageEdit(st: StagedSets, change: (sets: SpellSetDraft[]) => SpellSetDraft[], tag: string | null = null): StagedSets {
  const sets = change(st.sets)
  if (sameSets(sets, st.sets)) return st
  const join = tag !== null && tag === st.tag
  return { ...st, sets, past: join ? st.past : [...st.past, st.sets].slice(-STAGE_UNDO_MAX), tag }
}

export function stageUndo(st: StagedSets): StagedSets {
  const prev = st.past.at(-1)
  return prev === undefined ? st : { ...st, sets: prev, past: st.past.slice(0, -1), tag: null }
}

/**
 * Every staged change dropped. Itself one Undo step, so a slip can be taken back; after the file
 * changed on disk it starts over from the newer read instead (the old steps were against the old file).
 */
export function stageUndoAll(st: StagedSets): StagedSets {
  if (st.newer !== undefined) return stageOf(st.newer)
  const fresh = draftsOf(st.base.sets)
  if (sameSets(fresh, st.sets)) return st
  return { ...st, sets: fresh, past: [...st.past, st.sets].slice(-STAGE_UNDO_MAX), tag: null }
}

/**
 * A new read of the file met the staged state. The same bytes keep everything. Other bytes with
 * nothing staged start over from them; with changes staged, the changes stay and the read is held
 * as `newer` (the send is then refused as changed since read: the existing guard, never a merge).
 */
export function stageRebase(st: StagedSets | undefined, file: SpellSetFile): StagedSets {
  if (st?.base.file !== file.file) return stageOf(file)
  if ((st.base.stamp ?? '') === (file.stamp ?? '')) return st.newer === undefined ? st : { ...st, newer: undefined }
  if (stagedChanges(st).length === 0) return stageOf(file)
  return st.newer?.stamp === file.stamp ? st : { ...st, newer: file }
}

/** Each set's state against the file: a new set, an edited one, or as in the file (absent). */
export function stagedStatus(st: StagedSets): Record<string, 'new' | 'edited'> {
  const base = new Map(draftsOf(st.base.sets).map((d) => [d.key, d]))
  const out: Record<string, 'new' | 'edited'> = {}
  for (const s of st.sets) {
    const b = base.get(s.key)
    if (b === undefined) out[s.key] = 'new'
    else if (!sameDraft({ ...b, name: b.name.trim() }, { ...s, name: s.name.trim() })) out[s.key] = 'edited'
  }
  return out
}

/** The gem the pick moves to: the next empty one after `from`, else the first empty one, else the next. */
export function nextGemSlot(gems: readonly (number | null)[], from: number): number {
  for (let g = from + 1; g < gems.length; g++) if (gems[g] === null) return g
  for (let g = 0; g < from; g++) if (gems[g] === null) return g
  return Math.min(from + 1, gems.length - 1)
}

/**
 * A spell put in one gem of a set, and where the pick goes next. A spell the set already holds moves
 * there (its old gem empties): a set holds a spell once, as the game's spell bar does.
 */
export function placeSpell(sets: readonly SpellSetDraft[], key: string, gem: number, id: number): { sets: SpellSetDraft[]; next: number } {
  const set = sets.find((s) => s.key === key)
  if (set === undefined || gem < 0 || gem >= set.gems.length) return { sets: [...sets], next: gem }
  const gems = set.gems.map((g, i) => (i === gem ? id : g === id ? null : g))
  return { sets: sets.map((s) => (s.key === key ? { ...s, gems } : s)), next: nextGemSlot(gems, gem) }
}

/** Two gems of a set trade places (a gem dragged onto another). */
export function swapGems(sets: readonly SpellSetDraft[], key: string, a: number, b: number): SpellSetDraft[] {
  return sets.map((s) => {
    if (s.key !== key || a === b || a < 0 || b < 0 || a >= s.gems.length || b >= s.gems.length) return s
    const gems = [...s.gems]
    ;[gems[a], gems[b]] = [gems[b], gems[a]]
    return { ...s, gems }
  })
}

/** A copy of a set at the end of the list, named `<name> 2` (or the next free number). */
export function duplicateSet(sets: readonly SpellSetDraft[], key: string): SpellSetDraft[] {
  const set = sets.find((s) => s.key === key)
  return set === undefined ? [...sets] : addSet(sets, freeSetName(sets, set.name, true), set.gems)
}

/** The sets whose name holds the text (case folded); all of them for no text. */
export function findSets<T extends { name: string }>(sets: readonly T[], text: string): T[] {
  const t = text.trim().toLowerCase()
  return t === '' ? [...sets] : sets.filter((s) => s.name.toLowerCase().includes(t))
}

/** A set's look-alike tag in the list: `same` spells as another set, or `≈N` spells apart. */
export interface LikenessTag {
  tag: string
  /** The set it looks like. */
  other: string
  apart: number
}

/** For each set that holds the same spells as another, or one or two apart (`similarSets`), its closest. */
export function likenessTags(sets: readonly SpellSetDraft[]): Record<string, LikenessTag> {
  const keysOf = new Map<string, string[]>()
  for (const s of sets) keysOf.set(s.name, [...(keysOf.get(s.name) ?? []), s.key])
  const out: Record<string, LikenessTag> = {}
  const mark = (name: string, other: string, apart: number): void => {
    for (const key of keysOf.get(name) ?? []) {
      if (out[key] === undefined || out[key].apart > apart) out[key] = { tag: apart === 0 ? 'same' : `≈${String(apart)}`, other, apart }
    }
  }
  for (const p of similarSets(draftsAsSets(sets))) {
    mark(p.a, p.b, p.apart)
    mark(p.b, p.a, p.apart)
  }
  return out
}

/** How far one saved set is from the suggestion: what would go, what would come in. */
export interface SetCloseness {
  key: string
  name: string
  /** Suggested spells the set already holds. */
  same: number
  /** The set's older rungs of a suggested spell (`newer`): an upgrade, neither going nor coming in here. */
  older: number
  /** The set's spells the suggestion does not hold (they would go). */
  out: string[]
  /** The suggestion's spells the set does not hold (they would come in). */
  in: string[]
  /** Spells apart, counted from the bigger side (as `similarSets` counts). */
  apart: number
}

/**
 * The sets ranked by how close they are to the suggestion, closest first: fewest spells apart, then
 * more held in common, then by name. Spells are compared by name, rank word and apostrophes folded
 * (`spellCanonKey`). `newer` maps an older rung (folded) to the newer spell that replaces it at the
 * level (`olderRungs`): a set holding Healing is that close to a suggestion of Greater Healing.
 */
export function closestSets(
  sets: readonly { key: string; name: string; spells: readonly string[] }[],
  suggested: readonly string[],
  newer: ReadonlyMap<string, string> = new Map()
): SetCloseness[] {
  const want = new Map(suggested.map((n) => [spellUpgrade(n).key, n]))
  const ranked = sets.map((s) => {
    const have = new Map(s.spells.map((n) => [spellUpgrade(n).key, n]))
    // Each newer spell is claimed once: two older rungs of one line are one upgrade and one spell that goes.
    const upgraded = new Set<string>()
    const covered = new Set<string>()
    for (const k of have.keys()) {
      const up = spellUpgrade(newer.get(k) ?? '').key
      if (want.has(k) || !want.has(up) || have.has(up) || covered.has(up)) continue
      upgraded.add(k)
      covered.add(up)
    }
    const out = [...have].filter(([k]) => !want.has(k) && !upgraded.has(k)).map(([, n]) => n)
    const inn = [...want].filter(([k]) => !have.has(k) && !covered.has(k)).map(([, n]) => n)
    const same = [...want.keys()].filter((k) => have.has(k)).length
    return { key: s.key, name: s.name, same, older: upgraded.size, out, in: inn, apart: Math.max(out.length, inn.length) }
  })
  return ranked.sort((a, b) => a.apart - b.apart || b.same - a.same || a.name.localeCompare(b.name))
}

/** Each saved spell that is an older rung at the level, folded, to the spell that replaces it (`compareSavedSet`). */
export function olderRungs(
  saved: readonly string[],
  spells: readonly UnlockSpell[],
  at: { classes: readonly ClassAbbr[]; level: number; cap?: number }
): Map<string, string> {
  return new Map(compareSavedSet([...new Set(saved)], spells, at).older.map((o) => [spellUpgrade(o.have).key, o.newest]))
}

/** One set the Suggested pane's compare can lay against the suggestion. */
export interface CompareChoice {
  /** `<file>|<draft key>` for a set of the file saved into, `<file>|<slot>` for another file's. */
  key: string
  label: string
  /** The set's own name, for the diff's header. */
  name: string
  spells: string[]
  /** The staged set's key, for a set of the file saved into: only those can be overwritten. */
  draftKey?: string
}

/**
 * The compare picker's sets: the staged sets of the file the Suggested pane saves into, closest to the
 * suggestion first (each "N of M same"), then the other character files' saved sets as before
 * (`savedSetChoices`, the player's own first), so a set on another loadout can still be compared.
 */
export function compareChoices(
  file: string,
  staged: readonly { key: string; name: string; spells: readonly string[] }[],
  others: readonly SavedSetChoice[],
  against: { suggested: readonly string[]; newer?: ReadonlyMap<string, string> }
): CompareChoice[] {
  const { suggested, newer } = against
  const spellsOf = new Map(staged.map((s) => [s.key, [...s.spells]]))
  const own = closestSets(staged, suggested, newer).map((r) => ({
    key: `${file}|${r.key}`,
    name: r.name,
    label: `${r.name} · ${String(r.same)} of ${String(suggested.length)} same${r.older > 0 ? `, ${String(r.older)} older` : ''}`,
    spells: spellsOf.get(r.key) ?? [],
    draftKey: r.key
  }))
  return [...own, ...others.filter((c) => !c.key.startsWith(`${file}|`))]
}

/** The choices that are sets of the file saved into: what "Overwrite" offers, closest first. */
export function overwriteChoices(choices: readonly CompareChoice[]): CompareChoice[] {
  return choices.filter((c) => c.draftKey !== undefined)
}

/** One spell in the palette: a name to place, and its icon. */
export interface PaletteSpell {
  name: string
  iconId?: number
}

/**
 * "All spells" in the palette: the newest spell of every line the classes cast at the level (the
 * Spell Lines pane's list, by job), narrowed to names holding the text.
 */
export function paletteFromReference(ref: LineRef, text: string): PaletteSpell[] {
  const picks = ref.groups.flatMap((g) => g.picks.map((p) => (p.iconId === undefined ? { name: p.name } : { name: p.name, iconId: p.iconId })))
  return findSets(picks, text)
}

/** Spell file rows added after the reference's own, without the names already listed. */
export function paletteWithMore(listed: readonly PaletteSpell[], more: readonly PaletteSpell[]): PaletteSpell[] {
  const seen = new Set(listed.map((p) => spellCanonKey(p.name)))
  const out = [...listed]
  for (const p of more) {
    const k = spellCanonKey(p.name)
    if (seen.has(k)) continue
    seen.add(k)
    out.push(p)
  }
  return out
}

/** Spell names (rank word folded) to their icon, for gems that hold only an id and a name. */
export function iconsByName(spells: readonly { name: string; iconId?: number }[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const s of spells) if (s.iconId !== undefined && !out.has(spellCanonKey(s.name))) out.set(spellCanonKey(s.name), s.iconId)
  return out
}
