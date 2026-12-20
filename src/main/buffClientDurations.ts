// The game's own buff duration formulas, for the engine's buff timers (owner, 2026-12-05: every
// spell scales with the CASTER's level, read from the player's own spells_us.txt plus the level from
// the log, no other files).
//
// The table is the app's one reader of `spells_us.txt` (`resist/spellTable.ts`, cached per install);
// the file is the player's and nothing derived from it is shipped. This picks the two numbers the
// engine reads for each spell its catalog knows, so the push stays the catalog's size (about a
// thousand rows) rather than the file's 28,000. The engine owns which codes it evaluates and at
// whose level (`engine/crates/fold/src/client_duration.rs`, `buffs_floor.rs`).
//
// Bard songs are left out: a song keeps its page's figure (the client states 2 ticks where every
// song page states 3, and which one the game pulses is unmeasured; `spellMetrics.ts`
// `ClientHpFacts.song`).

import type { SpellResistTable } from '../shared/resistTypes'

/**
 * `[formula, cap]` (fields 11 and 12) per catalog spell key, for the spells the player's own file
 * states a duration formula for. Empty when there is no table yet or no file at all, which the
 * engine reads as "the wiki's durations".
 */
/**
 * The formulas for one push. `atAttach`: the push that goes BEFORE an attach carries none, whether
 * or not the table has loaded yet, so the set a read is folded under (and the engine's fold
 * checkpoint is keyed by) does not depend on which of the two came first (2026-12-15: the dev app's
 * consecutive launches keyed differently). The formulas reach the engine in the push after the
 * attach and in the one the table's load sends; the engine applies them at the read's landing and
 * restates every live buff then.
 */
export function durationsForPush(
  table: SpellResistTable | null,
  catalogKeys: Iterable<string>,
  atAttach: boolean
): Record<string, [number, number]> {
  return atAttach ? {} : clientBuffDurations(table, catalogKeys)
}

export function clientBuffDurations(
  table: SpellResistTable | null,
  catalogKeys: Iterable<string>
): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {}
  if (!table) return out
  for (const key of catalogKeys) {
    const row = table[key]
    if (!row || row.song === true || !row.durationFormula) continue
    out[key] = [row.durationFormula, row.durationValue ?? 0]
  }
  return out
}
