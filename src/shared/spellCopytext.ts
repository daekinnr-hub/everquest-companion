// shared/spellCopytext.ts - the spell scrolls you carry, for the Spells to share tab (PR #35, alathon; the owner's changes of
// 2026-12-16 on top: several classes at once, the game's spell ids). The message itself is shared/spellOffers.ts.

import { isClassAbbr, type ClassAbbr } from './classCombo'
import type { CarryRow } from './carryAll'
import { scrollSpellName } from './scrollSpell'
import { foldName } from './spellKey'
import { spellClassesOf } from './spellLevels'
import { classLevelMatches } from './spellOffers'
import { spellsByAnyName } from './spellRenames'

export interface SpellCopytextFilters {
  /** none = every class */
  classes?: ClassAbbr[]
  minLevel?: number
  maxLevel?: number
}

export interface SpellCopytextRow {
  name: string
  count: number
  classLevels: string
  /** the game's own id, when the install's spell file names the spell */
  id?: number
}

interface SpellCopytextData {
  rows: SpellCopytextRow[]
  /** When the app read the export, for the export line's "loaded" stamp; the line shows the file's own age beside it. */
  loadedAt: number | null
}

export type SpellCopytextResult = SpellCopytextData & (
  | { status: 'ready' }
  | { status: 'missing' }
  | { status: 'error' }
)

const isLevel = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 1

/** Validate renderer input before reading the active character's inventory. */
export function isSpellCopytextFilters(value: unknown): value is SpellCopytextFilters {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const filters = value as Record<string, unknown>
  if (filters.classes !== undefined && !(Array.isArray(filters.classes) && filters.classes.every(isClassAbbr))) return false
  if (![filters.minLevel, filters.maxLevel].every((level) => level === undefined || isLevel(level))) return false
  return filters.minLevel === undefined || filters.maxLevel === undefined ||
    (filters.minLevel as number) <= (filters.maxLevel as number)
}

/** The spell a carried `Spell:` scroll teaches: the positional Location table, equipment and general bags only. */
function carriedSpell(entry: CarryRow): string | undefined {
  if (entry.lane !== 'bags' && entry.lane !== 'worn') return undefined
  return /^\s*Spell:/i.test(entry.name) ? scrollSpellName(entry.name) : undefined
}

/** The spells of the carried scrolls, for the caller to look up in the player's own spell file. */
export const carriedSpells = (carried: readonly CarryRow[]): string[] => [...new Set(carried.flatMap((e) => carriedSpell(e) ?? []))]

/** Carried scrolls, with the wiki's classes and, for a spell it has none for, the player's own spell file's (`client`). */
export function spellCopytextRows(
  carried: readonly CarryRow[],
  spells: readonly { name: string; classes?: string }[],
  filters: SpellCopytextFilters,
  client: readonly { name: string; classes: string }[] = []
): SpellCopytextRow[] {
  const catalog = spellsByAnyName(spells)
  const own = new Map(client.map((s) => [foldName(s.name), s.classes]))
  const rows = new Map<string, SpellCopytextRow>()
  for (const entry of carried) {
    const name = carriedSpell(entry)
    if (name === undefined) continue
    const key = foldName(name)
    const classes = spellClassesOf(catalog.get(key)?.classes, own.get(key))
    if (!classLevelMatches(classes, filters)) continue
    const existing = rows.get(key)
    const count = entry.count > 0 ? entry.count : 1
    if (existing) existing.count += count
    else rows.set(key, { name, count, classLevels: classes.map(({ cls, level }) => `${cls} ${String(level)}`).join(', ') })
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name))
}
