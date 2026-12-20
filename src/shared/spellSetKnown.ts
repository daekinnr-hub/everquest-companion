// spellSetKnown.ts - WHICH SPELLS THE PLAYER IS KNOWN TO HAVE, for the suggested set's "not seen in your
// spellbook" mark (fork #13). Since 2026-12-08 the log's scribe lines count too (`ownedLog`). Moved out of spellSetSuggest.ts (2026-12-08) unchanged; that file re-exports it.
//
// Pure: no React, no Electron. Tests: tests/spellSetSuggest.test.mts.

import type { ObservedSpellRanksSnap } from './spellRanks'
import type { SpellSetsSnap } from './spellSets'
import { spellSetRows, type SpellSetFiles } from './spellSetsFile'
import { foldName, spellUpgrade } from './spellKey'

// =================================================================================================
// THE SPELLS THE PLAYER IS KNOWN TO HAVE (owner's review, 2026-11-29)
// =================================================================================================
//
// The app reads no spellbook: `/outputfile spellbook` has no verified sample yet
// (`outputs/kinds.ts`). What it does have is evidence that a spell is in the book: the log saw it
// memorized or in a set (`spellSets` module), the log saw it cast at a rank (`spellRanks`), or the
// character's own saved sets in the game folder hold it (a gem can only hold a scribed spell). So a
// suggested spell is MARKED, never dropped or reordered: "not seen" means no evidence, which for a
// spell never memorized since the log began is not proof it is missing.

/** The evidence, as name sets: names folded for case and apostrophes (`foldName`), and the rank map's own keys (`spellUpgrade(name).key`). */
export interface KnownSpells {
  names: ReadonlySet<string>
  lineKeys: ReadonlySet<string>
}

export interface KnownSources {
  /** The log's memorized gems and the spells of its sets. */
  log?: SpellSetsSnap
  ranks?: ObservedSpellRanksSnap | null
  /** The game folder's saved sets; only the player's own character's files count. */
  files?: SpellSetFiles | null
  /** The character file's name: the alias group's PRIMARY, which the game's files carry (`primaryName`). */
  me?: string
  /** The character's server; when given, a file of another server does not count. */
  server?: string
  /** The spells the log saw scribed or already in the book (`ownedLog`: `You have finished scribing X.`). */
  scribed?: readonly string[]
}

/** The log's memorized gems and the spells of every set it has seen. */
function loggedSpells(log: SpellSetsSnap | undefined): string[] {
  if (log === undefined) return []
  return [...log.memorized, ...Object.values(log.sets).flatMap((d) => d.spells)]
}

/** Every spell in the player's own character's saved sets; none when the character is unknown. */
function savedSpells(files: SpellSetFiles | null | undefined, me: string | undefined, server?: string): string[] {
  if (files === null || files === undefined || me === undefined) return []
  const mine = files.files.filter((f) => f.character.toLowerCase() === me.toLowerCase() && (server === undefined || f.server.toLowerCase() === server.toLowerCase()))
  return mine.flatMap((f) => spellSetRows(f, files.names).flatMap((r) => r.spells))
}

/** What the app knows the player has, or null when it knows nothing (then nothing is flagged). */
export function knownSpells(src: KnownSources): KnownSpells | null {
  const names = new Set([...loggedSpells(src.log), ...savedSpells(src.files, src.me, src.server), ...(src.scribed ?? [])].map(foldName))
  const lineKeys = new Set(Object.keys(src.ranks ?? {}))
  return names.size === 0 && lineKeys.size === 0 ? null : { names, lineKeys }
}

export function isKnown(name: string, known: KnownSpells): boolean {
  return known.names.has(foldName(name)) || known.lineKeys.has(spellUpgrade(name).key)
}
