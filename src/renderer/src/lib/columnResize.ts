// lib/columnResize.ts: WHAT A DRAG ON A FITTED TABLE'S HEADER DOES TO ITS WIDTHS (owner, 2026-12-17, the Inventory
// tab on a very wide window, the Item column taking most of it and the rest bunched at the right: "allow users to
// adjust column widths if they want to").
//
// THE RULE, for every table sized through `columnFit.ts` (FitColGroup + fitTableSx):
//   1. Nothing stored is today's fit, exactly: a table nobody dragged draws as it did.
//   2. A drag on a column's right edge sets THAT column's width, inside `userBounds` (its header floor up to
//      `USER_MAX_PX`); the flex column (the name) still takes what the others leave, so the table keeps filling its
//      pane. Past the flex column's own fit the table scrolls sideways in its box, as any table wider than its pane.
//   3. The flex column states no width, so its own edge moves the column to its right: dragging the Item's edge left
//      by 100 px makes the next column 100 px wider, and the Item takes the rest as before. It stops where the flex
//      column reaches its fit. A flex column with nothing to its right has no edge to drag.
//   4. A double-click on an edge (or Enter on it) forgets that column's width: it is back to its fit. Every table has
//      a way to forget them all ("Reset column widths").
//   5. The widths are stored per table, by column id (`TABLE_WIDTH_KEYS`), and survive a restart; a column the table
//      no longer draws is ignored, never an error.
//
// PURE AND NODE-TESTABLE (`tests/columnResize.test.mts`). The DOM half is `ColumnResizeGrip.tsx` (the grip, shared
// with the Gear tab) and `useColumnResize.tsx` (the store and the header cells' grips).

import { clampToBounds, type ColumnBounds } from './columnFit'

/** The widths a user dragged, px by column id. */
export type UserWidths = Readonly<Record<string, number>>

/** One arrow key on a focused grip, px. */
export const RESIZE_STEP_PX = 8

/**
 * The localStorage key each table's dragged widths are stored under, one per table. A key is a promise to every
 * install that wrote it: never rename, only add. The Gear table keeps its own `eq.gear.widths` (gear/useGearPrefs.ts).
 */
export const TABLE_WIDTH_KEYS = {
  inventory: 'eq.inventory.widths',
  carryAll: 'eq.character.carry.widths',
  lootGrouped: 'eq.loot.grouped.widths',
  lootFlat: 'eq.loot.flat.widths',
  lootEngine: 'eq.loot.engine.widths',
  gaps: 'eq.gaps.widths',
  petsPlan: 'eq.pets.plan.widths',
  petsStorage: 'eq.pets.storage.widths',
  petsWish: 'eq.pets.wish.widths',
  voidMotes: 'eq.gear.motes.widths',
  spellbook: 'eq.spells.book.widths'
} as const

/** A stored map, or `null` when nothing usable is stored: non-numbers and non-positive widths drop, the rest round. */
export function sanitizeUserWidths(raw: unknown): UserWidths | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const out: Record<string, number> = {}
  for (const [id, px] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof px === 'number' && Number.isFinite(px) && px > 0) out[id] = Math.round(px)
  }
  return Object.keys(out).length === 0 ? null : out
}

/** The map with one column set. */
export function withUserWidth(user: UserWidths | null, id: string, px: number): UserWidths {
  return { ...(user ?? {}), [id]: Math.round(px) }
}

/** The map with one column forgotten (back to its fit); `null` once nothing is left. */
export function withoutUserWidth(user: UserWidths | null, id: string): UserWidths | null {
  if (user?.[id] === undefined) return user
  const { [id]: _gone, ...rest } = user
  return Object.keys(rest).length === 0 ? null : rest
}

/** What a gesture on one table works from: its columns in draw order, which one is flex, and each one's bounds. */
export interface ResizeTable {
  ids: readonly string[]
  flex?: string
  bounds: Readonly<Record<string, ColumnBounds>>
  /** the flex column's fit: its own edge stops there (the table's floor keeps it at least that wide) */
  flexMin: number
}

/**
 * The column a grip on `id` sizes: the column itself, or for the flex column the one to its right (rule 3). `null`:
 * the flex column is the last one, and its edge is the table's.
 */
export function gripTarget(table: ResizeTable, id: string): string | null {
  if (id !== table.flex) return id
  return table.ids[table.ids.indexOf(id) + 1] ?? null
}

/** One gesture on a column's edge: the column, the px moved since it began, and each column's drawn width then. */
export interface EdgeMove {
  id: string
  dx: number
  /** the drawn widths when the gesture began (the flex column's and its neighbour's for a flex edge) */
  start: Readonly<Record<string, number>>
}

/** The map after a gesture on a column's edge (the file header's rules 2 and 3). */
export function resizeColumn(user: UserWidths | null, table: ResizeTable, { id, dx, start }: EdgeMove): UserWidths | null {
  const target = gripTarget(table, id)
  if (target === null) return user
  const bounds = table.bounds[target]
  const from = start[target]
  if (bounds === undefined || from === undefined) return user
  if (target === id) return withUserWidth(user, id, clampToBounds(from + dx, bounds))
  // The flex column's edge: its neighbour takes the move the other way, and the flex column stops at its fit.
  const flexFrom = start[id] ?? table.flexMin
  const move = Math.max(dx, Math.min(0, table.flexMin - flexFrom))
  return withUserWidth(user, target, clampToBounds(from - move, bounds))
}

/** A double-click (or Enter) on `id`'s edge: the column that edge sizes goes back to its fit. */
export function resetColumn(user: UserWidths | null, table: ResizeTable, id: string): UserWidths | null {
  const target = gripTarget(table, id)
  return target === null ? user : withoutUserWidth(user, target)
}
