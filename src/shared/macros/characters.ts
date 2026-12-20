// macros/characters.ts — the game folder's character files as a player thinks of them: one
// character, its loadouts under it (owner, 2026-11-20: "not this same character name 4 times in
// 4 panels"). The game keeps one file per loadout and writes no name or class for a loadout in
// any text file read so far, so the name shown is one the player gives it here.

import { characterFileKey } from './socials'
import type { CharacterFile, MacroLibrary } from './types'

export interface CharacterGroup<T extends CharacterFile = CharacterFile> {
  /** Character and server, case folded: one group per pair. */
  key: string
  character: string
  server: string
  /** The character's loadout files, lowest loadout number first. */
  loadouts: T[]
}

/** The files grouped by character and server, in the order the characters first appear. */
export function groupCharacters<T extends CharacterFile>(files: readonly T[]): CharacterGroup<T>[] {
  const groups = new Map<string, CharacterGroup<T>>()
  for (const file of files) {
    const key = `${file.character}_${file.server}`.toLowerCase()
    const group = groups.get(key)
    if (group === undefined) groups.set(key, { key, character: file.character, server: file.server, loadouts: [file] })
    else group.loadouts.push(file)
  }
  const out = [...groups.values()]
  for (const group of out) group.loadouts.sort((a, b) => a.loadout - b.loadout)
  return out
}

/** The loadout whose file changed last: the one the player most likely plays. */
export function newestLoadout<T extends CharacterFile & { mtimeMs: number }>(group: CharacterGroup<T>): T {
  return group.loadouts.reduce((best, file) => (file.mtimeMs > best.mtimeMs ? file : best))
}

/** The file of the character the log names, on its newest loadout; null when the game folder has none for it. */
export function characterLoadout<T extends CharacterFile & { mtimeMs: number }>(files: readonly T[], character: string, server: string): T | null {
  const key = `${character}_${server}`.toLowerCase()
  const group = groupCharacters(files).find((g) => g.key === key)
  return group === undefined ? null : newestLoadout(group)
}

/**
 * The loadout shown beside the first one (Side by side): the one asked for when the game folder has it, else the
 * newest other loadout of the same character, else the newest of any other. Null when the first is the only one.
 */
export function besideLoadout<T extends CharacterFile & { mtimeMs: number }>(files: readonly T[], first: T, wanted: string | null): T | null {
  const firstKey = characterFileKey(first)
  const others = files.filter((f) => characterFileKey(f) !== firstKey)
  const asked = others.find((f) => characterFileKey(f) === wanted)
  if (asked !== undefined) return asked
  const groups = groupCharacters(others)
  const own = groups.find((g) => g.key === `${first.character}_${first.server}`.toLowerCase())
  if (own !== undefined) return newestLoadout(own)
  return groups.map((g) => newestLoadout(g)).reduce<T | null>((best, f) => (best === null || f.mtimeMs > best.mtimeMs ? f : best), null)
}

export const LOADOUT_LABEL_MAX = 24

/** The name the player gave a loadout, or '' when it has none. */
export function loadoutLabel(library: Pick<MacroLibrary, 'labels'>, file: CharacterFile): string {
  return (library.labels?.[characterFileKey(file)] ?? '').trim()
}

/** Name a loadout. Kept as typed (a trailing space survives while typing); blank removes the name. */
export function setLoadoutLabel(library: MacroLibrary, file: CharacterFile, label: string): MacroLibrary {
  const key = characterFileKey(file)
  const next = label.trimStart().slice(0, LOADOUT_LABEL_MAX)
  const labels = { ...(library.labels ?? {}) }
  if (next.trim() === '') Reflect.deleteProperty(labels, key)
  else labels[key] = next
  return { ...library, labels }
}

/** "Loadout 4", or "Loadout 4: Tank" once the player has named it. */
export function loadoutText(file: CharacterFile, label: string): string {
  const base = `Loadout ${String(file.loadout)}`
  return label === '' ? base : `${base}: ${label}`
}

/** A character panel's small line: its one loadout, or how many it has. */
export function loadoutsCaption(group: CharacterGroup): string {
  const count = group.loadouts.length
  return count === 1 ? `${group.server}, loadout ${String(group.loadouts[0].loadout)}` : `${group.server}, ${String(count)} loadouts`
}
