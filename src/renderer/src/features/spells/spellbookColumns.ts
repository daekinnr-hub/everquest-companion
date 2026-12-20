// spells/spellbookColumns.ts — WHICH COLUMNS THE SPELLBOOK DRAWS (owner, 2026-12-17: "sure", to a Columns picker like
// the Inventory tab's). Its eleven columns need about 1,450 px, so at a 1100 px window the table scrolled sideways in
// its own box. Spell is always drawn; the picker chooses the rest, the choice is kept across restarts, and every column
// still sorts. The default is the set that fits 1100 px with no sideways scroll (measured in
// tests/e2e/spellbook-ownership.e2e.mts); the figures, the Upgrade letters and Source wait in the picker.
//
// No imports: the stored choice and the default are node-tested as they are (tests/spellbookColumns.test.mts).

/** Every column the picker offers, in the table's own order. Spell is not one: it is always drawn. */
export const SPELLBOOK_COLUMNS = ['level', 'kind', 'line', 'grants', 'figure', 'mana', 'cast', 'duration', 'upgrade', 'source'] as const

export type SpellbookColumn = (typeof SPELLBOOK_COLUMNS)[number]

/** A drawn column: Spell, then the picked ones. */
export type SpellbookShown = 'name' | SpellbookColumn

export const SPELLBOOK_COLUMN_LABEL: Readonly<Record<SpellbookShown, string>> = {
  name: 'Spell',
  level: 'Classes',
  kind: 'Kind',
  line: 'Line',
  grants: 'Grants',
  figure: 'Dmg / heal',
  mana: 'Mana',
  cast: 'Cast',
  duration: 'Lasts',
  upgrade: 'Upgrade',
  source: 'Source'
}

/** What a fresh install draws beside Spell: what fits a 1100 px window. */
export const DEFAULT_SPELLBOOK_COLUMNS: readonly SpellbookColumn[] = ['level', 'kind', 'line', 'grants']

/** The stored choice's key: a display choice, kept across restarts (the Inventory tab's `eq.inventory.columns`). */
export const SPELLBOOK_COLUMNS_KEY = 'eq.spells.columns'

/** The stored choice in table order, unknown ids dropped; null when nothing usable is stored (the default answers). */
export function readSpellbookColumns(raw: string | null): SpellbookColumn[] | null {
  try {
    const v: unknown = JSON.parse(raw ?? 'null')
    return Array.isArray(v) ? SPELLBOOK_COLUMNS.filter((c) => v.includes(c)) : null
  } catch {
    return null
  }
}

/** The columns drawn for a choice (null = the default): Spell first, then the rest in table order. */
export function shownSpellbookColumns(chosen: readonly SpellbookColumn[] | null): SpellbookShown[] {
  const on = new Set<string>(chosen ?? DEFAULT_SPELLBOOK_COLUMNS)
  return ['name', ...SPELLBOOK_COLUMNS.filter((c) => on.has(c))]
}

/**
 * The column that takes the room the others leave: Grants, the longest text, else the next text column drawn, else
 * Spell (always drawn).
 */
export function spellbookFlexColumn(shown: readonly SpellbookShown[]): SpellbookShown {
  return (['grants', 'line', 'level'] as const).find((c) => shown.includes(c)) ?? 'name'
}

/** The picker's reset line, naming the default. */
export const SPELLBOOK_COLUMNS_RESET = `Back to ${DEFAULT_SPELLBOOK_COLUMNS.map((c) => SPELLBOOK_COLUMN_LABEL[c]).join(', ').replace(/, ([^,]*)$/, ' and $1')}`
