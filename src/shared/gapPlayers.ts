// gapPlayers — names that are never a Gaps row: the ones the player marked as players (Mobs rows),
// and the player's own characters (any row; owner, 2026-10-22: a /con with nothing targeted filed the
// player as a "may be a player" Mobs row, "this is me").

import type { GapRow } from './gaps'

/** The names the player marked as players, lower-cased, with the player's own characters beside them. */
export interface PlayerNames extends ReadonlySet<string> {
  /** Every character in the Logs folder (`eqlog_<Name>_<server>.txt`), lower-cased: never a row in any domain. */
  readonly own?: ReadonlySet<string>
}

const NO_OWN: ReadonlySet<string> = new Set()

/** The marked players and the player's own character names, as `withoutPlayers` reads them. */
export function playerNames(marked: Iterable<string>, own: Iterable<string>): PlayerNames {
  return Object.assign(new Set(marked), { own: new Set([...own].map((n) => n.toLowerCase())) })
}

/** The rows less the Mobs rows the player marked as players, and less every row named for an own character. */
export function withoutPlayers(rows: readonly GapRow[], players: PlayerNames): GapRow[] {
  const own = players.own ?? NO_OWN
  if (players.size === 0 && own.size === 0) return [...rows]
  return rows.filter((r) => !own.has(r.name.toLowerCase()) && (r.domain !== 'mob' || !players.has(r.name.toLowerCase())))
}

/**
 * The rows only the player's "Mark as player" keeps off the list: Mobs rows of a marked name that is
 * not one of the player's own characters (nothing is hidden without a way back, owner 2026-12-15).
 */
export function markedPlayerRows(rows: readonly GapRow[], players: PlayerNames): GapRow[] {
  if (players.size === 0) return []
  const own = players.own ?? NO_OWN
  return rows.filter((r) => r.domain === 'mob' && players.has(r.name.toLowerCase()) && !own.has(r.name.toLowerCase()))
}

/** The marked names A to Z, each as a row of the data spells it where one does (the store keeps them lower-cased). */
export function markedPlayerNames(marked: Iterable<string>, rows: readonly GapRow[]): { id: string; name: string }[] {
  const spelled = new Map<string, string>()
  for (const r of rows) if (r.domain === 'mob') spelled.set(r.name.toLowerCase(), r.name)
  return [...marked].map((id) => ({ id, name: spelled.get(id) ?? id })).sort((a, b) => a.name.localeCompare(b.name))
}

/** The stored list less one name ("Unmark"); the list itself when the name is not on it. */
export function unmarkedPlayers(names: readonly string[], name: string): readonly string[] {
  const key = name.toLowerCase()
  return names.includes(key) ? names.filter((n) => n !== key) : names
}
